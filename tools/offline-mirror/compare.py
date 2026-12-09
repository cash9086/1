# Usage: python3 -I compare.py <verify_dir>
import sys, os
from PIL import Image, ImageChops
d = sys.argv[1]
for vp in ('desktop-1920', 'laptop-1366', 'tablet-1024', 'mobile-390'):
    for part in ('top', 'full'):
        a = Image.open(f'{d}/live-{vp}-{part}.png').convert('RGB')
        b = Image.open(f'{d}/offline-{vp}-{part}.png').convert('RGB')
        if a.size != b.size:
            print(f'{vp:13s} {part:4s} SIZE DIFFERS live={a.size} offline={b.size}'); continue
        diff = ImageChops.difference(a, b).convert('L')
        hist = diff.histogram(); total = a.size[0] * a.size[1]
        changed = sum(hist[25:])  # pixels differing by more than ~10%
        print(f'{vp:13s} {part:4s} size={a.size} identical={hist[0]/total:7.2%} visibly-different={changed/total:7.3%}')
        if part == 'full':
            mask = diff.point(lambda v: 255 if v > 24 else 0)
            # rows with differences, grouped into bands
            w, h = mask.size; px = mask.load(); bands = []; start = None
            rows = [any(px[x, y] for x in range(0, w, 4)) for y in range(h)]
            for y, r in enumerate(rows + [False]):
                if r and start is None: start = y
                if not r and start is not None:
                    if bands and start - bands[-1][1] < 40: bands[-1] = (bands[-1][0], y)
                    else: bands.append((start, y))
                    start = None
            print('   differing bands (y ranges):', bands[:12])
            Image.composite(Image.new('RGB', a.size, (255, 0, 0)), b, mask).save(f'{d}/diff-{vp}.png')
