import { debounce, esc, lsGet, lsSet, renderMarkdown, safeHttpUrl } from "./utils.js";
import { getBestVoiceInfo, isTtsSupported, sanitizeForTts, ttsEngine } from "./tts.js";

const READER_TTS_SESSION = "reader";

function highlightHtml(htmlStr, query) {
  if (!query) return htmlStr;
  const qEsc = esc(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!qEsc) return htmlStr;
  const re = new RegExp("(" + qEsc + ")", "gi");
  return htmlStr.replace(/(<[^>]+>)|([^<]+)/g, (_m, tag, text) => (tag ? tag : text.replace(re, '<mark class="hit">$1</mark>')));
}

function buildParagraphHtml(p, mode, q, isShown, isActiveTts) {
  const modeClass = mode === "zh" ? "zh-only" : "";
  const metaClass = p.kind === "meta" ? "is-meta" : "";
  const activeClass = isActiveTts ? "tts-active" : "";
  const enHtml = highlightHtml(renderMarkdown(p.en || ""), q);
  const zhHtml = highlightHtml(renderMarkdown(p.zh || ""), q);
  let html = '<article id="para-' + esc(p.id) + '" class="para-block ' + modeClass + " " + metaClass + " " + activeClass + '">';
  html += '<div class="para-meta"><div class="para-meta-left">';
  html += '<button type="button" class="para-anchor" data-bookmark-para="' + esc(p.id) + '" title="設為書籤 #' + esc(p.id) + '">' + esc(p.id) + "</button>";
  if (p.kind === "meta") html += '<span class="pill">講道資訊</span>';
  html += '</div><div class="para-meta-right">';
  if (isTtsSupported && (p.zh || (mode === "bilingual" && p.en))) {
    html += '<button type="button" class="para-read-btn" data-read-from="' + esc(p.id) + '">從此段朗讀</button>';
  }
  html += "<span>" + esc(p.enWords || 0) + " 英文詞 / " + esc(p.zhChars || 0) + " 字</span></div></div>";
  html += '<div class="para-body-grid">';
  html += (mode === "mask-en" && !isShown)
    ? ('<div class="mask-curtain"><span>英文原文已遮蔽，請先依中文嘗試口頭回譯</span><button type="button" class="ghost-btn" data-reveal-para="' + esc(p.id) + '">顯示本段英文</button></div>')
    : ('<div class="para-en prose-en">' + enHtml + "</div>");
  return html + '<div class="para-zh prose-zh">' + zhHtml + "</div></div></article>";
}

function buildReaderQueue(paras, mode, startPid) {
  const items = [];
  let started = !startPid;
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (!started) {
      if (p.id === startPid) started = true;
      else continue;
    }
    const isHeading = p.kind === "meta";
    if (mode === "bilingual") {
      const enTxt = sanitizeForTts(p.en, "en", isHeading);
      const zhTxt = sanitizeForTts(p.zh, "zh", isHeading);
      if (enTxt) items.push({ text: enTxt, lang: "en", meta: { pid: p.id, langLabel: "英文" } });
      if (zhTxt) items.push({ text: zhTxt, lang: "zh", meta: { pid: p.id, langLabel: "中文" } });
    } else {
      const zhOnly = sanitizeForTts(p.zh, "zh", isHeading);
      if (zhOnly) items.push({ text: zhOnly, lang: "zh", meta: { pid: p.id, langLabel: "中文" } });
    }
  }
  return items;
}

