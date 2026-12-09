"""Build the offline copy from the harvested mirror.

Usage: python3 -I build.py <mirror-dir> <url-map.json> <tools-dir> <out-dir>
"""
import json, os, posixpath, re, shutil, subprocess, sys
from urllib.parse import urljoin, urlsplit, quote

MIRROR, MAPFILE, TOOLS, OUT = sys.argv[1:5]
PAGE_URL = 'https://www.eriro.at/en/'
LIVE = 'https://www.eriro.at'
ENTRY = 'BgQIFaAM.js'
API = ['https://typo3.eriro.at/en?type=834']

urlmap = json.load(open(MAPFILE))['map']

if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(OUT)


def url_for(rel_target, from_dir=''):
    """Relative, URL-encoded reference from from_dir (relative to OUT) to rel_target."""
    rel = posixpath.relpath(rel_target, from_dir or '.')
    return quote(rel, safe="/&=,_-.~!$'()*+;:@")


def resolve(ref, base):
    absu = urljoin(base, ref.replace('&amp;', '&'))
    return absu.split('#')[0]


# ---------------------------------------------------------------- copy assets
for url, rel in urlmap.items():
    if rel.endswith('.js') or rel.startswith('en/') or '/builds/' in rel or url in API:
        continue        # JS is bundled below, the page itself is rebuilt below
    dst = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(os.path.join(MIRROR, rel), dst)

# ---------------------------------------------------------------- CSS rewrite
CSSURL = re.compile(r'url\(\s*(["\']?)([^"\')]+)\1\s*\)')
for url, rel in urlmap.items():
    if not rel.endswith('.css'):
        continue
    path = os.path.join(OUT, rel)
    css = open(path, encoding='utf-8').read()
    css = re.sub(r'@import\s+url\(["\']?https://p\.typekit\.net/[^)]*\)\s*;?', '', css)   # Adobe tracking pixel

    def fix(m, url=url, rel=rel):
        ref = m.group(2).strip()
        if ref.startswith(('data:', '#')):
            return m.group(0)
        target = urlmap.get(resolve(ref, url))
        if not target:
            print('css: unresolved', ref, 'in', rel)
            return m.group(0)
        return 'url("%s")' % url_for(target, posixpath.dirname(rel))
    css = CSSURL.sub(fix, css)
    open(path, 'w', encoding='utf-8').write(css)

# ---------------------------------------------------------------- JS bundle
src = os.path.join(OUT, '..', '_jssrc')
if os.path.exists(src):
    shutil.rmtree(src)
os.makedirs(src)
for url, rel in urlmap.items():
    if rel.startswith('_nuxt/') and rel.endswith('.js'):
        js = open(os.path.join(MIRROR, rel), encoding='utf-8').read()
        js = js.replace('import.meta.url', 'window.__offlineNuxtURL')
        if os.path.basename(rel) == ENTRY:
            # everything is in one bundle: preload only the CSS of lazy components
            old = 'return indexes.map((i) => __vite__mapDeps.viteFileDeps[i])'
            assert old in js
            js = js.replace(old, old + '.filter((d) => d.endsWith(".css"))')
        if os.path.basename(rel) == ENTRY:
            # hash-based routing: a file:// document cannot rewrite its path to /en/
            js, n = re.subn(r'=\{hashMode:!1,scrollBehaviorType:', '={hashMode:!0,scrollBehaviorType:', js)
            assert n == 1, 'router options not found'
        # Nuxt Image (IPX provider): resolve image URLs against the offline folder
        js, n = re.subn(r'(\w)\(i\.options\.nuxt\.baseURL,"/_ipx"\)',
                        r'(window.__offlineIpxBase||\1(i.options.nuxt.baseURL,"/_ipx"))', js)
        if n:
            print('ipx base patched in', rel)
        open(os.path.join(src, os.path.basename(rel)), 'w', encoding='utf-8').write(js)

esbuild = os.path.join(TOOLS, 'node_modules', '.bin', 'esbuild')
subprocess.run([esbuild, os.path.join(src, ENTRY), '--bundle', '--format=iife', '--target=es2019',
                '--minify', '--legal-comments=none', '--log-level=warning', '--charset=utf8',
                '--outfile=' + os.path.join(OUT, '_nuxt', 'offline-app.js')], check=True)
shutil.rmtree(src)

# ---------------------------------------------------------------- offline runtime
data = {}
for url in API:
    data[url] = json.load(open(os.path.join(MIRROR, urlmap[url]), encoding='utf-8'))
for url, rel in urlmap.items():
    m = re.search(r'/_nuxt/builds/(latest\.json|meta/[^/]+\.json)$', url)
    if m:
        data[m.group(1)] = json.load(open(os.path.join(MIRROR, rel)))
