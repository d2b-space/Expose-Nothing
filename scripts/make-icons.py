#!/usr/bin/env python3
"""Generate extension icons — light 'paper' brand style:
paper tile, teal scan brackets, grey text lines, INK redaction bar
(the classic blacked-out-document look). Drawn at 512px, downscaled."""
from PIL import Image, ImageDraw

PAPER = (247, 245, 239, 255)   # #F7F5EF
EDGE = (21, 21, 21, 110)       # soft ink outline so the tile reads on light UIs
TEAL = (10, 138, 148, 255)     # #0A8A94
INK = (21, 21, 21, 255)        # #151515 — the redaction bar
GREY = (154, 150, 138, 255)    # dim ink — surrounding text lines

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)


def R(x0, y0, x1, y1):
    return [min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)]


# paper tile with a soft ink outline
d.rounded_rectangle([8, 8, S - 9, S - 9], radius=96, fill=PAPER, outline=EDGE, width=6)

# teal scan brackets in the four corners
m, L, w = 92, 88, 26
for cx, cy, sx, sy in [(m, m, 1, 1), (S - m, m, -1, 1), (m, S - m, 1, -1), (S - m, S - m, -1, -1)]:
    d.rectangle(R(cx, cy, cx + sx * L, cy + sy * w), fill=TEAL)
    d.rectangle(R(cx, cy, cx + sx * w, cy + sy * L), fill=TEAL)

# center: three text lines, the middle one redacted with an ink bar
x0 = 148
d.rounded_rectangle([x0, 198, x0 + 180, 198 + 20], radius=10, fill=GREY)
d.rounded_rectangle([x0, 244, x0 + 216, 244 + 46], radius=8, fill=INK)
d.rounded_rectangle([x0, 316, x0 + 150, 316 + 20], radius=10, fill=GREY)

for size in (128, 48, 16):
    img.resize((size, size), Image.LANCZOS).save(f"icons/icon{size}.png")

print("light icons written: 128, 48, 16")
