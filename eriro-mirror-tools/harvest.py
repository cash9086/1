"""Harvest: materialize captured responses into a mirror tree and recursively
download every asset referenced from HTML, CSS and JS chunks.

Usage: python3 -I harvest.py <store-dir> <mirror-dir>
The mirror tree keeps the original URL layout:
  https://www.eriro.at/<path>      -> <mirror>/<path>
  https://<other-host>/<path>      -> <mirror>/_ext/<other-host>/<path>
  query strings                    -> appended as __<hash>.<ext>
A map file url-map.json (url -> local relative path) is written to the mirror.
"""
import hashlib, json, os, re, sys, time
from urllib.parse import urljoin, urlsplit, unquote
import requests

STORE, MIRROR = sys.argv[1], sys.argv[2]
ORIGIN = 'https://www.eriro.at'
ALLOWED = {'www.eriro.at', 'typo3.eriro.at', 'use.typekit.net'}
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
EXT_BY_TYPE = {'font/woff2': '.woff2', 'font/woff': '.woff', 'font/otf': '.otf', 'font/opentype': '.otf',
               'application/font-woff2': '.woff2', 'application/font-woff': '.woff', 'image/webp': '.webp',
               'image/png': '.png', 'image/jpeg': '.jpg', 'image/svg+xml': '.svg', 'text/css': '.css',
               'application/json': '.json', 'application/manifest+json': '.webmanifest'}

session = requests.Session()
session.headers['User-Agent'] = UA
urlmap = {}      # url -> local relative path
ctypes = {}      # url -> content type


def local_path(url, ctype=''):
    p = urlsplit(url)
    path = unquote(p.path)
    if path.endswith('/'):
        path += 'index.html'
    rel = path.lstrip('/') if p.netloc == 'www.eriro.at' else f'_ext/{p.netloc}/{path.lstrip("/")}'
    if p.query:
        h = hashlib.sha1(p.query.encode()).hexdigest()[:10]
        base, ext = os.path.splitext(rel)
        rel = f'{rel}__{h}{ext or EXT_BY_TYPE.get(ctype.split(";")[0].strip(), "")}'
    return rel


def save(url, body, ctype):
    rel = local_path(url, ctype)
    full = os.path.join(MIRROR, rel)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, 'wb') as f:
        f.write(body)
    urlmap[url] = rel
    ctypes[url] = ctype


def fetch(url):
    for attempt in range(4):
        try:
            r = session.get(url, timeout=60, headers={'Referer': ORIGIN + '/en/'})
            if r.status_code == 200:
                return r.content, r.headers.get('content-type', '')
            print('HTTP', r.status_code, url)
            return None, None
        except requests.RequestException as e:
            print('retry', attempt, url, e)
            time.sleep(2 ** attempt)
    return None, None


# 1. captured responses
index = json.load(open(os.path.join(STORE, 'index.json')))
for url, meta in index.items():
    if meta.get('file') and urlsplit(url).netloc in ALLOWED:
        with open(os.path.join(STORE, meta['file']), 'rb') as f:
            body = f.read()
        if body:   # Chromium sometimes hands back an empty body for cached module scripts
            save(url, body, meta.get('type', ''))

# 2. reference extraction
SRCSET = re.compile(r'\ssrcset="([^"]+)"')
ATTR = re.compile(r'\s(?:src|href|poster|data-src)="([^"]+)"')
CSSURL = re.compile(r'url\(\s*["\']?([^"\')]+)["\']?\s*\)')
CSSIMPORT = re.compile(r'@import\s+["\']([^"\']+)["\']')
JSREL = re.compile(r'["\'](\./[A-Za-z0-9_.\-]+\.(?:js|css|png|jpe?g|svg|webp|gif|woff2?|ttf|otf|mp4))["\']')
JSABS = re.compile(r'["\'](/_nuxt/[A-Za-z0-9_.\-/]+\.(?:js|css|png|jpe?g|svg|webp|gif|woff2?|ttf|otf|mp4|json))["\']')
ABSURL = re.compile(r'https://(?:www\.eriro\.at|typo3\.eriro\.at)/[^\s"\'<>)\\]+?\.(?:png|jpe?g|svg|webp|ico|webmanifest|gif)')


def html_unescape(s):
    return s.replace('&amp;', '&')


def refs_from(url, text, ctype):
    out = set()
    if 'html' in ctype:
        for m in SRCSET.finditer(text):
            for part in html_unescape(m.group(1)).split(','):
                part = part.strip().split(' ')[0]
                if part:
                    out.add(urljoin(url, part))
        for m in ATTR.finditer(text):
            v = html_unescape(m.group(1))
            if not v.startswith(('javascript:', 'mailto:', 'tel:', '#', 'data:')):
                out.add(urljoin(url, v))
        for m in CSSURL.finditer(text):
            out.add(urljoin(url, html_unescape(m.group(1))))
    elif 'css' in ctype or url.endswith('.css'):
        for rx in (CSSURL, CSSIMPORT):
            for m in rx.finditer(text):
                if not m.group(1).startswith('data:'):
                    out.add(urljoin(url, m.group(1)))
    elif 'javascript' in ctype or url.endswith('.js'):
        for m in JSREL.finditer(text):
            out.add(urljoin(url, m.group(1)))
        for m in JSABS.finditer(text):
            out.add(urljoin(ORIGIN, m.group(1)))
    elif 'manifest' in ctype or url.endswith('.webmanifest'):
        try:
            for icon in json.loads(text).get('icons', []):
                out.add(urljoin(url, icon['src']))
        except Exception:
            pass
    return out


def wanted(u):
    p = urlsplit(u)
    if p.scheme != 'https' or p.netloc not in ALLOWED:
        return False
    if p.netloc == 'www.eriro.at' and (p.path.endswith('/') or p.path in ('', '/')):
        return False   # other pages of the site: not part of the landing page copy
    if p.path.endswith(('.html', '.php')):
        return False
    return True


API = ['https://typo3.eriro.at/en?type=834']   # TYPO3 headless "initial data" (navigation, footer...)
extra = [ORIGIN + '/_nuxt/builds/latest.json', ORIGIN + '/favicon.svg'] + API
done = set()
queue = list(urlmap.keys()) + extra
failed = []
while queue:
    url = queue.pop()
    if url in done:
        continue
    done.add(url)
    if url not in urlmap:
        if not wanted(url):
            continue
        body, ctype = fetch(url)
        if body is None:
            failed.append(url)
            continue
        save(url, body, ctype)
        print('+', url[:140])
    rel = urlmap[url]
    ctype = ctypes[url]
    if any(t in ctype for t in ('html', 'css', 'javascript', 'json')) or rel.endswith(('.css', '.js', '.webmanifest')):
        with open(os.path.join(MIRROR, rel), 'rb') as f:
            text = f.read().decode('utf-8', 'replace')
        for r in refs_from(url, text, ctype):
            r = r.split('#')[0]
            if r not in done:
                queue.append(r)

json.dump({'map': urlmap, 'types': ctypes, 'failed': failed}, open(os.path.join(MIRROR, '..', 'url-map.json'), 'w'), indent=1)
print('files:', len(urlmap), 'failed:', len(failed))
for u in failed:
    print('FAILED', u)
