(() => {
  const PROGRESS_KEY = "mahdavia_lib_progress_v1";
  const BOOKMARKS_KEY = "mahdavia_lib_bookmarks_v1";
  const MODE_KEY = "mahdavia_lib_mode_v1";
  const VIEW_KEY = "mahdavia_lib_view_v1";
  const LAYOUT_KEY = "mahdavia_lib_layout_v1";
  const SPREAD_KEY = "mahdavia_lib_spread_v1";
  const ZOOM_KEY = "mahdavia_lib_zoom_v1";
  const INK_KEY = "mahdavia_lib_ink_v1";
  const SOUND_KEY = "mahdavia_lib_sound_v1";
  const OFFLINE_KEY = "mahdavia_lib_offline_v1";
  const PAGE_CACHE = "mahdavia-lib-pages-v1";
  const MODES = ["day", "sepia", "night"];
  const ZOOMS = [100, 140, 180];

  let catalog = { cdnBase: "", books: [] };
  let activeLang = "All";
  let onlySaved = false;
  let thumbView = localStorage.getItem(VIEW_KEY) === "thumbs";
  let thumbsOnlyBookmarked = false;
  let scrollMode = localStorage.getItem(LAYOUT_KEY) === "scroll";
  let spread2p = localStorage.getItem(SPREAD_KEY) === "2p";
  let currentZoom = ZOOMS.includes(Number(localStorage.getItem(ZOOM_KEY)))
    ? Number(localStorage.getItem(ZOOM_KEY))
    : 100;
  let inkBoost = localStorage.getItem(INK_KEY) === "on";
  let wakeLock = null;
  let scrollObserver = null;
  let soundEnabled = localStorage.getItem(SOUND_KEY) !== "off";
  let audioCtx = null;
  let flipTimer = null;
  let suppressNextTap = false;
  let searchTerm = "";
  let currentBook = null;
  let currentPageIdx = 0;
  let currentDir = "rtl";
  let currentMode = localStorage.getItem(MODE_KEY) || "day";
  let pageLoadToken = 0;

  const progress = loadJson(PROGRESS_KEY, {});
  const bookmarks = loadJson(BOOKMARKS_KEY, {});
  const offlineBooks = loadJson(OFFLINE_KEY, {});

  const el = {
    libraryView: document.getElementById("libraryView"),
    librarySubtitle: document.getElementById("librarySubtitle"),
    viewToggleBtn: document.getElementById("viewToggleBtn"),
    bookmarksFilterBtn: document.getElementById("bookmarksFilterBtn"),
    searchInput: document.getElementById("searchInput"),
    langChips: document.getElementById("langChips"),
    continueSection: document.getElementById("continueSection"),
    continueGrid: document.getElementById("continueGrid"),
    allBooksTitle: document.getElementById("allBooksTitle"),
    booksGrid: document.getElementById("booksGrid"),
    emptyState: document.getElementById("emptyState"),
    readerView: document.getElementById("readerView"),
    readerTitle: document.getElementById("readerTitle"),
    readerMeta: document.getElementById("readerMeta"),
    closeReaderBtn: document.getElementById("closeReaderBtn"),
    thumbsGridBtn: document.getElementById("thumbsGridBtn"),
    layoutToggleBtn: document.getElementById("layoutToggleBtn"),
    spreadToggleBtn: document.getElementById("spreadToggleBtn"),
    zoomToggleBtn: document.getElementById("zoomToggleBtn"),
    dirToggleBtn: document.getElementById("dirToggleBtn"),
    modeToggleBtn: document.getElementById("modeToggleBtn"),
    inkToggleBtn: document.getElementById("inkToggleBtn"),
    offlineBookBtn: document.getElementById("offlineBookBtn"),
    soundToggleBtn: document.getElementById("soundToggleBtn"),
    bookmarkPageBtn: document.getElementById("bookmarkPageBtn"),
    thumbsModal: document.getElementById("thumbsModal"),
    thumbsTitle: document.getElementById("thumbsTitle"),
    thumbsBookmarkFilterBtn: document.getElementById("thumbsBookmarkFilterBtn"),
    thumbsGrid: document.getElementById("thumbsGrid"),
    closeThumbsBtn: document.getElementById("closeThumbsBtn"),
    readerStage: document.getElementById("readerStage"),
    zoomContainer: document.getElementById("zoomContainer"),
    scrollContainer: document.getElementById("scrollContainer"),
    bookSpread: document.getElementById("bookSpread"),
    bookSpine: document.getElementById("bookSpine"),
    pageSlot2: document.getElementById("pageSlot2"),
    pageImage: document.getElementById("pageImage"),
    pageImage2: document.getElementById("pageImage2"),
    flipOverlay: document.getElementById("flipOverlay"),
    flipImage: document.getElementById("flipImage"),
    loadingIndicator: document.getElementById("loadingIndicator"),
    tapLeft: document.getElementById("tapLeft"),
    tapCenter: document.getElementById("tapCenter"),
    tapRight: document.getElementById("tapRight"),
    prevPageBtn: document.getElementById("prevPageBtn"),
    nextPageBtn: document.getElementById("nextPageBtn"),
    pageSlider: document.getElementById("pageSlider"),
    jumpPageBtn: document.getElementById("jumpPageBtn"),
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  }

  function pageUrl(book, tier, filename) {
    const base = catalog.cdnBase ? `${catalog.cdnBase}/` : "";
    return `${base}books/${encodeURIComponent(book.id)}/${tier}/${encodeURIComponent(filename)}`;
  }

  async function init() {
    applyReadingMode(currentMode);
    applyInkBoost(inkBoost);
    applyViewMode(thumbView);
    applyZoomLevel(currentZoom);
    updateLayoutButton();
    updateSpreadButton();
    updateSoundButton();
    populateWatermarks();
    registerServiceWorker();

    try {
      const res = await fetch("catalog.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      catalog = await res.json();
    } catch (err) {
      el.librarySubtitle.textContent = "Failed to load catalog.json";
      console.error(err);
      return;
    }

    const totalPages = catalog.books.reduce((sum, b) => sum + b.pageCount, 0);
    el.librarySubtitle.textContent = `${catalog.books.length} books · ${totalPages.toLocaleString()} pages`;

    renderLanguageChips();
    renderLibrary();
    bindEvents();
    handleHashRoute();
  }

  function renderLanguageChips() {
    const langs = ["All", ...new Set(catalog.books.map((b) => b.language))];
    el.langChips.innerHTML = "";
    for (const lang of langs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `chip${lang === activeLang ? " active" : ""}`;
      btn.textContent = lang;
      btn.addEventListener("click", () => {
        activeLang = lang;
        renderLanguageChips();
        renderLibrary();
      });
      el.langChips.appendChild(btn);
    }
  }

  function bookCard(book) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "book-card";
    const lastIdx = progress[book.id]?.pageIdx ?? 0;
    const pct = book.pageCount > 1 ? Math.round(((lastIdx + 1) / book.pageCount) * 100) : 0;
    const hasProgress = progress[book.id] !== undefined;

    const isOffline = Boolean(offlineBooks[book.id]);
    const canOffline = "caches" in window && location.protocol.startsWith("http");

    card.innerHTML = `
      <div class="book-thumb-wrap">
        <img class="book-thumb" loading="lazy" alt="${escapeHtml(book.title)}" src="${pageUrl(book, "thumb", book.cover)}" />
        <span class="book-lang-badge" data-lang="${escapeHtml(book.language)}">${escapeHtml(book.language)}</span>
        <span class="book-dir-badge">${book.dir.toUpperCase()}</span>
      </div>
      <div class="book-info">
        <div class="book-title">${escapeHtml(book.title)}</div>
        <div class="book-meta-row">
          <span class="book-meta">${book.pageCount} pages${hasProgress ? ` · p.${lastIdx + 1}` : ""}</span>
          ${canOffline ? `<span class="offline-chip${isOffline ? " saved" : ""}" role="button" tabindex="0" title="Save for offline reading">${isOffline ? "✓ Offline" : "↓ Save"}</span>` : ""}
        </div>
      </div>
      ${hasProgress ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ""}
    `;
    const offlineChip = card.querySelector(".offline-chip");
    if (offlineChip) {
      offlineChip.addEventListener("click", (e) => {
        e.stopPropagation();
        saveBookOffline(book, offlineChip);
      });
    }
    card.addEventListener("click", () => openBook(book.id, lastIdx));
    return card;
  }

  function renderLibrary() {
    const q = searchTerm.trim().toLowerCase();
    const filtered = catalog.books.filter((b) => {
      if (activeLang !== "All" && b.language !== activeLang) return false;
      if (onlySaved && (!bookmarks[b.id] || bookmarks[b.id].length === 0)) return false;
      if (q && !b.title.toLowerCase().includes(q) && !b.language.toLowerCase().includes(q)) return false;
      return true;
    });

    // Continue reading shelf
    const recent = Object.entries(progress)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .map(([id]) => catalog.books.find((b) => b.id === id))
      .filter(Boolean)
      .slice(0, 6);

    if (recent.length > 0 && !q && activeLang === "All" && !onlySaved) {
      el.continueSection.classList.remove("hidden");
      el.continueGrid.innerHTML = "";
      for (const b of recent) el.continueGrid.appendChild(bookCard(b));
    } else {
      el.continueSection.classList.add("hidden");
    }

    el.allBooksTitle.textContent = onlySaved
      ? `Saved Books (${filtered.length})`
      : activeLang === "All"
      ? `All Books (${filtered.length})`
      : `${activeLang} (${filtered.length})`;

    el.booksGrid.innerHTML = "";
    for (const b of filtered) el.booksGrid.appendChild(bookCard(b));
    el.emptyState.classList.toggle("hidden", filtered.length > 0);
  }

  function openBook(bookId, pageIdx = 0, pushHash = true) {
    const book = catalog.books.find((b) => b.id === bookId);
    if (!book) return;
    currentBook = book;
    currentDir = book.dir;
    currentPageIdx = Math.max(0, Math.min(pageIdx, book.pageCount - 1));

    el.libraryView.classList.add("hidden");
    el.readerView.classList.remove("hidden", "hud-hidden");
    el.readerView.setAttribute("aria-hidden", "false");
    el.readerTitle.textContent = book.title;
    el.pageSlider.min = "1";
    el.pageSlider.max = String(book.pageCount);
    updateDirButton();
    updateOfflineButton();

    if (pushHash) {
      history.pushState({ bookId, pageIdx: currentPageIdx }, "", `#book=${encodeURIComponent(bookId)}&page=${currentPageIdx + 1}`);
    }
    requestWakeLock();
    showPage(currentPageIdx);
  }

  function closeReader(fromPopState = false) {
    if (!currentBook) return;
    releaseWakeLock();
    closeThumbsModal();
    if (scrollObserver) {
      scrollObserver.disconnect();
      scrollObserver = null;
    }
    el.scrollContainer.innerHTML = "";
    currentBook = null;
    el.bookSpread.classList.remove("zoomed");
    el.readerView.classList.add("hidden");
    el.readerView.setAttribute("aria-hidden", "true");
    el.libraryView.classList.remove("hidden");
    renderLibrary();
    if (!fromPopState && location.hash.startsWith("#book=")) {
      history.back();
    }
  }

  function loadSlotImage(imgEl, filename, _token, showSpinner) {
    imgEl.src = pageUrl(currentBook, "preview", filename);
    if (showSpinner) el.loadingIndicator.classList.add("hidden");
  }

  function playPageTurnSound() {
    if (!soundEnabled) return;
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) audioCtx = new AudioContextCtor();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const duration = 0.22;
      const sampleRate = audioCtx.sampleRate;
      const bufferSize = Math.floor(sampleRate * duration);
      const buffer = audioCtx.createBuffer(1, bufferSize, sampleRate);
      const data = buffer.getChannelData(0);

      // Two-phase envelope: soft paper lift + crisp settle
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const t = i / bufferSize;
        const env =
          Math.sin(Math.PI * Math.min(1, t / 0.45)) * 0.45 +
          Math.sin(Math.PI * Math.max(0, (t - 0.35) / 0.65)) * 0.85;
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = (white * 0.55 + lastOut * 1.4) * env * 0.32;
      }

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.setValueAtTime(1.5, now);
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(2900, now + 0.09);
      filter.frequency.exponentialRampToValueAtTime(850, now + duration);

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.45, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);
      source.start(now);
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  function getTurningPageSrc(turnLeft) {
    if (!spread2p) return el.pageImage.currentSrc || el.pageImage.src;
    const hasSecond = !el.pageSlot2.classList.contains("hidden");
    if (!hasSecond) return el.pageImage.currentSrc || el.pageImage.src;
    // Turning left peels the right-hand page around the spine; turning right peels the left-hand page
    const usePrimary = currentDir === "rtl" ? turnLeft : !turnLeft;
    const img = usePrimary ? el.pageImage : el.pageImage2;
    return img.currentSrc || img.src || el.pageImage.currentSrc || el.pageImage.src;
  }

  function triggerFlipAnimation(turnSign, prevSrcLeft, prevSrcRight) {
    if (flipTimer) clearTimeout(flipTimer);
    el.flipOverlay.classList.remove(
      "turn-left",
      "turn-right",
      "fold-left",
      "fold-right",
      "spread-2p",
      "spine-left-turn",
      "spine-right-turn",
      "manual-curl",
      "manual-release"
    );
    const flipLeaf = el.flipOverlay.querySelector(".flip-leaf");
    const flipFold = el.flipOverlay.querySelector(".flip-fold-corner");
    if (flipLeaf) {
      flipLeaf.style.transform = "";
      flipLeaf.style.transformOrigin = "";
      flipLeaf.style.opacity = "";
    }
    if (flipFold) {
      flipFold.style.width = "";
      flipFold.style.height = "";
      flipFold.style.opacity = "";
    }
    if (!turnSign) {
      el.flipOverlay.classList.add("hidden");
      return;
    }

    const turnLeft = currentDir === "rtl" ? turnSign < 0 : turnSign > 0;
    const chosenSrc = turnLeft ? prevSrcRight : prevSrcLeft;
    if (!chosenSrc) {
      el.flipOverlay.classList.add("hidden");
      return;
    }

    el.flipImage.src = chosenSrc;
    el.flipOverlay.classList.remove("hidden");
    if (spread2p) {
      el.flipOverlay.classList.add("spread-2p", turnLeft ? "spine-left-turn" : "spine-right-turn");
    }
    void el.flipOverlay.offsetWidth;

    el.flipOverlay.classList.add(turnLeft ? "turn-left" : "turn-right");
    el.flipOverlay.classList.add(turnLeft ? "fold-right" : "fold-left");
    playPageTurnSound();

    flipTimer = setTimeout(() => {
      el.flipOverlay.classList.add("hidden");
      el.flipOverlay.classList.remove(
        "turn-left",
        "turn-right",
        "fold-left",
        "fold-right",
        "spread-2p",
        "spine-left-turn",
        "spine-right-turn"
      );
    }, 630);
  }

  function applyReaderLayout() {
    el.zoomContainer.classList.toggle("hidden", scrollMode);
    el.scrollContainer.classList.toggle("hidden", !scrollMode);
    el.tapLeft.classList.toggle("hidden", scrollMode);
    el.tapCenter.classList.toggle("hidden", scrollMode);
    el.tapRight.classList.toggle("hidden", scrollMode);
    el.spreadToggleBtn.classList.toggle("hidden", scrollMode);
    el.zoomToggleBtn.classList.toggle("hidden", scrollMode);
    el.readerStage.style.cursor = scrollMode ? "default" : "";
  }

  function renderScrollPages() {
    if (!currentBook) return;
    if (scrollObserver) scrollObserver.disconnect();
    el.scrollContainer.innerHTML = "";
    const frag = document.createDocumentFragment();
    currentBook.pages.forEach((filename, idx) => {
      const item = document.createElement("div");
      item.className = "scroll-page-item";
      item.dataset.pageIdx = String(idx);
      item.innerHTML = `
        <div class="page-frame">
          <img class="page-image" loading="lazy" alt="Page ${idx + 1}" src="${pageUrl(currentBook, "preview", filename)}" />
          <div class="page-margin-header" aria-hidden="true">www.IshqNama.com</div>
          <div class="page-margin-footer" aria-hidden="true">www.IshqNama.com</div>
          <div class="page-watermark" aria-hidden="true"></div>
        </div>
      `;
      const wm = item.querySelector(".page-watermark");
      for (let i = 0; i < 15; i++) {
        const span = document.createElement("span");
        span.textContent = "دار المعارف المهدويه";
        wm.appendChild(span);
      }
      frag.appendChild(item);
    });
    el.scrollContainer.appendChild(frag);

    scrollObserver = new IntersectionObserver(
      (entries) => {
        if (!currentBook || !scrollMode) return;
        let best = null;
        for (const entry of entries) {
          if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
            best = entry;
          }
        }
        if (best) {
          const idx = Number(best.target.dataset.pageIdx);
          if (!Number.isNaN(idx) && idx !== currentPageIdx) {
            currentPageIdx = idx;
            el.pageSlider.value = String(idx + 1);
            el.readerMeta.textContent = `Page ${idx + 1} of ${currentBook.pageCount}`;
            updateBookmarkButton();
            progress[currentBook.id] = { pageIdx: idx, updatedAt: Date.now() };
            saveJson(PROGRESS_KEY, progress);
          }
        }
      },
      { root: el.scrollContainer, threshold: [0.35, 0.65] }
    );

    el.scrollContainer.querySelectorAll(".scroll-page-item").forEach((node) => {
      scrollObserver.observe(node);
    });
  }

  function scrollToPage(idx) {
    const target = el.scrollContainer.querySelector(`.scroll-page-item[data-page-idx="${idx}"]`);
    if (target) target.scrollIntoView({ behavior: "auto", block: "start" });
  }

  function showPage(idx, turnSign = 0) {
    if (!currentBook) return;
    const prevSrcLeft = turnSign ? getTurningPageSrc(false) : "";
    const prevSrcRight = turnSign ? getTurningPageSrc(true) : "";
    currentPageIdx = Math.max(0, Math.min(idx, currentBook.pageCount - 1));
    if (!scrollMode && spread2p && currentPageIdx > 0 && currentPageIdx % 2 === 0) {
      currentPageIdx -= 1; // align facing spreads to (2-3), (4-5), etc. after cover (1)
    }
    applyReaderLayout();

    if (scrollMode) {
      if (el.scrollContainer.children.length !== currentBook.pageCount) {
        renderScrollPages();
      }
      el.pageSlider.value = String(currentPageIdx + 1);
      el.readerMeta.textContent = `Page ${currentPageIdx + 1} of ${currentBook.pageCount}`;
      updateBookmarkButton();
      progress[currentBook.id] = { pageIdx: currentPageIdx, updatedAt: Date.now() };
      saveJson(PROGRESS_KEY, progress);
      scrollToPage(currentPageIdx);
      return;
    }

    const filename = currentBook.pages[currentPageIdx];
    const hasSecond = spread2p && currentPageIdx > 0 && currentPageIdx + 1 < currentBook.pageCount;
    const token = ++pageLoadToken;

    applyZoomLevel(currentZoom);
    el.bookSpread.classList.toggle("spread-2p", spread2p);
    el.bookSpread.classList.toggle("dir-rtl", currentDir === "rtl");
    el.bookSpread.classList.toggle("dir-ltr", currentDir !== "rtl");
    el.bookSpine.classList.toggle("hidden", !hasSecond);
    el.pageSlot2.classList.toggle("hidden", !hasSecond);

    el.zoomContainer.scrollTo(0, 0);
    el.pageSlider.value = String(currentPageIdx + 1);
    el.readerMeta.textContent = hasSecond
      ? `Pages ${currentPageIdx + 1}–${currentPageIdx + 2} of ${currentBook.pageCount}`
      : `Page ${currentPageIdx + 1} of ${currentBook.pageCount}`;
    updateBookmarkButton();

    progress[currentBook.id] = { pageIdx: currentPageIdx, updatedAt: Date.now() };
    saveJson(PROGRESS_KEY, progress);

    triggerFlipAnimation(turnSign, prevSrcLeft, prevSrcRight);
    loadSlotImage(el.pageImage, filename, token, true);
    if (hasSecond) {
      loadSlotImage(el.pageImage2, currentBook.pages[currentPageIdx + 1], token, false);
    }

    // Preload adjacent preview pages
    const step = spread2p ? 2 : 1;
    for (const offset of [-step, step, step + 1]) {
      const adj = currentPageIdx + offset;
      if (adj >= 0 && adj < currentBook.pageCount) {
        new Image().src = pageUrl(currentBook, "preview", currentBook.pages[adj]);
      }
    }
  }

  function stepPage(directionSign) {
    if (!currentBook) return;
    let targetIdx = currentPageIdx;
    if (!scrollMode && spread2p) {
      if (directionSign > 0) {
        targetIdx = currentPageIdx === 0 ? 1 : currentPageIdx + 2;
      } else {
        targetIdx = currentPageIdx <= 1 ? 0 : currentPageIdx - 2;
      }
    } else {
      targetIdx = currentPageIdx + directionSign;
    }
    const clamped = Math.max(0, Math.min(targetIdx, currentBook.pageCount - 1));
    if (clamped !== currentPageIdx) {
      showPage(clamped, directionSign);
    }
  }

  function updateDirButton() {
    el.dirToggleBtn.textContent = currentDir.toUpperCase();
    if (currentBook) {
      el.bookSpread.classList.toggle("dir-rtl", currentDir === "rtl");
      el.bookSpread.classList.toggle("dir-ltr", currentDir !== "rtl");
    }
  }

  function updateSpreadButton() {
    el.spreadToggleBtn.textContent = spread2p ? "2P" : "1P";
  }

  function updateLayoutButton() {
    el.layoutToggleBtn.textContent = scrollMode ? "Scroll" : "Page";
  }

  function applyInkBoost(enabled) {
    inkBoost = Boolean(enabled);
    localStorage.setItem(INK_KEY, inkBoost ? "on" : "off");
    el.readerStage.classList.toggle("ink-boost", inkBoost);
    el.inkToggleBtn.setAttribute("aria-pressed", String(inkBoost));
  }

  function applyZoomLevel(level) {
    currentZoom = ZOOMS.includes(level) ? level : 100;
    localStorage.setItem(ZOOM_KEY, String(currentZoom));
    el.bookSpread.classList.remove("zoomed", "zoom-140", "zoom-180");
    if (currentZoom === 140) el.bookSpread.classList.add("zoom-140");
    else if (currentZoom === 180) el.bookSpread.classList.add("zoom-180");
    el.zoomContainer.classList.toggle("is-zoomed", currentZoom > 100);
    el.readerStage.style.cursor = scrollMode || currentZoom > 100 ? "default" : "";
    el.zoomToggleBtn.textContent = `${currentZoom}%`;
  }

  async function requestWakeLock() {
    if (!("wakeLock" in navigator) || wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch {
      // Ignore if device battery saver or browser blocks wake lock
    }
  }

  function releaseWakeLock() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  function updateOfflineButton() {
    const canOffline = "caches" in window && location.protocol.startsWith("http");
    el.offlineBookBtn.classList.toggle("hidden", !canOffline);
    if (!currentBook || !canOffline) return;
    const saved = Boolean(offlineBooks[currentBook.id]);
    el.offlineBookBtn.textContent = saved ? "✓" : "↓";
    el.offlineBookBtn.setAttribute("aria-pressed", String(saved));
  }

  async function saveBookOffline(book, labelEl) {
    if (!("caches" in window) || !location.protocol.startsWith("http")) return;
    if (labelEl.dataset.busy === "1") return;
    labelEl.dataset.busy = "1";
    try {
      const cache = await caches.open(PAGE_CACHE);
      const urls = [];
      for (const file of book.pages) {
        urls.push(pageUrl(book, "thumb", file));
        urls.push(pageUrl(book, "preview", file));
      }
      let done = 0;
      const batchSize = 6;
      for (let i = 0; i < urls.length; i += batchSize) {
        const chunk = urls.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async (u) => {
            const hit = await cache.match(u);
            if (!hit) {
              const res = await fetch(u);
              if (res.ok) await cache.put(u, res);
            }
            done++;
          })
        );
        const pct = Math.round((done / urls.length) * 100);
        labelEl.textContent = `${pct}%`;
      }
      offlineBooks[book.id] = true;
      saveJson(OFFLINE_KEY, offlineBooks);
      if (labelEl === el.offlineBookBtn) {
        updateOfflineButton();
      } else {
        labelEl.textContent = "✓ Offline";
        labelEl.classList.add("saved");
      }
    } catch {
      labelEl.textContent = "Retry";
    } finally {
      delete labelEl.dataset.busy;
    }
  }

  function updateSoundButton() {
    el.soundToggleBtn.textContent = soundEnabled ? "🔊" : "🔇";
  }

  function populateWatermarks() {
    document.querySelectorAll(".page-watermark").forEach((box) => {
      box.innerHTML = "";
      for (let i = 0; i < 15; i++) {
        const span = document.createElement("span");
        span.textContent = "دار المعارف المهدويه";
        box.appendChild(span);
      }
    });
  }

  function applyViewMode(isThumb) {
    thumbView = Boolean(isThumb);
    localStorage.setItem(VIEW_KEY, thumbView ? "thumbs" : "cards");
    el.booksGrid.classList.toggle("thumb-mode", thumbView);
    el.viewToggleBtn.setAttribute("aria-pressed", String(thumbView));
  }

  function renderThumbsGrid() {
    if (!currentBook) return;
    const savedPages = new Set(bookmarks[currentBook.id] || []);
    el.thumbsTitle.textContent = thumbsOnlyBookmarked
      ? `Saved Pages (${savedPages.size})`
      : `${currentBook.title} (${currentBook.pageCount} pages)`;
    el.thumbsGrid.innerHTML = "";
    const frag = document.createDocumentFragment();
    let rendered = 0;
    currentBook.pages.forEach((filename, idx) => {
      if (thumbsOnlyBookmarked && !savedPages.has(idx)) return;
      rendered++;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `thumb-item${idx === currentPageIdx ? " active" : ""}`;
      btn.innerHTML = `
        <img loading="lazy" alt="Page ${idx + 1}" src="${pageUrl(currentBook, "thumb", filename)}" />
        <span class="thumb-label">${idx + 1}${savedPages.has(idx) ? " ★" : ""}</span>
      `;
      btn.addEventListener("click", () => {
        closeThumbsModal();
        showPage(idx);
      });
      frag.appendChild(btn);
    });
    if (rendered === 0) {
      const msg = document.createElement("p");
      msg.className = "empty-state";
      msg.style.gridColumn = "1 / -1";
      msg.textContent = "No bookmarked pages in this book yet.";
      frag.appendChild(msg);
    }
    el.thumbsGrid.appendChild(frag);
  }

  function openThumbsModal() {
    if (!currentBook) return;
    thumbsOnlyBookmarked = false;
    el.thumbsBookmarkFilterBtn.setAttribute("aria-pressed", "false");
    renderThumbsGrid();
    el.thumbsModal.classList.remove("hidden");
    el.thumbsModal.setAttribute("aria-hidden", "false");
    const activeItem = el.thumbsGrid.querySelector(".thumb-item.active");
    if (activeItem) activeItem.scrollIntoView({ block: "center" });
  }

  function closeThumbsModal() {
    el.thumbsModal.classList.add("hidden");
    el.thumbsModal.setAttribute("aria-hidden", "true");
  }

  function applyReadingMode(mode) {
    currentMode = MODES.includes(mode) ? mode : "day";
    localStorage.setItem(MODE_KEY, currentMode);
    el.readerStage.classList.remove("mode-day", "mode-sepia", "mode-night");
    el.readerStage.classList.add(`mode-${currentMode}`);
    el.modeToggleBtn.textContent = currentMode[0].toUpperCase() + currentMode.slice(1);
  }

  function updateBookmarkButton() {
    if (!currentBook) return;
    const list = bookmarks[currentBook.id] || [];
    const saved = list.includes(currentPageIdx);
    el.bookmarkPageBtn.textContent = saved ? "★" : "☆";
  }

  function toggleBookmark() {
    if (!currentBook) return;
    const list = bookmarks[currentBook.id] || [];
    const pos = list.indexOf(currentPageIdx);
    if (pos >= 0) {
      list.splice(pos, 1);
    } else {
      list.push(currentPageIdx);
      list.sort((a, b) => a - b);
    }
    if (list.length === 0) delete bookmarks[currentBook.id];
    else bookmarks[currentBook.id] = list;
    saveJson(BOOKMARKS_KEY, bookmarks);
    updateBookmarkButton();
  }

  function bindEvents() {
    el.searchInput.addEventListener("input", (e) => {
      searchTerm = e.target.value;
      renderLibrary();
    });

    el.viewToggleBtn.addEventListener("click", () => {
      applyViewMode(!thumbView);
    });

    el.bookmarksFilterBtn.addEventListener("click", () => {
      onlySaved = !onlySaved;
      el.bookmarksFilterBtn.setAttribute("aria-pressed", String(onlySaved));
      renderLibrary();
    });

    el.closeReaderBtn.addEventListener("click", () => closeReader(false));
    el.thumbsGridBtn.addEventListener("click", openThumbsModal);
    el.thumbsBookmarkFilterBtn.addEventListener("click", () => {
      thumbsOnlyBookmarked = !thumbsOnlyBookmarked;
      el.thumbsBookmarkFilterBtn.setAttribute("aria-pressed", String(thumbsOnlyBookmarked));
      renderThumbsGrid();
    });
    el.closeThumbsBtn.addEventListener("click", closeThumbsModal);

    el.layoutToggleBtn.addEventListener("click", () => {
      scrollMode = !scrollMode;
      localStorage.setItem(LAYOUT_KEY, scrollMode ? "scroll" : "page");
      updateLayoutButton();
      if (currentBook) showPage(currentPageIdx);
    });

    el.zoomContainer.addEventListener("click", (e) => {
      if (currentZoom > 100 && !scrollMode && !e.target.closest(".reader-bar")) {
        el.readerView.classList.toggle("hud-hidden");
      }
    });

    el.scrollContainer.addEventListener("click", () => {
      el.readerView.classList.toggle("hud-hidden");
    });

    el.spreadToggleBtn.addEventListener("click", () => {
      spread2p = !spread2p;
      localStorage.setItem(SPREAD_KEY, spread2p ? "2p" : "1p");
      updateSpreadButton();
      if (currentBook) showPage(currentPageIdx);
    });

    el.zoomToggleBtn.addEventListener("click", () => {
      const nextZoom = ZOOMS[(ZOOMS.indexOf(currentZoom) + 1) % ZOOMS.length];
      applyZoomLevel(nextZoom);
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && currentBook) requestWakeLock();
    });

    el.dirToggleBtn.addEventListener("click", () => {
      currentDir = currentDir === "rtl" ? "ltr" : "rtl";
      updateDirButton();
    });

    el.modeToggleBtn.addEventListener("click", () => {
      const next = MODES[(MODES.indexOf(currentMode) + 1) % MODES.length];
      applyReadingMode(next);
    });

    el.inkToggleBtn.addEventListener("click", () => {
      applyInkBoost(!inkBoost);
    });

    el.offlineBookBtn.addEventListener("click", () => {
      if (currentBook) saveBookOffline(currentBook, el.offlineBookBtn);
    });

    el.soundToggleBtn.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      localStorage.setItem(SOUND_KEY, soundEnabled ? "on" : "off");
      updateSoundButton();
      if (soundEnabled) playPageTurnSound();
    });

    el.bookmarkPageBtn.addEventListener("click", toggleBookmark);

    el.prevPageBtn.addEventListener("click", () => stepPage(-1));
    el.nextPageBtn.addEventListener("click", () => stepPage(1));

    el.pageSlider.addEventListener("input", (e) => {
      showPage(Number(e.target.value) - 1);
    });

    el.jumpPageBtn.addEventListener("click", () => {
      if (!currentBook) return;
      const ans = prompt(`Jump to page (1 - ${currentBook.pageCount}):`, String(currentPageIdx + 1));
      if (!ans) return;
      const num = parseInt(ans, 10);
      if (!Number.isNaN(num)) showPage(num - 1);
    });

    // Tap zones (respect RTL vs LTR)
    el.tapLeft.addEventListener("click", () => {
      if (suppressNextTap) { suppressNextTap = false; return; }
      stepPage(currentDir === "rtl" ? 1 : -1);
    });
    el.tapRight.addEventListener("click", () => {
      if (suppressNextTap) { suppressNextTap = false; return; }
      stepPage(currentDir === "rtl" ? -1 : 1);
    });

    let lastCenterTap = 0;
    el.tapCenter.addEventListener("click", () => {
      if (suppressNextTap) { suppressNextTap = false; return; }
      const now = Date.now();
      if (now - lastCenterTap < 280) {
        applyZoomLevel(currentZoom === 100 ? 140 : 100);
        lastCenterTap = 0;
      } else {
        lastCenterTap = now;
        setTimeout(() => {
          if (lastCenterTap !== 0 && Date.now() - lastCenterTap >= 260) {
            el.readerView.classList.toggle("hud-hidden");
            lastCenterTap = 0;
          }
        }, 270);
      }
    });

    // Interactive manual drag-to-curl (mouse + touch)
    const flipLeaf = el.flipOverlay.querySelector(".flip-leaf");
    const flipSheen = el.flipOverlay.querySelector(".flip-sheen");
    const flipFold = el.flipOverlay.querySelector(".flip-fold-corner");
    const flipShadow = el.flipOverlay.querySelector(".flip-cast-shadow");
    let dragState = null;

    function resetManualFlip() {
      el.flipOverlay.classList.add("hidden");
      el.flipOverlay.classList.remove(
        "manual-curl",
        "manual-release",
        "fold-left",
        "fold-right",
        "spread-2p",
        "spine-left-turn",
        "spine-right-turn"
      );
      flipLeaf.style.transform = "";
      flipLeaf.style.transformOrigin = "";
      flipLeaf.style.filter = "";
      flipLeaf.style.opacity = "";
      flipSheen.style.opacity = "";
      flipSheen.style.background = "";
      flipFold.style.width = "";
      flipFold.style.height = "";
      flipFold.style.opacity = "";
      flipShadow.style.opacity = "";
    }

    el.readerStage.addEventListener("pointerdown", (e) => {
      if (!currentBook || scrollMode || currentZoom > 100) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (e.target.closest(".reader-bar") || e.target.closest(".thumbs-modal")) return;
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        startTime: Date.now(),
        active: false,
        turnSign: 0,
        targetIdx: currentPageIdx,
        prevSrcLeft: getTurningPageSrc(false),
        prevSrcRight: getTurningPageSrc(true),
      };
    });

    el.readerStage.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      dragState.lastX = e.clientX;

      if (!dragState.active) {
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
        const turnSign = currentDir === "rtl" ? (dx > 0 ? 1 : -1) : (dx < 0 ? 1 : -1);
        let rawNext = currentPageIdx + turnSign;
        if (spread2p) {
          rawNext = turnSign > 0
            ? (currentPageIdx === 0 ? 1 : currentPageIdx + 2)
            : (currentPageIdx <= 1 ? 0 : currentPageIdx - 2);
        }
        const nextIdx = Math.max(0, Math.min(rawNext, currentBook.pageCount - 1));
        if (nextIdx === currentPageIdx) {
          dragState = null;
          return;
        }
        dragState.active = true;
        dragState.turnSign = turnSign;
        dragState.targetIdx = nextIdx;
        suppressNextTap = true;

        if (flipTimer) clearTimeout(flipTimer);
        const turnLeftInit = dx < 0;
        el.flipOverlay.classList.remove(
          "turn-left",
          "turn-right",
          "manual-release",
          "spread-2p",
          "spine-left-turn",
          "spine-right-turn",
          "hidden"
        );
        el.flipOverlay.classList.add("manual-curl");
        if (spread2p) {
          el.flipOverlay.classList.add("spread-2p", turnLeftInit ? "spine-left-turn" : "spine-right-turn");
        }
        el.flipImage.src = turnLeftInit ? dragState.prevSrcRight : dragState.prevSrcLeft;

        // Reveal target page underneath while curling current page on top
        el.pageImage.src = pageUrl(currentBook, "preview", currentBook.pages[nextIdx]);
        if (spread2p && nextIdx + 1 < currentBook.pageCount) {
          el.pageImage2.src = pageUrl(currentBook, "preview", currentBook.pages[nextIdx + 1]);
        }
      }

      const stageW = Math.max(240, el.readerStage.clientWidth);
      const progressRatio = Math.max(0, Math.min(1, Math.abs(dx) / (stageW * 0.65)));
      const turnLeft = dx < 0;
      el.flipOverlay.classList.toggle("fold-right", turnLeft);
      el.flipOverlay.classList.toggle("fold-left", !turnLeft);

      // Fold the outer corner first (0..30%), then sweep the full page (30..100%)
      const foldSize = Math.min(180, Math.round(progressRatio * 460));
      flipFold.style.width = `${foldSize}px`;
      flipFold.style.height = `${foldSize}px`;
      flipFold.style.opacity = progressRatio < 0.7 ? "1" : String(Math.max(0, (1 - progressRatio) / 0.3).toFixed(2));

      const curlRatio = Math.max(0, (progressRatio - 0.12) / 0.88);
      const angle = (turnLeft ? -1 : 1) * curlRatio * 172;
      const skew = (turnLeft ? -1 : 1) * Math.sin(curlRatio * Math.PI) * 3.5;

      flipLeaf.style.transformOrigin = turnLeft ? "left center" : "right center";
      flipLeaf.style.transform = `rotateY(${angle.toFixed(1)}deg) skewY(${skew.toFixed(2)}deg) scale(${(1 + 0.025 * Math.sin(progressRatio * Math.PI)).toFixed(3)})`;
      flipLeaf.style.opacity = progressRatio > 0.9 ? String((1 - (progressRatio - 0.9) / 0.1).toFixed(2)) : "1";

      flipSheen.style.opacity = String(Math.sin(progressRatio * Math.PI) * 0.92);
      flipSheen.style.background = `linear-gradient(${turnLeft ? "90deg" : "270deg"}, transparent 0%, rgba(255,255,255,0.5) 50%, rgba(0,0,0,0.26) 100%)`;
      flipShadow.style.opacity = String(Math.sin(progressRatio * Math.PI) * 0.7);
    });

    function endManualDrag(e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const state = dragState;
      dragState = null;
      if (!state.active) return;

      const dx = state.lastX - state.startX;
      const stageW = Math.max(240, el.readerStage.clientWidth);
      const ratio = Math.abs(dx) / (stageW * 0.65);
      const velocity = Math.abs(dx) / Math.max(1, Date.now() - state.startTime);
      const commit = ratio > 0.22 || velocity > 0.45;
      const turnLeft = dx < 0;

      el.flipOverlay.classList.remove("manual-curl");
      el.flipOverlay.classList.add("manual-release");

      if (commit) {
        flipLeaf.style.transformOrigin = turnLeft ? "left center" : "right center";
        flipLeaf.style.transform = `rotateY(${turnLeft ? -175 : 175}deg) scale(0.96)`;
        flipLeaf.style.filter = "brightness(0.55)";
        flipLeaf.style.opacity = "0";
        flipSheen.style.opacity = "0";
        flipShadow.style.opacity = "0";
        playPageTurnSound();
        showPage(state.targetIdx, 0);
      } else {
        flipLeaf.style.transform = "rotateY(0deg) scale(1)";
        flipLeaf.style.filter = "brightness(1)";
        flipLeaf.style.opacity = "1";
        flipSheen.style.opacity = "0";
        flipShadow.style.opacity = "0";
        showPage(currentPageIdx, 0);
      }

      flipTimer = setTimeout(resetManualFlip, 290);
      setTimeout(() => { suppressNextTap = false; }, 60);
    }

    el.readerStage.addEventListener("pointerup", endManualDrag);
    el.readerStage.addEventListener("pointercancel", endManualDrag);

    // Keyboard navigation
    window.addEventListener("keydown", (e) => {
      if (!currentBook) return;
      if (e.key === "Escape") closeReader(false);
      else if (e.key === "ArrowLeft") stepPage(currentDir === "rtl" ? 1 : -1);
      else if (e.key === "ArrowRight") stepPage(currentDir === "rtl" ? -1 : 1);
    });

    window.addEventListener("popstate", () => {
      if (!location.hash.startsWith("#book=")) {
        closeReader(true);
      } else {
        handleHashRoute();
      }
    });
  }

  function handleHashRoute() {
    if (!location.hash.startsWith("#book=")) return;
    const params = new URLSearchParams(location.hash.slice(1));
    const bookId = params.get("book");
    const page = parseInt(params.get("page") || "1", 10);
    if (bookId) openBook(bookId, Math.max(0, page - 1), false);
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  function escapeHtml(str) {
    return str
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  init();
})();
