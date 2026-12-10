"""Builds the ArchFlow logo files in frontend/public from one drawing.

Run from the repo root:  python3 frontend/scripts/make_logo_assets.py
Needs Pillow. The shapes match src/components/Logo.js (200x200 grid).
"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "public")
FONT_BOLD = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"

MARK = dict(bg="#ffffff", l="#f4b9a6", r="#cc2900", d="#0c1126")
TILE = dict(bg="#cc2900", l="#f7c6b6", r="#ffffff", d="#0c1126")

LEG_L = ((52, 168), (62, 96), (100, 78))
LEG_R = ((100, 78), (138, 96), (148, 168))
TIP = [((100, 14), (100, 14), (81, 40), (81, 54)), ((81, 54), (81, 65), (89, 73), (100, 73)),
       ((100, 73), (111, 73), (119, 65), (119, 54)), ((119, 54), (119, 40), (100, 14), (100, 14))]


def quad(p0, p1, p2, n=120):
    return [tuple((1 - t) ** 2 * p0[i] + 2 * (1 - t) * t * p1[i] + t * t * p2[i] for i in (0, 1))
            for t in (k / n for k in range(n + 1))]


def cubic(p0, p1, p2, p3, n=60):
    return [tuple((1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t * t * p2[i] + t ** 3 * p3[i]
                  for i in (0, 1)) for t in (k / n for k in range(n + 1))]


def draw_logo(img, x, y, size, c, rounded=True, glyph_scale=1.0):
    """Draws the logo into img at (x, y) with the given pixel size."""
    S = 4  # supersample for smooth edges
    W = size * S
    layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    g = ImageDraw.Draw(layer)
    if c.get("bg"):
        if rounded:
            g.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(48 / 200 * W), fill=c["bg"])
        else:
            g.rectangle([0, 0, W, W], fill=c["bg"])
    k = W / 200 * glyph_scale
    off = W / 2 - 100 * k  # keep the glyph centred when scaled (maskable safe zone)
    P = lambda p: (off + p[0] * k, off + p[1] * k)
    rad = 15 * k
    for leg, col in ((LEG_L, c["l"]), (LEG_R, c["r"])):
        # A round-capped stroke = a dense row of discs along the curve.
        for px, py in (P(p) for p in quad(*leg, n=600)):
            g.ellipse([px - rad, py - rad, px + rad, py + rad], fill=col)
    tip = [P(p) for seg in TIP for p in cubic(*seg)]
    if c.get("bg"):  # thin outline in the tile colour, so the tip stays separate from the legs
        o = 3.5 * k
        for px, py in tip:
            g.ellipse([px - o, py - o, px + o, py + o], fill=c["bg"])
    g.polygon(tip, fill=c["d"])
    layer = layer.resize((size, size), Image.LANCZOS)
    img.alpha_composite(layer, (x, y))


def icon(size, c, rounded=True, glyph_scale=1.0, bg_fill=None):
    img = Image.new("RGBA", (size, size), bg_fill or (0, 0, 0, 0))
    draw_logo(img, 0, 0, size, c, rounded, glyph_scale)
    return img


def save(img, name, rgb=False):
    path = os.path.join(OUT, name)
    (img.convert("RGB") if rgb else img).save(path, optimize=True)
    print("wrote", name, img.size)


def main():
    # Browser tab icons: the red tile reads best at 16-48 px.
    ico = icon(256, TILE)
    ico.save(os.path.join(OUT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
    print("wrote favicon.ico")
    save(icon(32, TILE), "favicon-32.png")
    # iOS home screen: full square (iOS rounds the corners itself), no transparency.
    save(icon(180, TILE, rounded=False), "apple-touch-icon.png", rgb=True)
    # PWA / Android icons
    save(icon(192, TILE), "logo192.png")
    save(icon(512, TILE), "logo512.png")
    # Maskable: full-bleed red; the glyph sits inside the 80% safe zone so any mask shape fits.
    save(icon(512, TILE, rounded=False, glyph_scale=0.72), "maskable-512.png", rgb=True)
    # Google sign-in consent screen: 120x120, square.
    save(icon(120, TILE, rounded=False, glyph_scale=0.86), "google-logo-120.png", rgb=True)

    # Link preview (Open Graph / Twitter card), 1200x630.
    og = Image.new("RGBA", (1200, 630), "#faf9f6")
    d = ImageDraw.Draw(og)
    d.rectangle([0, 0, 1200, 10], fill="#cc2900")
    draw_logo(og, 96, 175, 220, MARK)
    d.rounded_rectangle([96, 175, 316, 395], radius=53, outline="#e7e2da", width=2)
    d.text((370, 190), "ArchFlow", font=ImageFont.truetype(FONT_BOLD, 92), fill="#16181d")
    sub = ImageFont.truetype(FONT_REG, 34)
    d.text((374, 312), "Describe your system in plain words.", font=sub, fill="#4a4d55")
    d.text((374, 360), "Get the SRS, UML diagrams, database and architecture.", font=ImageFont.truetype(FONT_REG, 28), fill="#6b6e76")
    d.text((96, 540), "arcflow.codebread.fun", font=ImageFont.truetype(FONT_REG, 26), fill="#cc2900")
    save(og, "og-image.png", rgb=True)


if __name__ == "__main__":
    main()
