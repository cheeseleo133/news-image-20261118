"""Render src/poster.html to a crisp, supersampled 1024x1024 entry.png (< 1 MiB) and a 300x300 legibility preview."""

from pathlib import Path
import subprocess
import sys
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
HTML_PATH = ROOT / "src" / "poster.html"
PREVIEW_DIR = ROOT / "preview"
RAW_PNG = PREVIEW_DIR / "raw_render.png"
THUMB_300 = PREVIEW_DIR / "thumb_300.png"
ENTRY_PNG = ROOT / "entry.png"

CHROME_CANDIDATES = [
    Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]


def find_browser() -> Path:
    for candidate in CHROME_CANDIDATES:
        if candidate.exists():
            return candidate
    raise FileNotFoundError("No local Chromium browser found")


def render() -> None:
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    browser = find_browser()
    file_url = HTML_PATH.as_uri()

    # Render at 2x device scale factor (2048x2048) then downsample with Lanczos to 1024x1024 for ultra-clean text & vectors
    cmd = [
        str(browser),
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=2",
        "--window-size=1024,1024",
        f"--screenshot={RAW_PNG}",
        file_url,
    ]
    subprocess.run(cmd, check=True)

    with Image.open(RAW_PNG) as im:
        rgb = im.convert("RGB")
        # Crop exact 2048x2048 top-left viewport if headless adds any chrome margin, else resize directly
        if rgb.size != (2048, 2048):
            w = min(rgb.width, 2048)
            h = min(rgb.height, 2048)
            rgb = rgb.crop((0, 0, w, h))
        final_1024 = rgb.resize((1024, 1024), Image.Resampling.LANCZOS)

        # Quantize to 256 adaptive colors for compact lossless PNG well below 1 MiB while preserving razor-sharp edges
        quantized = final_1024.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        quantized.save(ENTRY_PNG, format="PNG", optimize=True)

        # Also save a 300x300 preview to verify the judge's 300px legibility criterion
        thumb = final_1024.resize((300, 300), Image.Resampling.LANCZOS)
        thumb.save(THUMB_300, format="PNG", optimize=True)

    size_bytes = ENTRY_PNG.stat().st_size
    print(f"Rendered {ENTRY_PNG} ({size_bytes:,} bytes, 1024x1024) and {THUMB_300}")
    if size_bytes > 1_048_576:
        sys.exit(f"ERROR: entry.png exceeds 1 MiB ({size_bytes} bytes)")


if __name__ == "__main__":
    render()
