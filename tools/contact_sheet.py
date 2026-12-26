# -*- coding: utf-8 -*-
"""Render review sheets: for every accepted stroke mapping, subset render vs component glyph."""
import sys
import paths
import build_data as D
import verify_glyph as V
import emit_data as E
from PIL import Image, ImageDraw, ImageFont, ImageOps

FONT = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc', 15)
COLS = 5
CW, CH = 188, 140

def sheet(phrase, path):
    ans, hs, details = D.build_level(phrase)
    seen = set(); cells = []
    for d in details:
        if d['src'] in ('本字', '笔画'):
            continue
        key = (d['ci'], d['st'], d['c'], d['label'])
        if key in seen:
            continue
        seen.add(key)
        sub_idx = range(d['st'], d['st'] + d['c'])
        sim = V.similarity(phrase[d['ci']], sub_idx, d['label'])
        cells.append((d, sim, V.render(phrase[d['ci']], sub_idx, size=84), V.render(d['label'], None, size=84)))
    rows = (len(cells) + COLS - 1) // COLS
    img = Image.new('RGB', (COLS * CW, rows * CH + 6), 'white')
    dr = ImageDraw.Draw(img)
    for i, (d, sim, sub, comp) in enumerate(cells):
        r, c = divmod(i, COLS)
        x0, y0 = c * CW, r * CH
        img.paste(ImageOps.invert(sub).convert('RGB'), (x0 + 4, y0 + 18))
        img.paste(ImageOps.invert(comp).convert('RGB'), (x0 + 96, y0 + 18))
        dr.rectangle([x0 + 2, y0 + 2, x0 + CW - 2, y0 + CH - 2], outline=(222, 222, 222))
        dr.text((x0 + 6, y0 + 2), '%s[%d:%d] -> %s  %.2f' % (phrase[d['ci']], d['st'], d['st'] + d['c'], d['label'], sim), fill=(20, 20, 20), font=FONT)
    img.save(path)
    return len(cells)

if __name__ == '__main__':
    phrases = sys.argv[1:]
    if not phrases:
        phrases = [p for _, items in E.CHAPTERS for p, _ in items] + [p for p, _ in E.EXTRA_DAILY]
    paths.REVIEW.mkdir(parents=True, exist_ok=True)
    for ph in phrases:
        n = sheet(ph, paths.REVIEW / ('sheet-%s.png' % ph))
        print(ph, n)
