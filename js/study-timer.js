let timerDrawer = null;
let timerDisplay = null;
let timerSub = null;
let timerLabel = null;
let timerPlayPauseBtn = null;

let timerTargetSec = 180;
let timerRemainingSec = 180;
let timerElapsedSec = 0;
let timerHandle = null;
let timerEndAtMs = 0;

function fmtSec(sec) {
  const abs = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(abs / 60)).padStart(2, "0");
  const ss = String(abs % 60).padStart(2, "0");
  return mm + ":" + ss;
}

function updateTimerUi() {
  if (!timerDisplay || !timerSub || !timerDrawer || !timerPlayPauseBtn) return;
  timerDisplay.textContent = fmtSec(timerRemainingSec);
  timerSub.textContent =
    "目標 " + fmtSec(timerTargetSec) +
    " ｜ 已經過 " + fmtSec(timerElapsedSec) +
    (timerRemainingSec === 0 ? "（時間到！）" : "");
  timerDrawer.classList.toggle("alarm", timerRemainingSec === 0);
  if (timerHandle !== null) {
    timerPlayPauseBtn.textContent = "暫停";
  } else if (timerRemainingSec === 0) {
    timerPlayPauseBtn.textContent = "重來";
  } else if (timerElapsedSec > 0) {
    timerPlayPauseBtn.textContent = "繼續";
  } else {
    timerPlayPauseBtn.textContent = "開始";
  }
}

function syncFromClock() {
  if (timerHandle === null) return;
  const remMs = Math.max(0, timerEndAtMs - Date.now());
  const remSec = Math.ceil(remMs / 1000);
  timerRemainingSec = Math.min(timerTargetSec, remSec);
  timerElapsedSec = Math.max(0, timerTargetSec - timerRemainingSec);
  if (remSec <= 0) {
    pauseTimer();
    return;
  }
  updateTimerUi();
}

function pauseTimer() {
  if (timerHandle !== null) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  timerEndAtMs = 0;
  updateTimerUi();
}

function startTimer() {
  if (timerHandle !== null) return;
  if (timerRemainingSec <= 0) {
    timerRemainingSec = timerTargetSec;
    timerElapsedSec = 0;
  }
  timerEndAtMs = Date.now() + timerRemainingSec * 1000;
  timerHandle = setInterval(syncFromClock, 250);
  updateTimerUi();
}

function setTimerPreset(sec, labelText) {
  pauseTimer();
  timerTargetSec = sec;
  timerRemainingSec = sec;
  timerElapsedSec = 0;
  if (labelText && timerLabel) timerLabel.textContent = labelText;
  updateTimerUi();
}

export function launchTimerWithSeconds(sec, labelText) {
  if (!timerDrawer) return;
  timerDrawer.classList.add("open");
  setTimerPreset(sec, labelText || "試講計時器");
  startTimer();
}

export function initTimer() {
  timerDrawer = document.getElementById("timerDrawer");
  timerDisplay = document.getElementById("timerDisplay");
  timerSub = document.getElementById("timerSub");
  timerLabel = document.getElementById("timerLabel");
  timerPlayPauseBtn = document.getElementById("timerPlayPauseBtn");
  const timerCloseBtn = document.getElementById("timerCloseBtn");
  const timerResetBtn = document.getElementById("timerResetBtn");
  if (!timerDrawer || !timerPlayPauseBtn) return;

  if (timerCloseBtn) {
    timerCloseBtn.addEventListener("click", () => timerDrawer.classList.remove("open"));
  }
  const presetBtns = document.querySelectorAll("[data-preset]");
  for (let i = 0; i < presetBtns.length; i++) {
    presetBtns[i].addEventListener("click", function () {
      setTimerPreset(parseInt(this.getAttribute("data-preset"), 10) || 180, "練習計時器");
    });
  }
  timerPlayPauseBtn.addEventListener("click", () => {
    if (timerHandle !== null) pauseTimer();
    else startTimer();
  });
  if (timerResetBtn) {
    timerResetBtn.addEventListener("click", () => {
      setTimerPreset(timerTargetSec, timerLabel ? timerLabel.textContent : "練習計時器");
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && timerHandle !== null) {
      syncFromClock();
    }
  });
  window.addEventListener("pagehide", pauseTimer);
  updateTimerUi();
}
