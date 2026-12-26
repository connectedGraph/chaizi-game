# -*- coding: utf-8 -*-
"""Rasterise stroke subsets and compare them with a component's own glyph.

Score = tolerant F1: ink of each 64x64 bitmap must fall inside the dilated ink of the other.
"""
import re
from PIL import Image, ImageDraw, ImageFilter
import build_levels as B

TOK = re.compile(r'[MLQCZ]|-?\d+(?:\.\d+)?')
SIZE = 128
N = 64
DILATE = 5

def path_points(d, steps=12):
    toks = TOK.findall(d)
    i = 0
    polys = []
    cur = None
    start = None
    cmd = None
    def num():
        nonlocal i
        v = float(toks[i]); i += 1
        return v
    while i < len(toks):
        t = toks[i]
        if t in 'MLQCZ':
            cmd = t; i += 1
            if cmd == 'Z':
                if cur is not None:
                    polys.append((cur, start)); cur = None
                continue
        if cmd == 'M':
            x = num(); y = num(); cur = [(x, y)]; start = (x, y); cmd = 'L'
        elif cmd == 'L':
            x = num(); y = num(); cur.append((x, y))
        elif cmd in ('Q', 'C'):
            if cmd == 'Q':
                cx = num(); cy = num(); x = num(); y = num()
                c1x, c1y, c2x, c2y = cx, cy, x, y
            else:
                c1x = num(); c1y = num(); c2x = num(); c2y = num(); x = num(); y = num()
            x0, y0 = cur[-1]
            for k in range(1, steps + 1):
                t = k / steps
                if cmd == 'Q':
                    px = (1-t)**2*x0 + 2*(1-t)*t*c1x + t*t*x
                    py = (1-t)**2*y0 + 2*(1-t)*t*c1y + t*t*y
                else:
                    px = (1-t)**3*x0 + 3*(1-t)**2*t*c1x + 3*(1-t)*t*t*c2x + t**3*x
                    py = (1-t)**3*y0 + 3*(1-t)**2*t*c1y + 3*(1-t)*t*t*c2y + t**3*y
                cur.append((px, py))
        else:
            i += 1
    return polys

def render(char, stroke_idx=None, size=SIZE):
    g = B.GFX[char]
    strokes = g['strokes']
    if stroke_idx is None:
        stroke_idx = range(len(strokes))
    img = Image.new('L', (size, size), 0)
    drw = ImageDraw.Draw(img)
    s = size / 1024.0
    for k in stroke_idx:
        for poly, _ in path_points(strokes[k]):
            pts = [(x * s, (900 - y) * s) for x, y in poly]
            if len(pts) >= 3:
                drw.polygon(pts, fill=255)
    return img

def mask_norm(char, stroke_idx=None, n=N):
    img = render(char, stroke_idx)
    bbox = img.getbbox()
    if not bbox:
        return None
    img = img.crop(bbox).resize((n, n), Image.BILINEAR)
    return img.point(lambda v: 255 if v > 80 else 0)

def f1(a, b, dilate=DILATE):
    if a is None or b is None:
        return 0.0
    da = a.filter(ImageFilter.MaxFilter(2 * dilate + 1))
    db = b.filter(ImageFilter.MaxFilter(2 * dilate + 1))
    pa, pb, pda, pdb = a.tobytes(), b.tobytes(), da.tobytes(), db.tobytes()
    ka = sum(1 for x in pa if x) or 1
    kb = sum(1 for x in pb if x) or 1
    cov_a = sum(1 for x, y in zip(pa, pdb) if x and y) / ka
    cov_b = sum(1 for x, y in zip(pb, pda) if x and y) / kb
    return 2 * cov_a * cov_b / (cov_a + cov_b) if (cov_a + cov_b) else 0.0

def similarity(big, idxs, comp):
    return f1(mask_norm(big, idxs), mask_norm(comp))
