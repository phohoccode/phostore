"""Regenerate Admin variants of the existing PhoStore PNGs (requires Pillow).

Run from any directory: python scripts/generate-admin-pwa-icons.py
The Customer icons are inputs only and are never overwritten.
"""

from pathlib import Path

from PIL import Image, ImageDraw


ICONS = Path(__file__).resolve().parents[1] / "apps/admin/public/icons"


def admin_variant(filename: str, origin: tuple[int, int]) -> Image.Image:
    image = Image.open(ICONS / filename).convert("RGBA")
    draw = ImageDraw.Draw(image)
    x, y = origin
    draw.ellipse((x, y, x + 130, y + 130), fill="#245B4F", outline="#FFFFFF", width=5)
    draw.polygon(
        [(x + 28, y + 38), (x + 102, y + 38), (x + 102, y + 78),
         (x + 65, y + 110), (x + 28, y + 78)],
        fill="#F4C95D",
    )
    draw.line(
        [(x + 45, y + 64), (x + 63, y + 82), (x + 96, y + 45)],
        fill="#245B4F", width=8, joint="curve",
    )
    return image


regular = admin_variant("icon-512x512.png", (355, 28))
for size in (192, 512):
    regular.resize((size, size), Image.Resampling.LANCZOS).save(
        ICONS / f"admin-icon-{size}x{size}.png", optimize=True,
    )

# Keep the whole badge inside the central 80% diameter maskable safe circle.
admin_variant("icon-maskable-512x512.png", (295, 100)).save(
    ICONS / "admin-icon-maskable-512x512.png", optimize=True,
)

# iOS expects an opaque square; Safari applies its own rounded corner mask.
apple = Image.new("RGB", (512, 512), "#35977D")
apple.paste(regular, mask=regular.getchannel("A"))
apple.resize((180, 180), Image.Resampling.LANCZOS).save(
    ICONS / "admin-apple-touch-icon.png", optimize=True,
)
