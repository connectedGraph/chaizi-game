# -*- coding: utf-8 -*-
"""Generate PWA icons (public/icon-*.png, apple-touch-icon.png) and icon.svg."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / 'apps' / 'web' / 'public'
PUB.mkdir(parents=True, exist_ok=True)
FONT_SERIF = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'
FONT_SANS = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'

def pick_font(size):
    for p in (FONT_SERIF, FONT_SANS, '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf'):
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

def icon(size, rounded=True):
    s = 4
    W = size * s
    img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # warm golden background
    for y in range(W):
        t = y / W
        c = (int(255 - 20 * t), int(224 - 60 * t), int(120 - 50 * t), 255)
        d.line([(0, y), (W, y)], fill=c)
    if rounded:
        # white playing-card panel
        pad = int(W * 0.12)
        d.rounded_rectangle([pad, pad, W - pad, W - pad], radius=int(W * 0.12), fill=(253, 252, 250, 255), outline=(190, 180, 165, 255), width=max(2, W // 128))
    f = pick_font(int(W * 0.5))
    txt = '拆'
    bbox = d.textbbox((0, 0), txt, font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((W - tw) / 2 - bbox[0], (W - th) / 2 - bbox[1]), txt, font=f, fill=(212, 59, 42, 255))
    fa = pick_font(int(W * 0.11))
    d.text((W * 0.185, W * 0.15), 'A', font=fa, fill=(212, 59, 42, 255))
    d.text((W * 0.72, W * 0.72), '♥', font=fa, fill=(212, 59, 42, 255))
    return img.resize((size, size), Image.LANCZOS)

def main():
    icon(512).save(PUB / 'icon-512.png')
    icon(192).save(PUB / 'icon-192.png')
    icon(180, rounded=False).convert('RGB').save(PUB / 'apple-touch-icon.png')
    (PUB / 'icon.svg').write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        '<rect width="64" height="64" rx="14" fill="#e9b44c"/>'
        '<rect x="8" y="8" width="48" height="48" rx="8" fill="#fdfcfa" stroke="#beb4a5" stroke-width="1.5"/>'
        '<text x="17" y="20" font-family="Georgia,serif" font-weight="700" font-size="12" fill="#d43b2a">A</text>'
        '<text x="32" y="44" text-anchor="middle" font-family="serif" font-weight="900" font-size="32" fill="#d43b2a">拆</text>'
        '<text x="48" y="58" text-anchor="middle" font-size="12" fill="#d43b2a">♥</text>'
        '</svg>', encoding='utf-8')
    print('icons written to', PUB)

if __name__ == '__main__':
    main()
