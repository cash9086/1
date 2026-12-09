"""Download every resource the captured page can need but the browser did not request yet."""
import json, re, sys, os, hashlib, subprocess, urllib.parse as up
CAP = sys.argv[1]
idx = json.load(open(os.path.join(CAP, 'index.json')))
harv = json.load(open(os.path.join(CAP, 'harvested.json')))
body = lambda u: open(os.path.join(CAP, 'bodies', idx[u]['file']), 'rb').read()
PAGE = 'https://www.johannis.it/it/'
html = body(PAGE).decode('utf-8')
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

def get(url, referer='https://www.johannis.it/'):
    if url in idx: return True
    h = hashlib.sha1(url.encode()).hexdigest(); dst = os.path.join(CAP, 'bodies', h)
    r = subprocess.run(['curl', '-sS', '-L', '--fail', '--retry', '3', '-A', UA, '-e', referer, '-o', dst,
                        '-w', '%{content_type}', url], capture_output=True, text=True)
    if r.returncode != 0:
        print('FAIL', url, r.stderr.strip()[:120]); return False
    idx[url] = {'file': h, 'type': r.stdout, 'size': os.path.getsize(dst), 'rtype': 'fetched'}
    print('ok', os.path.getsize(dst), url[:140]); return True

# 1. the complete Nuxt client build (every lazy chunk + css), so any dynamic import works offline
entry = body('https://www.johannis.it/_nuxt/EYxyytUA.js').decode('utf-8')
deps = re.search(r'm\.f=\[([^\]]*)\]', entry).group(1)
for f in re.findall(r'"\./([^"]+)"', deps): get('https://www.johannis.it/_nuxt/' + f)
for f in re.findall(r'/_nuxt/[A-Za-z0-9_.-]+\.(?:js|css)', html): get('https://www.johannis.it' + f)
buildid = re.search(r'buildId:"([^"]+)"', html).group(1)
get('https://www.johannis.it/_nuxt/builds/latest.json'); get(f'https://www.johannis.it/_nuxt/builds/meta/{buildid}.json')

# 2. every responsive image variant of this page (only images that belong to the landing page)
page_files = set(re.findall(r'/fileadmin/[^"\s\\<>\')]+', html))
for u in harv:
    p = up.urlsplit(u)
    if p.netloc == 'www.johannis.it' and p.path.startswith('/_ipx/'):
        src = '/fileadmin/' + up.unquote(p.path).split('/fileadmin/', 1)[1]
        if src in page_files: get(u)
for m in re.findall(r'(?:srcset|src)="([^"]+)"', html):
    for c in m.replace('&amp;', '&').split(','):
        c = c.strip().split(' ')[0]
        if c.startswith('/_ipx/'): get('https://www.johannis.it' + c)

# 3. files served straight from TYPO3: videos, favicons, manifest
for u in sorted(set(re.findall(r'https://typo3\.johannis\.it/fileadmin/[^"\s\\<>\')]+', html))):
    if not re.search(r'\.(jpe?g|png|webp)$', u, re.I) or '/favicons/' in u: get(u)

# 4. url() references inside every stylesheet (fonts, backgrounds) + Typekit fallbacks (woff, otf)
for u in list(idx):
    if u.endswith('.css') or 'text/css' in idx[u]['type']:
        css = body(u).decode('utf-8', 'replace')
        for ref in re.findall(r'url\(["\']?([^"\')]+)["\']?\)', css):
            if ref.startswith('data:'): continue
            full = up.urljoin(u, ref)
            if 'p.typekit.net' in full: continue
            get(full)
json.dump(idx, open(os.path.join(CAP, 'index.json'), 'w'), indent=1)
print('total', len(idx))
