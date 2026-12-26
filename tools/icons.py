"""Draws the app's icons from the same shapes as the Android icon. Needs cairosvg."""
from pathlib import Path

import cairosvg

GOLD, BACKGROUND = "#CBB57C", "#151513"
FRAME = "M31,42V36A5,5 0,0 1,36 31H42 M66,31H72A5,5 0,0 1,77 36V42 M77,66V72A5,5 0,0 1,72 77H66 M42,77H36A5,5 0,0 1,31 72V66"
FLAME = "M55,25C57,36 73,44 73,62C73,73.5 64.5,82 54,82C43.5,82 35,73.5 35,62C35,54.5 38.5,49.5 42.5,45.5C43.2,50.5 45.5,53.6 48.8,54.6C47.6,43.5 49,33 55,25Z"
SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72">
  <rect x="18" y="18" width="72" height="72" fill="{BACKGROUND}"/>
  <path d="{FRAME}" fill="none" stroke="{GOLD}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="{FLAME}" fill="{GOLD}" transform="translate(54 54.5) scale(0.6) translate(-54 -54)"/>
</svg>"""

for size in (180, 192, 512):
    path = Path(__file__).parent.parent / "icons" / f"icon-{size}.png"
    cairosvg.svg2png(SVG.encode(), write_to=str(path), output_width=size, output_height=size)
