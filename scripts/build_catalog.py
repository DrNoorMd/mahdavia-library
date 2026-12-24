#!/usr/bin/env python3
"""Build catalog.json (and optionally stage WebP variants) from _library_app."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_SOURCE = Path(r"H:\My Drive\Mahdavia-Text-Repository\PDFS+PNGS\_library_app")
ALT_SOURCE = Path(r"H:\My Drive\Mahdavia-Text-Repository\PDFS+PNGS\_library_app_0.0MB")
SIZE_SUFFIX_RE = re.compile(r"_\d+(?:\.\d+)?(?:MB|GB|KB|B)$", re.IGNORECASE)

RTL_LANGUAGES = {"Urdu", "Farsi", "Arabic", "ArabicUrdu", "FarsiUrdu"}
KNOWN_LANGUAGES = [
    "ArabicUrdu",
    "FarsiUrdu",
    "RomanUrdu",
    "Urdu",
    "Farsi",
    "Arabic",
    "English",
    "Hindi",
    "Tamil",
    "Gujarati",
]


def canonical_book_id(folder_name: str) -> str:
    """Strip any trailing _12.3MB size tag from folder name."""
    return SIZE_SUFFIX_RE.sub("", folder_name)


def find_tier_dir(book_folder: Path, tier: str) -> Path | None:
    """Find tier directory matching '<tier>' or '<tier>_<size>'."""
    exact = book_folder / tier
    if exact.is_dir():
        return exact
    for child in book_folder.iterdir():
        if child.is_dir() and child.name.startswith(f"{tier}_"):
            return child
    return None


def parse_book_meta(folder_name: str) -> tuple[str, str, str]:
    """Return (clean_title, language, reading_dir) from a _library_app folder name."""
    language = "Other"
    stem = canonical_book_id(folder_name)
    for lang in KNOWN_LANGUAGES:
        if stem.endswith(f"_{lang}"):
            language = lang
            stem = stem[: -len(f"_{lang}")]
            break

    # Strip leading numeric prefix like 01_ or 135_
    stem = re.sub(r"^\d+_", "", stem)
    # Strip trailing pipeline markers like _text, _translation, _Masterkatib, _Complete
    for suffix in ("_text", "_translation", "_Masterkatib", "_MasterKatib", "_Complete"):
        if stem.endswith(suffix):
            stem = stem[: -len(suffix)]
    stem = re.sub(r"_(Masterkatib|MasterKatib|Complete)$", "", stem)

    title = stem.replace("_", " ").replace("-", " ").strip()
    title = re.sub(r"\s+", " ", title)
    direction = "rtl" if language in RTL_LANGUAGES else "ltr"
    return title, language, direction


def copy_tier(src_dir: Path, dst_dir: Path) -> list[str]:
    """Copy *.webp files from src_dir to dst_dir and return sorted filenames."""
    if not src_dir.is_dir():
        return []
    files = sorted(p for p in src_dir.iterdir() if p.is_file() and p.suffix.lower() == ".webp")
    if not files:
        return []
    dst_dir.mkdir(parents=True, exist_ok=True)
    for src in files:
        dst = dst_dir / src.name
        if not dst.exists() or dst.stat().st_size != src.stat().st_size:
            for attempt in range(3):
                try:
                    shutil.copy2(src, dst)
                    break
                except OSError as exc:
                    if attempt == 2:
                        print(f"[warn] failed {src}: {exc}")
                    else:
                        time.sleep(3 * (attempt + 1))
    return [p.name for p in files]


def main() -> None:
    parser = argparse.ArgumentParser(description="Build catalog.json from _library_app")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--out", type=Path, default=Path("catalog.json"))
    parser.add_argument("--copy-to", type=Path, default=None, help="Optional dir to stage thumb/preview/reader")
    parser.add_argument("--books", nargs="*", default=None, help="Specific folder names to include")
    parser.add_argument("--books-file", type=Path, default=None, help="Text file with one folder name per line")
    parser.add_argument("--cdn-base", default="", help="Optional CDN base URL (empty for same-origin)")
    args = parser.parse_args()

    source = args.source
    if not source.is_dir() and source == DEFAULT_SOURCE and ALT_SOURCE.is_dir():
        source = ALT_SOURCE
    if not source.is_dir():
        raise SystemExit(f"Source directory not found: {source}")

    if args.books_file:
        names = [line.strip() for line in args.books_file.read_text(encoding="utf-8-sig").splitlines() if line.strip()]
        folders = [source / name for name in names]
    elif args.books:
        folders = [source / name for name in args.books]
    else:
        folders = sorted(
            p for p in source.iterdir() if p.is_dir() and not p.name.startswith("_")
        )

    entries = []
    for folder in folders:
        if not folder.is_dir():
            print(f"[skip] missing folder: {folder.name}")
            continue
        page_dir = find_tier_dir(folder, "preview") or find_tier_dir(folder, "reader")
        if page_dir is None:
            print(f"[skip] no preview/ or reader/: {folder.name}")
            continue

        pages = sorted(
            p.name for p in page_dir.iterdir() if p.is_file() and p.suffix.lower() == ".webp"
        )
        if not pages:
            print(f"[skip] 0 pages: {folder.name}")
            continue

        book_id = canonical_book_id(folder.name)
        if args.copy_to is not None:
            for tier in ("thumb", "preview"):
                src_tier = find_tier_dir(folder, tier)
                if src_tier is not None:
                    copy_tier(src_tier, args.copy_to / book_id / tier)

        title, language, direction = parse_book_meta(book_id)
        entries.append(
            {
                "id": book_id,
                "title": title,
                "language": language,
                "dir": direction,
                "pageCount": len(pages),
                "cover": pages[0],
                "pages": pages,
            }
        )
        print(f"[ok] {book_id}: {len(pages)} pages ({language}, {direction})")

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "cdnBase": args.cdn_base.rstrip("/"),
        "bookCount": len(entries),
        "books": entries,
    }
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nWrote {args.out} with {len(entries)} books.")


if __name__ == "__main__":
    main()
