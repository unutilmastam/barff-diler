#!/usr/bin/env python3
"""
B46: ilova ikonkalari mijoz bergan rasmdan (assets/brand/app-icons-source.jpg, 2026-12-14):
AGENT (diler), ADMIN, KURIER (kuryer), OMBOR. SMY — o'zgarmaydi (gen-app-icons.mjs).

  python3 -I scripts/app-icons-from-art.py && node scripts/gen-splash.mjs

Har ilova uchun apps/<id>/public/icons/: icon-192.png, icon-512.png, apple-touch-icon-180.png,
maskable-512.png (Android: rasm xavfsiz zonada, fon — rasmning xiralashtirilgan nusxasi),
boot.webp (JS yuklanguncha ko'rinadigan belgi), favicon.svg (ichida 64 px rasm).
Burchaklar kesiladi (to'liq kvadrat) — iOS / Android o'zi yumaloqlaydi.
"""
import base64
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets/brand/app-icons-source.jpg'
# Manbadagi plitkalar (chap-yuqori x, y), o'lcham 262 px; burchak radiusi ~60 px.
TILES = {'diler': (74, 231), 'admin': (385, 231), 'kuryer': (696, 231), 'ombor': (1007, 232)}
SIZE = 262
INSET = 20  # yumaloq burchak va soya chegarasidan ichkarida


def art(src: Image.Image, x: int, y: int) -> Image.Image:
    box = (x + INSET, y + INSET, x + SIZE - INSET, y + SIZE - INSET)
    return src.crop(box)


def scaled(img: Image.Image, n: int) -> Image.Image:
    out = img.resize((n, n), Image.LANCZOS)
    return out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2)) if n > img.width else out


def maskable(img: Image.Image, n: int = 512, safe: float = 0.78) -> Image.Image:
    bg = img.resize((n, n), Image.LANCZOS).filter(ImageFilter.GaussianBlur(n * 0.08))
    inner = int(n * safe)
    fg = scaled(img, inner)
    mask = Image.new('L', (inner, inner), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, inner - 1, inner - 1), radius=int(inner * 0.2), fill=255)
    off = (n - inner) // 2
    bg.paste(fg, (off, off), mask)
    return bg


def favicon(img: Image.Image) -> str:
    buf = io.BytesIO()
    scaled(img, 64).save(buf, 'PNG', optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode()
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        '<clipPath id="r"><rect width="64" height="64" rx="14"/></clipPath>'
        f'<image clip-path="url(#r)" width="64" height="64" href="data:image/png;base64,{b64}"/>'
        '</svg>\n'
    )


def main() -> None:
    src = Image.open(SRC).convert('RGB')
    for app, (x, y) in TILES.items():
        out = ROOT / 'apps' / app / 'public' / 'icons'
        a = art(src, x, y)
        scaled(a, 512).save(out / 'icon-512.png', optimize=True)
        scaled(a, 192).save(out / 'icon-192.png', optimize=True)
        scaled(a, 180).save(out / 'apple-touch-icon-180.png', optimize=True)
        maskable(a).save(out / 'maskable-512.png', optimize=True)
        scaled(a, 192).save(out / 'boot.webp', 'WEBP', quality=82)
        (out / 'favicon.svg').write_text(favicon(a))
        print(app, 'ok')


if __name__ == '__main__':
    main()
