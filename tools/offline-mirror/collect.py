# Usage: python3 -I collect.py <raw_dir> <requests.json> <out_list.json>
import re, json, sys
from urllib.parse import urljoin, urlparse
raw, reqfile, out = sys.argv[1:]
BASE = 'https://www.hotel-avidea.com/it/'
ORIGIN = 'www.hotel-avidea.com'
html = open(f'{raw}/index.html', encoding='utf-8').read()
urls = set()
def add(u, base=BASE):
    u = u.strip().strip('\'"')
    if not u or u.startswith(('data:', '#', 'mailto:', 'tel:', 'javascript:')): return
    a = urljoin(base, u)
    if urlparse(a).netloc == ORIGIN: urls.add(a.split('#')[0])
# asset-bearing attributes (not <a href>)
for m in re.finditer(r'<(img|script|source|link|video|audio|input)\b[^>]*>', html, re.I):
    tag = m.group(0)
    for attr in ('src', 'href', 'poster', 'data-src'):
        a = re.search(r'\s' + attr + r'="([^"]*)"', tag)
        if a:
            if m.group(1).lower() == 'link' and re.search(r'rel="(canonical|alternate)"', tag): continue
            add(a.group(1))
    for attr in ('srcset', 'data-srcset', 'data-srcset-avif', 'data-srcset-webp'):
        a = re.search(r'\s' + attr + r'="([^"]*)"', tag)
        if a:
            for part in a.group(1).split(','):
                add(re.split(r'[|\s]', part.strip())[0])
for m in re.finditer(r'url\(([^)]*)\)', html): add(m.group(1))
# CSS files
import glob
for f in glob.glob(f'{raw}/*.css.gzip') + glob.glob(f'{raw}/*.css'):
    css = open(f, encoding='utf-8').read()
    for m in re.finditer(r'url\(([^)]*)\)', css): add(m.group(1), 'https://' + ORIGIN + '/typo3temp/assets/compressed/')
# <meta content="/..."> (browserconfig.xml) and the icons listed in the web manifest
for m in re.finditer(r'<meta[^>]*\scontent="(/[^"]*)"', html): add(m.group(1))
import os
mf = os.path.join(raw, 'site.webmanifest')
if os.path.exists(mf):
    for icon in json.load(open(mf)).get('icons', []): add(icon['src'])
bc = os.path.join(raw, 'browserconfig.xml')
if os.path.exists(bc):
    for m in re.finditer(r'src="([^"]+)"', open(bc).read()): add(m.group(1))
# network capture (same-origin, non-document)
for vp, reqs in json.load(open(reqfile)).items():
    for r in reqs:
        if r['type'] != 'document': add(r['url'])
# normalise: strip cache-busting query strings, drop cookie/consent asset
clean = sorted({u.split('?')[0] for u in urls})
json.dump(clean, open(out, 'w'), indent=1)
print(len(clean), 'unique asset urls')
from collections import Counter
print(Counter(urlparse(u).path.split('/')[1] + '/' + urlparse(u).path.rsplit('.',1)[-1] for u in clean))
