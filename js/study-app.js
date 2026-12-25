import { esc, installGlobalErrorBoundary, lsGet, lsSet, rafThrottle } from "./utils.js";
import { initPwa } from "./pwa.js";
import { wireBackupControls } from "./backup.js";
import { initTimer } from "./study-timer.js";
import { createReaderController } from "./study-reader.js";
import {
  renderAntiArchaism,
  renderExegesis,
  renderHero,
  renderIllustrationsAndEngagement,
  renderOutline,
  renderPatterns,
  renderReflections,
  renderVocabularyAndScripture
} from "./study-modules.js";
import { renderChecklist, renderDrills } from "./study-drills.js";

function initDisplayPopover() {
  const savedTheme = lsGet("spurgeon_study_theme", "light");
  const savedFont = lsGet("spurgeon_study_font", "md");
  document.documentElement.setAttribute("data-theme", savedTheme);
  document.documentElement.setAttribute("data-font", savedFont);

  const menuBtn = document.getElementById("displayMenuBtn");
  const popover = document.getElementById("displayPopover");
  const themeBtns = document.querySelectorAll("[data-theme-opt]");
  const fontBtns = document.querySelectorAll("[data-font-opt]");
  if (!menuBtn || !popover) return;

  function sync() {
    const curT = document.documentElement.getAttribute("data-theme");
    const curF = document.documentElement.getAttribute("data-font");
    themeBtns.forEach((b) => b.classList.toggle("active", b.getAttribute("data-theme-opt") === curT));
    fontBtns.forEach((b) => b.classList.toggle("active", b.getAttribute("data-font-opt") === curF));
  }
  function setOpen(open) {
    popover.classList.toggle("open", !!open);
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  sync();
  menuBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    setOpen(!popover.classList.contains("open"));
  });
  popover.addEventListener("click", (ev) => ev.stopPropagation());
  document.addEventListener("click", () => { if (popover.classList.contains("open")) setOpen(false); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && popover.classList.contains("open")) {
      setOpen(false);
      menuBtn.focus();
    }
  });
  themeBtns.forEach((b) => b.addEventListener("click", function () {
    document.documentElement.setAttribute("data-theme", this.getAttribute("data-theme-opt"));
    lsSet("spurgeon_study_theme", this.getAttribute("data-theme-opt"));
    sync();
  }));
  fontBtns.forEach((b) => b.addEventListener("click", function () {
    document.documentElement.setAttribute("data-font", this.getAttribute("data-font-opt"));
    lsSet("spurgeon_study_font", this.getAttribute("data-font-opt"));
    sync();
  }));
}

function showLoadError(titleText, detailText, showRetry) {
  document.body.classList.remove("state-pending");
  document.body.classList.add("state-error");
  document.title = titleText + " | 司布真講道研習手冊";
  const card = document.getElementById("loadStatusCard");
  if (!card) return;
  card.setAttribute("role", "alert");
  card.innerHTML =
    '<h2 style="margin:0 0 8px;">' + esc(titleText) + "</h2><p>" + esc(detailText) + '</p><div class="load-status-actions">' +
    (showRetry ? '<button type="button" id="loadRetryBtn" class="primary">重新載入</button>' : "") +
    '<a class="btn-outline" href="./index.html">&larr; 返回講道總索引</a></div>';
  const retryBtn = document.getElementById("loadRetryBtn");
  if (retryBtn) retryBtn.addEventListener("click", () => window.location.reload());
}

function jumpAndHighlight(pid) {
  setTimeout(() => {
    const el = document.getElementById("para-" + pid);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.add("highlight-jump");
    setTimeout(() => el.classList.remove("highlight-jump"), 2200);
  }, 40);
}

