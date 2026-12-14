#!/usr/bin/env python3
"""Bundle index.html, styles.css, app.js, and catalog.json into a single library.html."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    js = (ROOT / "app.js").read_text(encoding="utf-8")
    catalog_raw = (ROOT / "catalog.json").read_text(encoding="utf-8")
    # Validate JSON and minify slightly
    catalog_min = json.dumps(json.loads(catalog_raw), ensure_ascii=False, separators=(",", ":"))

    html = (ROOT / "index.html").read_text(encoding="utf-8")

    # Inline CSS
    html = html.replace('<link rel="stylesheet" href="styles.css" />', f"<style>\n{css}\n</style>")
    # Remove manifest/sw-only links that fail on file://
    html = html.replace('<link rel="manifest" href="manifest.webmanifest" />\n  ', "")

    # Patch app.js to read embedded catalog first (works on file:// without CORS)
    # and fall back to GitHub Pages if local books/ folder is not beside library.html
    patched_js = js.replace(
        'const res = await fetch("catalog.json", { cache: "no-cache" });\n      if (!res.ok) throw new Error(`HTTP ${res.status}`);\n      catalog = await res.json();',
        'const embedded = document.getElementById("embeddedCatalog");\n      if (embedded) {\n        catalog = JSON.parse(embedded.textContent);\n      } else {\n        const res = await fetch("catalog.json", { cache: "no-cache" });\n        if (!res.ok) throw new Error(`HTTP ${res.status}`);\n        catalog = await res.json();\n      }',
    )

    fallback_helper = """
  const FALLBACK_CDN = "https://drnoomd.github.io/mahdavia-library";
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img && img.tagName === "IMG" && !img.dataset.fallbackTried) {
      const src = img.getAttribute("src") || "";
      if (src.startsWith("books/")) {
        img.dataset.fallbackTried = "1";
        img.src = `${FALLBACK_CDN}/${src}`;
      }
    }
  }, true);
"""
    patched_js = patched_js.replace("  init();\n})();", fallback_helper + "\n  init();\n})();")

    # Disable service worker registration on file://
    patched_js = patched_js.replace(
        'if ("serviceWorker" in navigator) {',
        'if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {',
    )

    # Replace external script tag with embedded catalog + inline script
    bundle_tags = (
        f'<script id="embeddedCatalog" type="application/json">{catalog_min}</script>\n'
        f"  <script>\n{patched_js}\n  </script>"
    )
    html = html.replace('<script src="app.js"></script>', bundle_tags)

    out_path = ROOT / "library.html"
    out_path.write_text(html, encoding="utf-8")
    print(f"Wrote {out_path} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
