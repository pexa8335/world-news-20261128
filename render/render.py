import os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
HTML_PATH = ROOT / "render" / "broadsheet.html"
OUT_PNG = ROOT / "entry.png"
SCRATCH_PREVIEW = Path(
    r"C:\Users\My PC\.gemini\antigravity\brain\dee123f8-bc4a-44de-9901-40adcf072f97\scratch\preview-300.png"
)


def main() -> None:
    SCRATCH_PREVIEW.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1024, "height": 1024}, device_scale_factor=1)
        page.goto(HTML_PATH.as_uri(), wait_until="load")
        page.wait_for_timeout(150)

        audit = page.evaluate(
            """() => {
                const pageEl = document.querySelector('.page');
                const docH = document.documentElement.scrollHeight;
                const docW = document.documentElement.scrollWidth;
                const clipped = [];
                for (const sel of ['.hero-card', '.mid-card', '.dispatch-col', '.date-check', '.kpi-strip', '.masthead']) {
                    for (const el of document.querySelectorAll(sel)) {
                        if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
                            clipped.push({
                                sel,
                                clientH: el.clientHeight,
                                scrollH: el.scrollHeight,
                                clientW: el.clientWidth,
                                scrollW: el.scrollWidth,
                                text: el.innerText.slice(0, 60)
                            });
                        }
                    }
                }
                return { docW, docH, pageBottom: pageEl.getBoundingClientRect().bottom, clipped };
            }"""
        )
        print("Layout audit:", audit)
        page.screenshot(path=str(OUT_PNG), full_page=False)
        browser.close()

    img = Image.open(OUT_PNG)
    w, h = img.size
    assert (w, h) == (1024, 1024), f"Unexpected dimensions: {w}x{h}"

    # Optimize PNG size losslessly first
    img.save(OUT_PNG, format="PNG", optimize=True)
    size_bytes = os.path.getsize(OUT_PNG)
    if size_bytes > 1_000_000:
        # Fallback to quantized 256-color crisp PNG if ever near 1 MiB
        img.convert("P", palette=Image.Palette.ADAPTIVE, colors=256).save(OUT_PNG, format="PNG", optimize=True)
        size_bytes = os.path.getsize(OUT_PNG)

    thumb = img.resize((300, 300), Image.Resampling.LANCZOS)
    thumb.save(SCRATCH_PREVIEW, format="PNG", optimize=True)
    print(f"Rendered {OUT_PNG}: {w}x{h}, {size_bytes:,} bytes")
    print(f"Rendered 300px preview: {SCRATCH_PREVIEW}")


if __name__ == "__main__":
    main()

