#!/usr/bin/env python3
"""Recut map tiles from a punchboard scan along each piece's own hex cells.

The first extraction cropped each tile to a box, so corners showed bits of
the neighbouring pieces (a crystal sitting in a corridor's exit, say). This
cuts every face to the hexes it is made of, on a transparent background.

The cell lists were fitted once against the scans (hex lattice per sheet,
checked front against back) and live in scripts/recut/<expansion>.json, so
this script only draws them. Pages are the PDF's embedded 600 ppi scans,
halved to 300 dpi, which is the resolution the cells are measured in.

Usage:
  python3 scripts/recut_tiles.py --pdf CORE_TOKEN-TILE_FINAL.pdf \\
      [--cuts scripts/recut/core-game.json] [--png-out DIR]

Writes public/map/tiles/*.webp (with alpha). With --png-out it also writes
300 dpi RGBA PNGs, for the digitized collection (bsf-tiles) so a later run of
build_map_assets.py keeps the clean cuts. Needs Pillow and poppler's pdfimages.
"""
import argparse, json, math, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

def page_image(pdf, page, cache):
    """Page `page` (from 0) at 300 dpi: the embedded 600 ppi scan, halved."""
    if page not in cache:
        tmp = Path(tempfile.mkdtemp())
        subprocess.run(['pdfimages', '-j', '-f', str(page + 1), '-l', str(page + 1), str(pdf), str(tmp / 'p')], check=True)
        src = sorted(tmp.glob('p-*'))[0]
        cache[page] = Image.open(src).convert('RGB').reduce(2)
    return cache[page]

def hexagon(cx, cy, a, b, grow=1.0):
    r_x, r_y = a / math.sqrt(3) + grow, 2 * b / 3 + grow
    return [(cx + r_x * math.cos(math.radians(60 * i + 30)), cy + r_y * math.sin(math.radians(60 * i + 30))) for i in range(6)]

def cut(img, spec, inset):
    mask = Image.new('L', img.size, 0)
    d = ImageDraw.Draw(mask)
    for cx, cy in spec['hexes']:
        d.polygon(hexagon(cx, cy, spec['a'], spec['b']), fill=255)
    if inset:
        mask = mask.filter(ImageFilter.MinFilter(2 * inset + 1))
    box = mask.getbbox()
    mask = mask.crop(box).filter(ImageFilter.GaussianBlur(0.8))
    out = img.crop(box).convert('RGBA')
    out.putalpha(mask)
    return out

def main():
    root = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser()
    ap.add_argument('--pdf', required=True)
    ap.add_argument('--cuts', default=str(root / 'scripts/recut/core-game.json'))
    ap.add_argument('--png-out')
    ap.add_argument('--root', default=str(root))
    args = ap.parse_args()
    spec = json.loads(Path(args.cuts).read_text())
    root = Path(args.root)
    cache, total = {}, 0
    for tid, t in sorted(spec['tiles'].items()):
        piece = cut(page_image(args.pdf, t['page'], cache), t, spec.get('inset_px', 6))
        stem = Path(t['image']).stem
        if args.png_out:
            Path(args.png_out).mkdir(parents=True, exist_ok=True)
            piece.save(Path(args.png_out) / f'{stem}.png')
        web = piece
        if web.width > t['max_w']:
            web = web.resize((t['max_w'], round(web.height * t['max_w'] / web.width)), Image.LANCZOS)
        dst = root / 'public' / t['image']
        web.save(dst, 'WEBP', quality=80)
        total += dst.stat().st_size
        print(f'{tid}: {piece.width}x{piece.height} -> {dst.name}')
    print(f"{len(spec['tiles'])} tiles recut, {total / 1e6:.1f} MB of WebP")

if __name__ == '__main__':
    main()
