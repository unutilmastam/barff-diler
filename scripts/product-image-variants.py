#!/usr/bin/env python3
"""MOCK mahsulot rasmlaridan 200/400/800 px WebP variantlarini yaratadi (B08, docs/15 §C).

Ishga tushirish (faqat yangi rasm qo'shilganda, natija repoga qo'shiladi):
    python3 scripts/product-image-variants.py
Server tomonda rasm qayta ishlanmaydi (native modul yo'q): yuklanadigan rasmlarni brauzer
o'zi 3 o'lchamda tayyorlaydi (apps/admin), MOCK rasmlar esa shu skript bilan.
"""
import os
import sys

from PIL import Image

BASE = os.path.join(os.path.dirname(__file__), "..", "assets", "products")
WIDTHS = (200, 400, 800)

for flavor in sorted(os.listdir(BASE)):
    src = os.path.join(BASE, flavor, f"{flavor}-350-front.png")
    if not os.path.exists(src):
        continue
    im = Image.open(src)
    for w in WIDTHS:
        h = round(im.height * w / im.width)
        out = os.path.join(BASE, flavor, f"{flavor}-350-front-{w}.webp")
        im.resize((w, h), Image.LANCZOS).save(out, "WEBP", quality=82, method=6)
        sys.stdout.write(f"{out}\n")
