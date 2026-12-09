"""Turn the capture into a self-contained web root that replays the original site 1:1."""
import json, re, sys, os, shutil, urllib.parse as up
CAP, OUT = sys.argv[1], sys.argv[2]
idx = json.load(open(os.path.join(CAP, 'index.json')))
raw = lambda u: open(os.path.join(CAP, 'bodies', idx[u]['file']), 'rb').read()
PAGE = 'https://www.johannis.it/it/'
if os.path.exists(OUT): shutil.rmtree(OUT)
os.makedirs(OUT)

def write(rel, data):
    dst = os.path.join(OUT, *[p for p in rel.split('/') if p])
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, 'wb').write(data if isinstance(data, bytes) else data.encode('utf-8'))

# --- Typekit: local stylesheet + font files (tracking @import removed) ---------------------
TK = {}
def tk_local(url):
    p = up.urlsplit(url); q = up.parse_qs(p.query); parts = p.path.split('/')   # /af/<id>/<fid>/30/<l|d|a>
    ext = {'l': 'woff2', 'd': 'woff', 'a': 'otf'}[parts[-1]]
    return f'/_ext/typekit/{parts[2]}-{q["fvd"][0]}.{ext}'
for u in idx:
    if up.urlsplit(u).netloc == 'use.typekit.net' and '/af/' in u:
        TK[u] = tk_local(u); write(TK[u], raw(u))
css = raw('https://use.typekit.net/tkv8jai.css').decode('utf-8')
css = re.sub(r'@import url\("https://p\.typekit\.net[^"]*"\);\s*', '', css)
for u, loc in TK.items(): css = css.replace(u, loc)
assert 'typekit.net/af' not in css, 'unmapped typekit font'
write('/_ext/typekit/tkv8jai.css', css)

# --- same-site files keep their exact URL path (the original JS computes these paths) ------
for u, v in idx.items():
    p = up.urlsplit(u)
    if p.netloc == 'www.johannis.it' and u != PAGE:
        write(up.unquote(p.path), raw(u))
    elif p.netloc == 'typo3.johannis.it' and p.path.startswith('/fileadmin/') and re.search(r'\.(mp4|png|ico|svg|webmanifest)$', p.path):
        write(up.unquote(p.path), raw(u))

# --- the page itself ----------------------------------------------------------------------------
html = raw(PAGE).decode('utf-8')
orig_len = len(html)
html = html.replace('https://use.typekit.net/tkv8jai.css', '/_ext/typekit/tkv8jai.css')
html = re.sub(r'<link rel="preconnect" href="https://[pu]\w*\.typekit\.net" crossorigin>', '', html)
# media loaded directly from TYPO3 (videos, favicons, manifest) -> local copy, same path.
# Images are NOT rewritten: Nuxt Image maps https://typo3.johannis.it -> /_ipx/.../page/ and we serve those.
def localize(m):
    return m.group(0).replace('https://typo3.johannis.it', '')
html = re.sub(r'https://typo3\.johannis\.it/fileadmin/[^"\s\\<>\')]+\.(?:mp4|ico|svg|webmanifest)', localize, html)
html = re.sub(r'https://typo3\.johannis\.it/fileadmin/templates/images/favicons/[^"\s\\<>\')]+\.png', localize, html)
# analytics never phone home from the copy (scripts stay in place, hosts made unresolvable)
for host in ['www.googletagmanager.com', 'tr.additive-apps.cloud']:
    html = html.replace('https://' + host + '/', 'https://' + host + '.invalid/')
helper = open(os.path.join(os.path.dirname(__file__), 'offline-helper.js'), encoding='utf-8').read()
html = html.replace('<head>', '<head><script>' + helper + '</script>', 1)
write('/it/index.html', html)
write('/index.html', '<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/it/"><script>location.replace("/it/")</script>')

n = sum(len(fs) for _, _, fs in os.walk(OUT)); size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs)
left = sorted(set(re.findall(r'https?://(?:typo3\.johannis\.it|use\.typekit\.net|p\.typekit\.net)[^"\s\\<>\')]*', html)))
print(f'{n} files, {size/1e6:.1f} MB')
print('remaining absolute refs (expected: image originals handled by /_ipx + API base):', len(left))
for l in left:
    if not re.search(r'\.(jpe?g|png)$', l, re.I): print('  ', l)
