import { APP_VERSION, lsGet, lsSet, showToast } from "./utils.js";

let deferredPrompt = null;
let waitingWorker = null;
let reloadingForSw = false;

function isStandaloneMode() {
  try {
    if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) {
      return true;
    }
  } catch (_err) {}
  return window.navigator.standalone === true;
}

function isIosOrIpadOs() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

function detectSocialWebView() {
  const ua = navigator.userAgent || "";
  if (/\bLine\//i.test(ua)) return "LINE";
  if (/\b(FBAN|FBAV|FB_IAB)\b/i.test(ua)) return "Facebook";
  if (/\bInstagram\b/i.test(ua)) return "Instagram";
  if (/\b(Barcelona|Threads)\b/i.test(ua)) return "Threads";
  return "";
}

function copyCurrentUrl() {
  const url = window.location.href;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(url)
      .then(() => showToast("已複製網址，請貼到 Safari 或 Chrome 開啟"))
      .catch(() => window.prompt("請手動複製此網址：", url));
    return;
  }
  window.prompt("請手動複製此網址：", url);
}

function initSocialWebViewBanner() {
  const appName = detectSocialWebView();
  const banner = document.getElementById("webviewBanner");
  const msgEl = document.getElementById("webviewMsg");
  const copyBtn = document.getElementById("webviewCopyBtn");
  const closeBtn = document.getElementById("webviewCloseBtn");
  if (!appName || !banner || !msgEl) return;
  if (lsGet("spurgeon_webview_banner_dismissed", "") === appName) return;

  msgEl.textContent = "你目前在 " + appName + " 內建瀏覽器中瀏覽；建議改用 Safari 或 Chrome 開啟，閱讀、離線使用與語音朗讀會更穩定。";
  banner.classList.add("open");

  if (copyBtn) {
    copyBtn.addEventListener("click", copyCurrentUrl);
  }
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      banner.classList.remove("open");
      lsSet("spurgeon_webview_banner_dismissed", appName);
    });
  }
}

function openIosModal(open) {
  const modal = document.getElementById("iosInstallModal");
  if (!modal) return;
  modal.classList.toggle("open", !!open);
}

function syncInstallButton() {
  const btn = document.getElementById("installAppBtn");
  if (!btn) return;
  if (isStandaloneMode()) {
    btn.style.display = "none";
    return;
  }
  if (deferredPrompt || isIosOrIpadOs()) {
    btn.style.display = "inline-flex";
  } else {
    btn.style.display = "none";
  }
}

function initInstallUi() {
  if (window.__spurgeonDeferredInstallPrompt) {
    deferredPrompt = window.__spurgeonDeferredInstallPrompt;
  }
  const btn = document.getElementById("installAppBtn");
  const modal = document.getElementById("iosInstallModal");
  const closeBtn = document.getElementById("iosInstallCloseBtn");

  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    deferredPrompt = ev;
    window.__spurgeonDeferredInstallPrompt = ev;
    syncInstallButton();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    window.__spurgeonDeferredInstallPrompt = null;
    syncInstallButton();
    showToast("已安裝到主畫面");
  });

  if (btn) {
    btn.addEventListener("click", async () => {
      if (deferredPrompt) {
        const promptEv = deferredPrompt;
        deferredPrompt = null;
        window.__spurgeonDeferredInstallPrompt = null;
        try {
          await promptEv.prompt();
          await promptEv.userChoice;
        } catch (_err) {}
        syncInstallButton();
        return;
      }
      if (isIosOrIpadOs()) {
        openIosModal(true);
      }
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener("click", () => openIosModal(false));
  }
  if (modal) {
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) openIosModal(false);
    });
  }
  syncInstallButton();
}

function showUpdateBanner(worker) {
  waitingWorker = worker;
  const banner = document.getElementById("updateBanner");
  if (!banner) return;
  banner.classList.add("open");
}

function wireUpdateBanner() {
  const applyBtn = document.getElementById("updateApplyBtn");
  const laterBtn = document.getElementById("updateLaterBtn");
  const banner = document.getElementById("updateBanner");
  if (applyBtn) {
    applyBtn.addEventListener("click", () => {
      if (waitingWorker) {
        waitingWorker.postMessage({ type: "SKIP_WAITING" });
      }
    });
  }
  if (laterBtn && banner) {
    laterBtn.addEventListener("click", () => banner.classList.remove("open"));
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (window.location.protocol === "file:") return;
  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloadingForSw) return;
    reloadingForSw = true;
    window.location.reload();
  });

  navigator.serviceWorker.register("./sw.js").then((reg) => {
    if (reg.waiting && hadController) {
      showUpdateBanner(reg.waiting);
    }
    reg.addEventListener("updatefound", () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "installed" && navigator.serviceWorker.controller) {
          showUpdateBanner(installing);
        }
      });
    });
  }).catch(() => {});
}

export function initPwa() {
  const verEl = document.getElementById("appVersionLabel");
  if (verEl) verEl.textContent = "版本 " + APP_VERSION;
  initSocialWebViewBanner();
  initInstallUi();
  wireUpdateBanner();
  registerServiceWorker();
}
