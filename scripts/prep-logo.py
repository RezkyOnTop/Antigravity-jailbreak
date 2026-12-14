"""Buat ulang gambar: dengan resolusi asli (tanpa skala) jadikan transparan + pangkas tepi, simpan sebagai **WebP lossless**,
supaya tidak buram akibat pembesaran dan kompresi lossy."""
import os
from PIL import Image

BASE = r"C:\Users\Administrator\Desktop\Generasi-N-Tanpa-Batas-Antigravity\Generasi-N-Tanpa-Batas-Antigravity\assets"
src = os.path.join(BASE, "logo-neon.png")
out = os.path.join(BASE, "logo-neon-wm.webp")

img = Image.open(src).convert("RGBA")
px = img.load()
w, h = img.size
for y in range(h):
    for x in range(w):
        r, g, b, a = px[x, y]
        if r > 235 and g > 235 and b > 235:
            px[x, y] = (r, g, b, 0)
        elif r > 200 and g > 200 and b > 200:
            px[x, y] = (r, g, b, 120)

bbox = img.getbbox()
if bbox:
    img = img.crop(bbox)

# Tanpa skala: pertahankan resolusi asli, di layar 1:1 ~ 1.03x, tidak buram
img.save(out, "WEBP", lossless=True, quality=100, method=6)
print("size", img.size, "bytes", os.path.getsize(out))