shim = open(os.path.join(TOOLS, 'offline.js'), encoding='utf-8').read()
shim = shim.replace('__ENTRY__', ENTRY).replace('__DATA__', json.dumps(data))
os.makedirs(os.path.join(OUT, 'offline'), exist_ok=True)
open(os.path.join(OUT, 'offline', 'offline.js'), 'w', encoding='utf-8').write(shim)

# ---------------------------------------------------------------- HTML
html = open(os.path.join(MIRROR, urlmap[PAGE_URL]), encoding='utf-8').read()

removed = []
def drop(pattern, label, flags=re.S):
    global html
    html, n = re.subn(pattern, '', html, flags=flags)
    removed.append((label, n))

drop(r'<script>\s*\(function \(i, s, o, g, r, a, m\).*?</script>', 'additive tracking')
drop(r'<script>\(function\(w,d,s,l,i\).*?googletagmanager.*?</script>', 'google tag manager')
drop(r'<noscript>\s*<iframe[^>]*googletagmanager.*?</noscript>', 'gtm noscript')
drop(r'<script type="text/javascript">\s*\(function\(c,l,a,r,i,t,y\).*?</script>', 'microsoft clarity')
drop(r'<script defer src="https://load\.nootiz\.com/[^"]*"></script>', 'nootiz cookie banner')
drop(r'<link rel="(?:modulepreload|prefetch|preload)"[^>]*>', 'module preloads')
drop(r'<link rel="icon" type="image/svg" href="/favicon\.svg">', 'missing favicon.svg (404 on live site)')
html, n = re.subn(r'<script type="module" src="/_nuxt/' + re.escape(ENTRY) + r'" crossorigin></script>',
                  '<script defer src="_nuxt/offline-app.js"></script>', html)
assert n == 1, 'entry script not found'
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<script src="offline/offline.js"></script>', 1)
html, n = re.subn(r'cdnURL:""', 'cdnURL:window.__offlineRoot', html)
assert n == 1, 'runtime config not found'

ATTR = re.compile(r'(\s(?:src|href|poster|data-src)=")([^"]*)(")')
SRCSET = re.compile(r'(\ssrcset=")([^"]*)(")')
STYLEURL = re.compile(r'url\((&quot;|["\']?)([^"\')&]+?)\1\)')
unresolved = set()


def local_ref(ref):
    absu = resolve(ref, PAGE_URL)
    target = urlmap.get(absu)
    if target and not target.startswith('en/'):
        return url_for(target).replace('&', '&amp;')
    return None


def fix_attr(m):
    pre, ref, post = m.groups()
    if ref.startswith(('#', 'mailto:', 'tel:', 'javascript:', 'data:')):
        return m.group(0)
    loc = local_ref(ref)
    if loc:
        return pre + loc + post
    absu = resolve(ref, PAGE_URL)
    p = urlsplit(absu)
    if p.netloc == 'www.eriro.at':
        if p.path in ('/en/', '/en'):
            return pre + 'index.html' + post
        if ref.startswith('/'):
            return pre + LIVE + ref + post         # other pages: live website
    if p.netloc in ('www.eriro.at', 'typo3.eriro.at') and not p.path.endswith('/'):
        unresolved.add(absu)
    return m.group(0)


def fix_srcset(m):
    pre, val, post = m.groups()
    parts = []
    for part in val.split(','):
        bits = part.strip().split(' ', 1)
        loc = local_ref(bits[0])
        if not loc:
            unresolved.add(bits[0])
            loc = bits[0]
        parts.append(' '.join([loc] + bits[1:]))
    return pre + ', '.join(parts) + post


head_end = html.index('</head>')
meta_part = html[:head_end]
# keep <meta>/<link rel=canonical|alternate> absolute; rewrite stylesheets/icons
def fix_head_tag(tag):
    if re.match(r'<link rel="(canonical|alternate)"', tag) or tag.startswith('<meta'):
        return tag
    return ATTR.sub(fix_attr, tag)
meta_part = re.sub(r'<(?:link|meta)[^>]*>', lambda m: fix_head_tag(m.group(0)), meta_part)
body = html[head_end:]
# leave the JSON payload untouched
payload_start = body.index('<script type="application/json" id="__NUXT_DATA__"')
payload_end = body.index('</script>', payload_start)
markup, rest = body[:payload_start], body[payload_start:]
markup = SRCSET.sub(fix_srcset, markup)
markup = ATTR.sub(fix_attr, markup)
markup = STYLEURL.sub(lambda m: 'url(%s%s%s)' % (m.group(1), local_ref(m.group(2)) or m.group(2), m.group(1)), markup)
html = meta_part + markup + rest

open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
for label, n in removed:
    print('removed', n, label)
for u in sorted(unresolved):
    print('unresolved', u)
