import { debounce, esc, installGlobalErrorBoundary, lsGet, lsSet, safeHttpUrl } from "./utils.js";
import { initPwa } from "./pwa.js";
import { wireBackupControls } from "./backup.js";

let sermons = [];
let isLoaded = false;

function buildCardHtml(s) {
  const metaParts = [];
  if (s.sermonNumber) metaParts.push("No. " + esc(s.sermonNumber));
  if (s.weekKey) metaParts.push(esc(s.weekKey));
  if (s.sermonTypeZh) metaParts.push(esc(s.sermonTypeZh));
  let h = '<article class="card"><div>';
  if (metaParts.length) h += '<div class="meta-line">' + metaParts.join(" &middot; ") + "</div>";
  const titleTxt = esc(s.titleZh || s.titleEn || s.slug);
  const href = s.studyUrl || (s.slug ? ("./study.html?s=" + encodeURIComponent(s.slug)) : "");
  h += href
    ? ('<h2><a class="card-title-link" href="' + esc(href) + '">' + titleTxt + "</a></h2>")
    : ("<h2>" + titleTxt + "</h2>");
  if (s.titleEn) h += '<div class="en-title">' + esc(s.titleEn) + "</div>";
  const sc = [s.scriptureRefZh, s.scriptureRefEn].filter(Boolean).join(" / ");
  if (sc) h += '<div class="scripture-line">' + esc(sc) + "</div>";
  if (s.bodyEnWords) h += '<div class="word-stat">' + esc(s.bodyEnWords) + " EN words (~" + esc(s.estMinutesMin) + "-" + esc(s.estMinutesMax) + " min)</div>";
  if (s.themesZh && s.themesZh.length) {
    h += '<div class="themes-line">' + s.themesZh.slice(0, 3).map((t) => "<span>#" + esc(t) + "</span>").join("") + "</div>";
  }
  if (s.bigIdeaZh) h += '<div class="big-idea">' + esc(s.bigIdeaZh) + "</div>";
  h += '</div><div class="links">';
  if (href) h += '<a class="btn-link primary" href="' + esc(href) + '">研習</a>';
  const safeUrl = safeHttpUrl(s.url);
  if (safeUrl) h += '<a class="btn-link ghost" href="' + esc(safeUrl) + '" target="_blank" rel="noopener noreferrer">原文 &nearr;</a>';
  return h + "</div></article>";
}

function initThemeButton() {
  const themeBtn = document.getElementById("themeBtn");
  const cur = lsGet("spurgeon_study_theme", "light");
  document.documentElement.setAttribute("data-theme", cur);
  function sync() {
    if (!themeBtn) return;
    themeBtn.textContent = document.documentElement.getAttribute("data-theme") === "dark" ? "淺色" : "深色";
  }
  sync();
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      lsSet("spurgeon_study_theme", next);
      sync();
    });
  }
  return sync;
}

function renderCards(query, countBadge, cardsGrid) {
  const q = (query || "").trim().toLowerCase();
  const html = [];
  for (let i = 0; i < sermons.length; i++) {
    const s = sermons[i];
    const hay = [s.titleZh, s.titleEn, s.sermonNumber, s.scriptureRefZh, s.scriptureRefEn, s.sermonTypeZh, s.bigIdeaZh, (s.themesZh || []).join(" ")].join(" ").toLowerCase();
    if (q && hay.indexOf(q) === -1) continue;
    html.push(buildCardHtml(s));
  }
  if (countBadge) countBadge.textContent = "共收錄 " + html.length + " 篇講道";
  if (cardsGrid) {
    cardsGrid.innerHTML = html.length ? html.join("") : '<p class="grid-message">找不到符合條件的講道。</p>';
  }
}

function showIndexError(titleText, detailText, countBadge, cardsGrid) {
  if (countBadge) countBadge.textContent = "";
  if (!cardsGrid) return;
  cardsGrid.innerHTML =
    '<article class="card error-card" role="alert"><h2>' + esc(titleText) + "</h2>" +
    "<p>" + esc(detailText) + "</p>" +
    '<div><button type="button" id="indexRetryBtn" class="primary">重新載入</button></div></article>';
  const retryBtn = document.getElementById("indexRetryBtn");
  if (retryBtn) retryBtn.addEventListener("click", () => window.location.reload());
}

function bootIndex() {
  installGlobalErrorBoundary();
  const syncTheme = initThemeButton();
  initPwa();
  wireBackupControls(
    document.getElementById("exportBackupBtn"),
    document.getElementById("importBackupBtn"),
    document.getElementById("importBackupInput"),
    document.getElementById("backupStatus"),
    () => {
      document.documentElement.setAttribute("data-theme", lsGet("spurgeon_study_theme", "light"));
      syncTheme();
    }
  );

  const searchInput = document.getElementById("searchInput");
  const countBadge = document.getElementById("countBadge");
  const cardsGrid = document.getElementById("cardsGrid");

  if (searchInput) {
    searchInput.disabled = true;
    const onSearch = debounce(() => {
      if (isLoaded) renderCards(searchInput.value, countBadge, cardsGrid);
    }, 150);
    searchInput.addEventListener("input", onSearch);
  }

  if (window.location.protocol === "file:") {
    showIndexError("請透過網站開啟", "直接以本機檔案方式打開無法讀取講道清單，請透過正式網址開啟本站。", countBadge, cardsGrid);
    return;
  }

  if (cardsGrid) cardsGrid.innerHTML = '<p class="grid-message">載入講道清單中...</p>';
  fetch("./data/index.json")
    .then((res) => {
      if (!res.ok) throw new Error(res.status === 503 ? "OFFLINE" : "LOAD_FAILED");
      return res.json();
    })
    .then((data) => {
      if (!data || typeof data !== "object" || !Array.isArray(data.sermons)) {
        throw new Error("INVALID_PAYLOAD");
      }
      sermons = data.sermons;
      isLoaded = true;
      if (searchInput) searchInput.disabled = false;
      renderCards(searchInput ? searchInput.value : "", countBadge, cardsGrid);
    })
    .catch((err) => {
      const code = err && err.message ? err.message : "";
      const detail = code === "OFFLINE"
        ? "目前處於離線狀態，講道清單尚未儲存到這台裝置。連線後開啟一次即可離線瀏覽。"
        : "暫時無法讀取講道清單，請確認網路連線後再試一次。";
      showIndexError("無法載入講道清單", detail, countBadge, cardsGrid);
    });
}

bootIndex();