function scrollParagraphSafely(el) {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (rect.top < 128 || rect.bottom > window.innerHeight - 64) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function renderReaderMetaLine(el, meta, stats) {
  if (!el) return;
  const parts = [];
  if (meta.sermonNumber) parts.push("No. " + esc(meta.sermonNumber));
  if (meta.scriptureRefZh) parts.push(esc(meta.scriptureRefZh));
  else if (meta.scriptureRefEn) parts.push(esc(meta.scriptureRefEn));
  if (stats.bodyEnWords) parts.push(esc(stats.bodyEnWords) + " 詞（約 " + esc(stats.estMinutesMin || 0) + "&ndash;" + esc(stats.estMinutesMax || 0) + " 分鐘）");
  const safeUrl = safeHttpUrl(meta.url);
  if (safeUrl) parts.push('<a href="' + esc(safeUrl) + '" target="_blank" rel="noopener noreferrer">原文 &nearr;</a>');
  el.innerHTML = parts.join(" &middot; ");
}

function renderReaderQuickJump(el, study) {
  if (!el) return;
  const outline = study.outline || [];
  let h = "";
  for (let i = 0; i < outline.length; i++) {
    const firstP = (outline[i].paragraphs && outline[i].paragraphs.length) ? outline[i].paragraphs[0] : "";
    if (!firstP) continue;
    h += '<button type="button" class="ghost-btn" data-jump-para="' + esc(firstP) + '" style="min-height:34px;font-size:0.82rem;">' + esc(firstP) + " · " + esc(outline[i].labelZh || "") + "</button>";
  }
  el.innerHTML = h;
}

function getIdleStatusText(mode) {
  if (!isTtsSupported) return "此瀏覽器不支援語音朗讀";
  const modeDesc = mode === "bilingual" ? "英中交錯朗讀" : "純中文朗讀";
  const info = getBestVoiceInfo(mode === "bilingual" ? "en" : "zh");
  return info.label ? ("待命（" + modeDesc + " · " + info.label + "）") : ("待命（" + modeDesc + "）");
}

function createReaderTtsBinder(st, els) {
  function setActiveParagraph(pid) {
    if (st.activeTtsPid) {
      const prevEl = document.getElementById("para-" + st.activeTtsPid);
      if (prevEl) prevEl.classList.remove("tts-active");
    }
    st.activeTtsPid = pid || "";
    if (st.activeTtsPid) {
      const nextEl = document.getElementById("para-" + st.activeTtsPid);
      if (nextEl) {
        nextEl.classList.add("tts-active");
        scrollParagraphSafely(nextEl);
      }
    }
  }
  function syncUi() {
    if (!els.ttsToggleBtn || !els.ttsStopBtn || !els.ttsStatusEl) return;
    if (!isTtsSupported) {
      els.ttsToggleBtn.disabled = true;
      els.ttsToggleBtn.textContent = "語音不可用";
      els.ttsStopBtn.style.display = "none";
      if (els.ttsRateEl) els.ttsRateEl.disabled = true;
      els.ttsStatusEl.textContent = getIdleStatusText(st.readerMode);
      return;
    }
    const ses = ttsEngine.getSession();
    const isMine = ses.sessionId === READER_TTS_SESSION && ses.status !== "idle";
    els.ttsToggleBtn.textContent = isMine ? (ses.status === "paused" ? "繼續" : "暫停") : (st.readerMode === "bilingual" ? "朗讀雙語" : "朗讀中文");
    els.ttsStopBtn.style.display = isMine ? "inline-flex" : "none";
    if (!isMine) {
      els.ttsStatusEl.textContent = getIdleStatusText(st.readerMode);
      setActiveParagraph("");
    }
  }
  function start(startPid) {
    if (!isTtsSupported) return;
    const queue = buildReaderQueue(st.visibleParas, st.readerMode, startPid || "");
    if (!queue.length) {
      if (els.ttsStatusEl) els.ttsStatusEl.textContent = "目前沒有可朗讀的內容";
      return;
    }
    const rate = els.ttsRateEl ? parseFloat(els.ttsRateEl.value) : 0.95;
    ttsEngine.playQueue({
      sessionId: READER_TTS_SESSION,
      items: queue,
      rate,
      callbacks: {
        onStateChange: (status, _sid, extra) => {
          syncUi();
          if (status === "paused" && els.ttsStatusEl) els.ttsStatusEl.textContent = "已暫停" + (st.activeTtsPid ? "（" + st.activeTtsPid + "）" : "");
          else if (status === "idle" && extra && extra.reason === "complete" && els.ttsStatusEl) els.ttsStatusEl.textContent = "朗讀完成";
        },
        onChunkStart: (chunk, idx, total, voiceLabel) => {
          setActiveParagraph(chunk.meta.pid || "");
          if (els.ttsStatusEl) {
            els.ttsStatusEl.textContent = "朗讀 " + (chunk.meta.pid || "") + " " + (chunk.meta.langLabel || "") + " (" + (idx + 1) + "/" + total + ")" + (voiceLabel ? " · " + voiceLabel : "");
          }
        },
        onError: () => { if (els.ttsStatusEl) els.ttsStatusEl.textContent = "語音播放暫時失敗，請再試一次。"; }
      }
    });
  }
  return { syncUi, start };
}

function wireReaderEvents(st, els, ttsCtrl, render, setMode) {
  els.modeBtns.forEach((b) => b.addEventListener("click", function () { setMode(this.getAttribute("data-reader-mode")); }));
  if (els.maskBtn) {
    els.maskBtn.addEventListener("click", () => {
      st.allRevealed = !st.allRevealed;
      if (!st.allRevealed) st.revealedMap = {};
      render();
    });
  }
  if (els.pidBtn) {
    els.pidBtn.addEventListener("click", () => { st.showZhPids = !st.showZhPids; render(); });
  }
  if (els.searchEl) {
    els.searchEl.addEventListener("input", debounce(() => { st.readerSearch = els.searchEl.value; render(); }, 200));
  }
  if (els.rpEl) {
    els.rpEl.addEventListener("click", (ev) => {
      const target = ev.target && ev.target.closest ? ev.target : null;
      if (!target) return;
      const rev = target.closest("[data-reveal-para]");
      if (rev) { st.revealedMap[rev.getAttribute("data-reveal-para")] = true; render(); return; }
      const readBtn = target.closest("[data-read-from]");
      if (readBtn) ttsCtrl.start(readBtn.getAttribute("data-read-from"));
    });
  }
  if (els.ttsRateEl) {
    els.ttsRateEl.value = lsGet("spurgeon_tts_rate", "0.95");
    els.ttsRateEl.addEventListener("change", () => { lsSet("spurgeon_tts_rate", els.ttsRateEl.value); ttsEngine.setRate(els.ttsRateEl.value); });
  }
  if (els.ttsToggleBtn && isTtsSupported) {
    els.ttsToggleBtn.addEventListener("click", () => {
      const ses = ttsEngine.getSession();
      if (ses.sessionId === READER_TTS_SESSION && ses.status === "speaking") ttsEngine.pause();
      else if (ses.sessionId === READER_TTS_SESSION && ses.status === "paused") ttsEngine.resume();
      else ttsCtrl.start(st.activeTtsPid || "");
    });
  }
  if (els.ttsStopBtn) els.ttsStopBtn.addEventListener("click", () => ttsEngine.stop());
}

export function createReaderController({ meta, stats, paras, study, onStateSync }) {
  const st = { readerMode: "bilingual", readerSearch: "", revealedMap: {}, allRevealed: false, showZhPids: false, activeTtsPid: "", visibleParas: [] };
  const els = {
    metaLineEl: document.getElementById("readerMetaLine"),
    countInfoEl: document.getElementById("readerCountInfo"),
    quickJumpEl: document.getElementById("quickJumpList"),
    rpEl: document.getElementById("readerParagraphs"),
    searchEl: document.getElementById("readerSearchInput"),
    maskBtn: document.getElementById("toggleAllMaskBtn"),
    pidBtn: document.getElementById("toggleZhPidsBtn"),
    modeBtns: document.querySelectorAll("[data-reader-mode]"),
    ttsToggleBtn: document.getElementById("readerTtsToggleBtn"),
    ttsStopBtn: document.getElementById("readerTtsStopBtn"),
    ttsRateEl: document.getElementById("readerTtsRate"),
    ttsStatusEl: document.getElementById("readerTtsStatus")
  };
  const ttsCtrl = createReaderTtsBinder(st, els);

  function render() {
    const q = st.readerSearch.trim();
    const qLower = q.toLowerCase();
    st.visibleParas = [];
    const out = [];
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      if (st.readerMode === "zh" && (!p.zh || !p.zh.trim())) continue;
      if (qLower && ((p.en || "") + " " + (p.zh || "") + " " + p.id).toLowerCase().indexOf(qLower) === -1) continue;
      st.visibleParas.push(p);
      out.push(buildParagraphHtml(p, st.readerMode, q, st.allRevealed || Boolean(st.revealedMap[p.id]), p.id === st.activeTtsPid));
    }
    if (els.countInfoEl) els.countInfoEl.textContent = "顯示 " + st.visibleParas.length + " / " + paras.length + " 段";
    if (els.maskBtn) { els.maskBtn.style.display = st.readerMode === "mask-en" ? "inline-flex" : "none"; els.maskBtn.textContent = st.allRevealed ? "全部遮蔽" : "全部展開"; }
    if (els.pidBtn) { els.pidBtn.style.display = st.readerMode === "zh" ? "inline-flex" : "none"; els.pidBtn.classList.toggle("active", st.showZhPids); els.pidBtn.textContent = st.showZhPids ? "隱藏段落編號" : "顯示段落編號"; }
    if (els.rpEl) {
      els.rpEl.classList.toggle("is-bilingual", st.readerMode === "bilingual");
      els.rpEl.classList.toggle("zh-paper-mode", st.readerMode === "zh");
      els.rpEl.classList.toggle("show-pids", st.readerMode === "zh" && st.showZhPids);
      els.rpEl.innerHTML = out.length ? out.join("") : '<p style="color:var(--muted);">找不到符合關鍵字的段落。</p>';
    }
    ttsCtrl.syncUi();
    if (typeof onStateSync === "function") onStateSync(st.readerMode);
  }
  function setMode(nextMode) {
    const target = nextMode || "bilingual";
    if (target !== st.readerMode && ttsEngine.getSession().sessionId === READER_TTS_SESSION) ttsEngine.stop();
    st.readerMode = target;
    els.modeBtns.forEach((b) => b.classList.toggle("active", b.getAttribute("data-reader-mode") === st.readerMode));
    render();
  }
  wireReaderEvents(st, els, ttsCtrl, render, setMode);
  renderReaderMetaLine(els.metaLineEl, meta, stats);
  renderReaderQuickJump(els.quickJumpEl, study);
  render();
  return {
    getMode: () => st.readerMode,
    setMode,
    render,
    clearSearch: () => { if (st.readerSearch.trim() !== "") { st.readerSearch = ""; if (els.searchEl) els.searchEl.value = ""; } },
    revealIfMasked: (pid) => { if (st.readerMode === "mask-en") st.revealedMap[pid] = true; }
  };
}
