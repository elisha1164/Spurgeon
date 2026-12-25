import {
  getLocalDateStamp,
  lsSet,
  requestPersistentStorage,
  showToast
} from "./utils.js";

const BACKUP_SIGNATURE = "spurgeon_sermon_study_backup";
const BACKUP_VERSION = 1;
const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const ALLOWED_KEY_RE = /^spurgeon_(study_theme|study_font|tts_rate|notes_[a-zA-Z0-9_-]+_\d+|checklist_[a-zA-Z0-9_-]+)$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function collectBackupEntries() {
  const entries = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !ALLOWED_KEY_RE.test(key)) continue;
      const val = window.localStorage.getItem(key);
      if (typeof val === "string") {
        entries[key] = val;
      }
    }
  } catch (_err) {}
  return entries;
}

function setStatus(el, text) {
  if (el) el.textContent = text;
}

function exportStudyBackup(statusEl) {
  const entries = collectBackupEntries();
  const count = Object.keys(entries).length;
  const payload = {
    appSignature: BACKUP_SIGNATURE,
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: entries
  };
  let url = "";
  try {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Spurgeon_Backup_" + getLocalDateStamp() + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setStatus(statusEl, "已下載備份檔（" + count + " 項紀錄）");
    showToast("已下載學習紀錄備份檔");
  } catch (_err) {
    setStatus(statusEl, "匯出失敗，請稍後再試");
  } finally {
    if (url) {
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch (_e) {}
      }, 1000);
    }
  }
}

function sanitizeRawBackupText(text) {
  return String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/[\u200B-\u200D]/g, "");
}

function applyImportedEntries(rawData) {
  let applied = 0;
  const keys = Object.keys(rawData);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (FORBIDDEN_KEYS.has(key) || !ALLOWED_KEY_RE.test(key)) continue;
    const val = rawData[key];
    if (typeof val !== "string") continue;
    if (lsSet(key, val)) applied++;
  }
  return applied;
}

function handleImportFile(file, statusEl, onAfterImport) {
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) {
    setStatus(statusEl, "檔案過大，請選擇本站匯出的備份檔");
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => setStatus(statusEl, "無法讀取這個檔案");
  reader.onload = () => {
    try {
      const cleaned = sanitizeRawBackupText(reader.result);
      const parsed = JSON.parse(cleaned);
      if (
        !parsed ||
        typeof parsed !== "object" ||
        parsed.appSignature !== BACKUP_SIGNATURE ||
        !parsed.data ||
        typeof parsed.data !== "object" ||
        Array.isArray(parsed.data)
      ) {
        setStatus(statusEl, "這不是有效的司布真研習備份檔");
        return;
      }
      const applied = applyImportedEntries(parsed.data);
      requestPersistentStorage();
      setStatus(statusEl, "已匯入 " + applied + " 項紀錄");
      showToast("已匯入 " + applied + " 項學習紀錄");
      if (typeof onAfterImport === "function") onAfterImport(applied);
    } catch (_err) {
      setStatus(statusEl, "備份檔內容無法辨識，請重新確認");
    }
  };
  reader.readAsText(file, "utf-8");
}

export function wireBackupControls(exportBtn, importBtn, importInput, statusEl, onAfterImport) {
  if (exportBtn) {
    exportBtn.addEventListener("click", () => exportStudyBackup(statusEl));
  }
  if (importBtn && importInput) {
    importBtn.addEventListener("click", () => importInput.click());
    importInput.addEventListener("change", () => {
      const file = importInput.files && importInput.files[0];
      handleImportFile(file, statusEl, onAfterImport);
      importInput.value = "";
    });
  }
}
