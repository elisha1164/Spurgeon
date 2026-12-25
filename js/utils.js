export const APP_VERSION = "v1.1.0";

let persistRequested = false;
let toastTimer = null;

export function lsGet(key, fallback) {
  try {
    const val = window.localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch (_err) {
    return fallback;
  }
}

export function lsSet(key, val) {
  try {
    window.localStorage.setItem(key, val);
    return true;
  } catch (_err) {
    return false;
  }
}

export function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeHttpUrl(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return "";
}

export function formatInlineMd(escapedText) {
  let s = escapedText;
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + "</a>";
  });
  s = s.replace(/`([^`\n]+?)`/g, "<code>$1</code>");
  s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
  return s;
}

export function renderMarkdown(rawText) {
  const escaped = esc(rawText);
  const lines = escaped.split(/\r?\n/);
  const out = [];
  let inList = false;
  function closeList() {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (hMatch) {
      closeList();
      const lvl = Math.min(6, Math.max(2, hMatch[1].length + 1));
      out.push("<h" + lvl + ' style="margin:6px 0;">' + formatInlineMd(hMatch[2]) + "</h" + lvl + ">");
      continue;
    }
    const qMatch = line.match(/^&gt;\s?(.*)$/);
    if (qMatch) {
      closeList();
      out.push('<blockquote style="margin:6px 0;padding-left:12px;border-left:3px solid var(--gold);">' + formatInlineMd(qMatch[1]) + "</blockquote>");
      continue;
    }
    const lMatch = line.match(/^-\s+(.*)$/);
    if (lMatch) {
      if (!inList) {
        out.push('<ul style="margin:6px 0;padding-left:20px;">');
        inList = true;
      }
      out.push("<li>" + formatInlineMd(lMatch[1]) + "</li>");
      continue;
    }
    closeList();
    if (line.trim() === "") {
      out.push("<br>");
    } else {
      out.push("<span>" + formatInlineMd(line) + "</span>" + (i < lines.length - 1 ? "<br>" : ""));
    }
  }
  closeList();
  return out.join("");
}

export function renderPacedText(rawText) {
  let s = esc(rawText);
  s = s.replace(/(^|\s)\/\/(?=\s|$|[,.!?;:])/g, '$1<span class="pause-long" title="強調停頓">//</span>');
  s = s.replace(/(^|\s)\/(?=\s|$|[,.!?;:])/g, '$1<span class="pause-short" title="短換氣">/</span>');
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong class="stress">$1</strong>');
  return s;
}

export function pChipHtml(pid) {
  if (!pid) return "";
  return '<button type="button" class="p-chip" data-jump-para="' + esc(pid) + '">' + esc(pid) + " &nearr;</button>";
}

export function pChipsHtml(arr) {
  if (!arr || !arr.length) return "";
  let h = "";
  for (let k = 0; k < arr.length; k++) h += pChipHtml(arr[k]);
  return h;
}

export function debounce(fn, delayMs) {
  let timer = null;
  function debounced(...args) {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, delayMs);
  }
  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return debounced;
}

export function rafThrottle(fn) {
  let scheduled = false;
  return function throttled(...args) {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(() => {
      scheduled = false;
      fn.apply(this, args);
    });
  };
}

export function getLocalDateStamp() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return "" + y + m + d;
}

export function requestPersistentStorage() {
  if (persistRequested) return;
  persistRequested = true;
  try {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      navigator.storage.persist().catch(() => {});
    }
  } catch (_err) {}
}

export function showToast(msg) {
  const el = document.getElementById("statusToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("open");
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("open");
    toastTimer = null;
  }, 2600);
}

export function installGlobalErrorBoundary() {
  const banner = document.getElementById("globalErrorBanner");
  const msgEl = document.getElementById("globalErrorMsg");
  const retryBtn = document.getElementById("globalErrorRetryBtn");
  const closeBtn = document.getElementById("globalErrorCloseBtn");
  if (retryBtn) {
    retryBtn.addEventListener("click", () => window.location.reload());
  }
  if (closeBtn && banner) {
    closeBtn.addEventListener("click", () => banner.classList.remove("open"));
  }
  function showBanner() {
    if (!banner || !msgEl) return;
    msgEl.textContent = "畫面剛剛遇到一點狀況，建議重新整理頁面後再試。";
    banner.classList.add("open");
  }
  window.addEventListener("error", () => showBanner());
  window.addEventListener("unhandledrejection", () => showBanner());
}
