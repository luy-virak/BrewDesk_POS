import io
import os
import uuid
from PIL import Image, ImageOps

# Protect server RAM against decompression bombs on user-uploaded images
Image.MAX_IMAGE_PIXELS = 25_000_000

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
LOGOS_DIR = os.path.join(UPLOADS_DIR, "logos")
MENU_DIR = os.path.join(UPLOADS_DIR, "menu")

os.makedirs(LOGOS_DIR, exist_ok=True)
os.makedirs(MENU_DIR, exist_ok=True)

MAX_MENU_IMAGE_BYTES = 150 * 1024  # < 150 KB WebP


def _prepare_rgb_or_rgba(raw_bytes: bytes, allow_alpha: bool = True) -> Image.Image:
    img = Image.open(io.BytesIO(raw_bytes))
    img = ImageOps.exif_transpose(img)
    if allow_alpha and img.mode in ("RGBA", "LA", "P"):
        return img.convert("RGBA")
    return img.convert("RGB")


def save_compressed_logo(raw_bytes: bytes) -> str:
    """Center-crop and compress a coffee shop logo to 256x256 WebP."""
    img = _prepare_rgb_or_rgba(raw_bytes, allow_alpha=True)
    fitted = ImageOps.fit(img, (256, 256), method=Image.Resampling.LANCZOS)

    filename = f"logo_{uuid.uuid4().hex[:12]}.webp"
    out_path = os.path.join(LOGOS_DIR, filename)

    buf = io.BytesIO()
    fitted.save(buf, format="WEBP", quality=85, method=6)
    with open(out_path, "wb") as f:
        f.write(buf.getvalue())

    return f"/uploads/logos/{filename}"


def save_compressed_menu_photo(raw_bytes: bytes) -> str:
    """Resize and iteratively compress a drink photo to <150 KB WebP."""
    img = _prepare_rgb_or_rgba(raw_bytes, allow_alpha=False)
    fitted = ImageOps.fit(img, (720, 720), method=Image.Resampling.LANCZOS)

    best_bytes = b""
    for quality in (82, 74, 65, 55, 45, 35):
        buf = io.BytesIO()
        fitted.save(buf, format="WEBP", quality=quality, method=6)
        data = buf.getvalue()
        best_bytes = data
        if len(data) <= MAX_MENU_IMAGE_BYTES:
            break

    # If still > 150KB on extremely noisy images, scale down slightly
    if len(best_bytes) > MAX_MENU_IMAGE_BYTES:
        smaller = ImageOps.fit(fitted, (512, 512), method=Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        smaller.save(buf, format="WEBP", quality=60, method=6)
        best_bytes = buf.getvalue()

    filename = f"drink_{uuid.uuid4().hex[:12]}.webp"
    out_path = os.path.join(MENU_DIR, filename)
    with open(out_path, "wb") as f:
        f.write(best_bytes)

    return f"/uploads/menu/{filename}"
