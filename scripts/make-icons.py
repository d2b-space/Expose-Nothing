#!/usr/bin/env python3
"""Generate extension icons — anonLLM brand: coal tile, cyan scan brackets,
cream text lines with a rose redaction bar. Drawn once at 512px, downscaled."""
from PIL import Image, ImageDraw

COAL = (27, 27, 27, 255)      # #1B1B1B
CYAN = (0, 240, 255, 255)     # #00F0FF
ROSE = (255, 45, 85, 255)     # #FF2D55
CREAM = (239, 236, 227, 255)  # #EFECE3

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)


def R(x0, y0, x1, y1):
    return [min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)]


# coal tile
d.rounded_rectangle([8, 8, S - 9, S - 9], radius=96, fill=COAL)

# cyan scan brackets in the four corners
m, L, w = 92, 88, 26
for cx, cy, sx, sy in [(m, m, 1, 1), (S - m, m, -1, 1), (m, S - m, 1, -1), (S - m, S - m, -1, -1)]:
    d.rectangle(R(cx, cy, cx + sx * L, cy + sy * w), fill=CYAN)
    d.rectangle(R(cx, cy, cx + sx * w, cy + sy * L), fill=CYAN)

# center: three text lines, the middle one redacted
x0 = 148
d.rounded_rectangle([x0, 198, x0 + 180, 198 + 20], radius=10, fill=CREAM)
d.rounded_rectangle([x0, 244, x0 + 216, 244 + 46], radius=12, fill=ROSE)
d.rounded_rectangle([x0, 316, x0 + 150, 316 + 20], radius=10, fill=CREAM)

for size in (128, 48, 16):
    img.resize((size, size), Image.LANCZOS).save(f"icons/icon{size}.png")

print("icons written: 128, 48, 16")
