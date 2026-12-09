# Build the offline copy.
# Usage: python3 -I build.py <raw_dir> <staged_site_dir> <out_dir>
import os, re, shutil, sys

raw, staged, out = sys.argv[1:]
LIVE = 'https://www.hotel-avidea.com'
ASSET_ROOTS = ('fileadmin', 'redakteure', 'typo3temp')
counts = {}


def sub(pattern, repl, text, name, flags=0, expect=None):
    new, n = re.subn(pattern, repl, text, flags=flags)
    counts[name] = n
    if expect is not None and n != expect:
        raise SystemExit(f'{name}: expected {expect} replacements, got {n}')
    return new


def local(path):
    """'/fileadmin/x.css.gzip?123' -> 'fileadmin/x.css' (relative, no query)."""
    p = path.split('?')[0].lstrip('/')
    p = re.sub(r'\.(css|js)\.gzip$', r'.\1', p)
    return p


# 1. copy assets ------------------------------------------------------------
if os.path.exists(out):
    shutil.rmtree(out)
os.makedirs(out)
for root in ASSET_ROOTS:
    shutil.copytree(os.path.join(staged, root), os.path.join(out, root))
comp = os.path.join(out, 'typo3temp/assets/compressed')
for f in os.listdir(comp):
    if f.endswith('.gzip'):
        os.rename(os.path.join(comp, f), os.path.join(comp, f[:-5]))

# 2. CSS: root-relative url() -> relative to typo3temp/assets/compressed/ ---
for f in os.listdir(comp):
    if not f.endswith('.css'):
        continue
    fp = os.path.join(comp, f)
    css = open(fp, encoding='utf-8').read()
    css = sub(r"url\((['\"]?)/(%s)/" % '|'.join(ASSET_ROOTS), r'url(\1../../../\2/', css, 'css-urls')
    open(fp, 'w', encoding='utf-8').write(css)

# 3. JS: preloader builds 'https://'+hostname+path -> plain relative path ----
for f in os.listdir(comp):
    if not f.endswith('.js'):
        continue
    fp = os.path.join(comp, f)
    js = open(fp, encoding='utf-8').read()
    js = sub(r"'https://'\+document\.location\.hostname\+", "", js, 'js-preload-' + f[:14])
    js = sub(r"'/fileadmin/", "'fileadmin/", js, 'js-fileadmin-' + f[:14])
    open(fp, 'w', encoding='utf-8').write(js)

# 4. manifest icons -> relative to the manifest's own folder ------------------
fav = os.path.join(out, 'fileadmin/template/images/favicon')
for name, attr in (('site.webmanifest', '"'), ('browserconfig.xml', 'src="')):
    fp = os.path.join(fav, name)
    if os.path.exists(fp):
        t = open(fp, encoding='utf-8').read()
        t = sub(re.escape(attr) + r'/fileadmin/template/images/favicon/([^"?]+)(\?[^"]*)?"', attr + r'\1"', t, name)
        open(fp, 'w', encoding='utf-8').write(t)

# 5. HTML ---------------------------------------------------------------------
html = open(os.path.join(raw, 'index.html'), encoding='utf-8').read()

# 5a. third-party tracking / consent / external player scripts
html = sub(r'<script>\s*window\.tacReady=false;.*?</script>', '', html, 'tac-inline', re.S, 1)
html = sub(r'<script src="https://cdntag\.tarteaucitron\.io/[^"]*"></script>', '', html, 'tac-loader', expect=1)
html = sub(r"<script>\s*\(function\(w,d,s,l,i\)\{.*?googletagmanager\.com/gtm\.js.*?</script>", '', html, 'gtm', re.S, 1)
html = sub(r'<noscript><iframe src="https://www\.googletagmanager\.com/ns\.html[^"]*"[^>]*></iframe></noscript>', '', html, 'gtm-noscript', expect=1)
html = sub(r'<script src="https://files\.tt-consulting\.com/js/powermail/marketing-info\.js"[^>]*></script>', '', html, 'marketing-info', expect=1)
html = sub(r'<script src="https://player\.vimeo\.com/api/player\.js"></script>', '', html, 'vimeo-api', expect=1)
html = sub(r'\s*<link rel="(preconnect|dns-prefetch)" href="[^"]*"[^>]*>', '', html, 'preconnect', expect=5)

# 5b. hero: Vimeo iframe -> local <video>; hides itself if the file is absent,
#     leaving the site's own cover image (the same image Vimeo shows first).
video = ('<video id="ytplayer" class="offline-hero-video" style="height:100vh;" autoplay muted loop playsinline '
         'preload="auto" aria-hidden="true"><source src="media/hero-video.mp4" type="video/mp4" '
         "onerror=\"this.parentNode.style.display='none'\"></video>")
html = sub(r'<iframe id="ytplayer"[^>]*src="https://player\.vimeo\.com/video/[^"]*"[^>]*></iframe>', video, html, 'hero-video', expect=1)
override = ('<style id="offline-overrides">.sectionHeader .video video#ytplayer{display:block;flex-shrink:0;'
            'width:100vw;min-width:100vw;height:100vh;object-fit:cover}</style>')
html = sub(r'</head>', override + '</head>', html, 'override-css', expect=1)

# 5c. links to the rest of the site -> live site (only the landing page is copied)
html = sub(r'(<a\b[^>]*\shref=")/it/(")', r'\1index.html\2', html, 'home-links')
html = sub(r'(<a\b[^>]*\shref=")/(?!/)', r'\1' + LIVE + '/', html, 'page-links')
html = sub(r'(<form\b[^>]*\saction=")/(?!/)', r'\1' + LIVE + '/', html, 'form-actions')

# 5d. assets: root-relative -> relative, in any attribute and in comma lists
html = sub(r'(?<=["\',(])/((?:%s)/[^"\',|\s)]*)' % '|'.join(ASSET_ROOTS),
           lambda m: local(m.group(1)), html, 'asset-paths')

open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(html)
os.makedirs(os.path.join(out, 'media'), exist_ok=True)

for k, v in counts.items():
    print(f'{k:28s} {v}')
leftover = re.findall(r'(?:src|href|action|content|data-[a-z-]+)="/(?!/)[^"]*"', html)
print('root-relative attributes left:', len(leftover), leftover[:5])
ext = sorted(set(re.findall(r'(?:src)="(https?://[^"/]+)', html)))
print('external src left:', ext)
