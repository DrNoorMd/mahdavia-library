# Mahdavia Digital Library (Mobile PWA Pilot)

A mobile-first Progressive Web App (PWA) for reading Mahdavia books on phones and tablets, built from `_library_app` WebP variants (`thumb`, `preview`, `reader`).

## Pilot Books (5 Books · 613 Pages)
- `01_Insaf_Nama_Urdu` (Urdu · RTL · 220 pages)
- `01_Insaf_Nama_text_English` (English · LTR · 268 pages)
- `01_Insaf_Nama_text_RomanUrdu` (RomanUrdu · LTR · 10 pages)
- `01_Al_Qoul_ul_Mahmood_ArabicUrdu` (ArabicUrdu · RTL · 61 pages)
- `01_Besat_E_Mahdi_Hindi` (Hindi · LTR · 54 pages)

## Features
- **Mobile-first PWA:** Installable on Android & iOS home screens, offline caching of app shell and viewed pages.
- **Auto RTL / LTR:** Urdu & Arabic-Urdu books open right-to-left; English, Roman Urdu & Hindi open left-to-right (with manual toggle).
- **Progressive Loading:** Loads `preview/` (800 px) first, upgrades to `reader/` (1600 px), and preloads adjacent pages.
- **Reading Modes:** Day, Sepia, and Night modes, plus pinch/double-tap zoom, page scrubber, and bookmarks.

## Updating the Catalog
```powershell
python scripts/build_catalog.py --out catalog.json --copy-to books --books <folder_names...>
```

For full-scale deployment (all 115 books / ~4.9 GB), host `books/` on Cloudflare R2 or a CDN and pass `--cdn-base https://cdn.yourdomain.com`.