function wireStudyNavigation(reader, paraMap, switchTab, getActiveTab, setReturnState, getReturnState, returnPrevBtn) {
  function applyHashRoute(rawHash) {
    const h = String(rawHash || "").replace(/^#/, "").trim();
    if (!h) return;
    if (h === "reader" || h === "reader-bilingual" || h === "reader-side") { reader.setMode("bilingual"); switchTab("reader", false); window.scrollTo(0, 0); return; }
    if (h === "reader-zh") { reader.setMode("zh"); switchTab("reader", false); window.scrollTo(0, 0); return; }
    if (h === "reader-mask") { reader.setMode("mask-en"); switchTab("reader", false); window.scrollTo(0, 0); return; }
    if (h === "overview" || h === "english" || h === "drills") { switchTab(h, false); window.scrollTo(0, 0); return; }
    if (/^P\d+$/i.test(h)) {
      const pid = h.toUpperCase();
      if (!paraMap[pid]) return;
      reader.clearSearch();
      reader.revealIfMasked(pid);
      if (reader.getMode() === "zh") reader.setMode("bilingual");
      else reader.render();
      switchTab("reader", false);
      jumpAndHighlight(pid);
    }
  }
  window.addEventListener("hashchange", () => applyHashRoute(window.location.hash));

  document.addEventListener("click", (ev) => {
    const target = ev.target && ev.target.closest ? ev.target : null;
    if (!target) return;
    const gotoBtn = target.closest("[data-goto-tab]");
    if (gotoBtn) {
      switchTab(gotoBtn.getAttribute("data-goto-tab"), false);
      try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (_e) {}
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const bmBtn = target.closest("[data-bookmark-para]");
    if (bmBtn) {
      const bPid = bmBtn.getAttribute("data-bookmark-para");
      if (bPid) {
        try { window.history.replaceState(null, "", window.location.pathname + window.location.search + "#" + bPid); } catch (_e) { window.location.hash = bPid; }
        jumpAndHighlight(bPid);
      }
      return;
    }
    const jumpBtn = target.closest("[data-jump-para]");
    if (!jumpBtn) return;
    const pid = jumpBtn.getAttribute("data-jump-para");
    if (!pid) return;
    const activeTab = getActiveTab();
    const wasOutside = activeTab !== "reader";
    if (wasOutside) {
      setReturnState({ tab: activeTab, scrollY: window.scrollY || window.pageYOffset || 0 });
      if (returnPrevBtn) returnPrevBtn.classList.add("visible");
    }
    reader.clearSearch();
    reader.revealIfMasked(pid);
    if (wasOutside && reader.getMode() === "zh") reader.setMode("bilingual");
    else reader.render();
    switchTab("reader", wasOutside || Boolean(getReturnState()));
    jumpAndHighlight(pid);
  });
  return applyHashRoute;
}

function renderAllStudySections(meta, stats, paras, study, slug, paraMap, throttledProgress) {
  renderHero(meta, stats, paras);
  renderOutline(study, stats, paras, paraMap);
  renderExegesis(study);
  renderIllustrationsAndEngagement(study);
  renderReflections(study, slug);
  renderAntiArchaism(study);
  renderPatterns(study);
  renderVocabularyAndScripture(study);
  renderDrills(study, throttledProgress);
  renderChecklist(study, slug);
  initTimer();
}

function initStudyApp(payload, requestedSlug) {
  const meta = payload.meta || {};
  const stats = payload.stats || {};
  const paras = payload.paragraphs || [];
  const study = payload.study || {};
  const slug = meta.slug || requestedSlug || "sermon";
  const paraMap = {};
  for (let i = 0; i < paras.length; i++) paraMap[paras[i].id] = paras[i];

  let pageTitle = meta.titleZh ? (meta.titleZh + " | " + (meta.titleEn || "")) : (meta.titleEn || slug);
  if (meta.sermonNumber) pageTitle = "No. " + meta.sermonNumber + " " + pageTitle;
  document.title = pageTitle;
  document.getElementById("headerTitle").textContent =
    (meta.titleZh || meta.titleEn || slug) + (meta.sermonNumber ? " (#" + meta.sermonNumber + ")" : "");

  const mainContainerEl = document.getElementById("mainContainer");
  const progressBar = document.getElementById("readProgressBar");
  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");
  const returnPrevBtn = document.getElementById("returnPrevBtn");
  let activeTab = "reader";
  let prevReturnState = null;

  function updateProgress() {
    const doc = document.documentElement;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    const pct = maxScroll > 0 ? Math.min(100, Math.round(((window.scrollY || doc.scrollTop || 0) / maxScroll) * 100)) : 0;
    if (progressBar) progressBar.style.width = pct + "%";
  }
  const throttledProgress = rafThrottle(updateProgress);
  window.addEventListener("scroll", throttledProgress, { passive: true });
  window.addEventListener("resize", throttledProgress, { passive: true });

  const reader = createReaderController({
    meta, stats, paras, study,
    onStateSync: (mode) => {
      if (mainContainerEl) mainContainerEl.classList.toggle("wide-reader", activeTab === "reader" && mode === "bilingual");
      throttledProgress();
    }
  });
  function switchTab(tabName, keepReturn) {
    activeTab = tabName;
    tabBtns.forEach((b) => b.setAttribute("aria-selected", b.getAttribute("data-tab") === tabName ? "true" : "false"));
    tabPanels.forEach((p) => p.classList.toggle("active", p.id === "panel-" + tabName));
    if (!keepReturn && returnPrevBtn) returnPrevBtn.classList.remove("visible");
    if (mainContainerEl) mainContainerEl.classList.toggle("wide-reader", activeTab === "reader" && reader.getMode() === "bilingual");
    throttledProgress();
  }
  tabBtns.forEach((b) => b.addEventListener("click", function () {
    switchTab(this.getAttribute("data-tab"), false);
    try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (_e) {}
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  if (returnPrevBtn) {
    returnPrevBtn.addEventListener("click", () => {
      if (!prevReturnState) return;
      switchTab(prevReturnState.tab, false);
      try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (_e) {}
      const y = prevReturnState.scrollY || 0;
      prevReturnState = null;
      setTimeout(() => window.scrollTo({ top: y, behavior: "smooth" }), 40);
    });
  }
  const applyHashRoute = wireStudyNavigation(reader, paraMap, switchTab, () => activeTab, (s) => { prevReturnState = s; }, () => prevReturnState, returnPrevBtn);
  renderAllStudySections(meta, stats, paras, study, slug, paraMap, throttledProgress);
  wireBackupControls(
    document.getElementById("exportBackupBtn"),
    document.getElementById("importBackupBtn"),
    document.getElementById("importBackupInput"),
    document.getElementById("backupStatus"),
    () => {
      renderReflections(study, slug);
      renderChecklist(study, slug);
      document.documentElement.setAttribute("data-theme", lsGet("spurgeon_study_theme", "light"));
      document.documentElement.setAttribute("data-font", lsGet("spurgeon_study_font", "md"));
    }
  );
  if (window.location.hash) applyHashRoute(window.location.hash);
  updateProgress();
}

function bootStudy() {
  installGlobalErrorBoundary();
  initDisplayPopover();
  initPwa();
  wireBackupControls(
    document.getElementById("exportBackupBtn"),
    document.getElementById("importBackupBtn"),
    document.getElementById("importBackupInput"),
    document.getElementById("backupStatus")
  );
  const requestedSlug = (new URLSearchParams(window.location.search).get("s") || "").trim();
  if (!requestedSlug) {
    showLoadError("尚未選擇講道", "請先從講道總索引挑選一篇想閱讀或演練的講道。", false);
    return;
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(requestedSlug)) {
    showLoadError("連結格式有誤", "這個講道連結看起來不正確，請回到講道總索引重新選擇。", false);
    return;
  }
  if (window.location.protocol === "file:") {
    showLoadError("請透過網站開啟", "直接以本機檔案方式打開無法讀取講道內容，請透過正式網址開啟本站。", false);
    return;
  }
  fetch("./data/" + encodeURIComponent(requestedSlug) + ".json")
    .then(async (res) => {
      if (res.status === 503) {
        let body = null;
        try { body = await res.json(); } catch (_e) {}
        if (body && body.error === "OFFLINE_UNCACHED") throw new Error("OFFLINE_UNCACHED");
      }
      if (res.status === 404) throw new Error("NOT_FOUND");
      if (!res.ok) throw new Error("LOAD_FAILED");
      return res.json();
    })
    .then((payload) => {
      if (!payload || typeof payload !== "object" || !Array.isArray(payload.paragraphs)) throw new Error("INVALID_PAYLOAD");
      document.body.classList.remove("state-pending", "state-error");
      initStudyApp(payload, requestedSlug);
    })
    .catch((err) => {
      const code = err && err.message ? err.message : "";
      if (code === "OFFLINE_UNCACHED") {
        showLoadError("目前處於離線狀態", "這篇講道尚未儲存到這台裝置。連線時開啟一次，之後就能離線閱讀。", true);
      } else if (code === "NOT_FOUND") {
        showLoadError("找不到這篇講道", "這篇講道可能已移走或連結有誤，請回到講道總索引重新選擇。", false);
      } else {
        showLoadError("暫時無法載入講道", "請確認網路連線後再試一次，或先回到講道總索引瀏覽其他講道。", true);
      }
    });
}

bootStudy();
