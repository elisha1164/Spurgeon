const MAX_TTS_CHUNK_LEN = 250;
const DEBOUNCE_MS = 300;
const IGNORED_ERRORS = new Set(["interrupted", "canceled", "cancelled"]);
const NOVELTY_RE = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|organ|pipe organ|princess|ralph|superstar|trinoids|whisper|wobble|zarvox|espeak)\b/i;

const EDGE_ZH_NEURAL = ["hsiaochen", "hsiaoyu", "yunjhe"];
const APPLE_ZH_NATURAL = ["meijia", "美佳", "sinji", "sin-ji", "tingting", "ting-ting"];
const WIN_ZH_LOCAL = ["hanhan", "yating", "zhiwei"];

const EDGE_EN_NEURAL = ["aria", "jenny", "guy", "andrew", "brian", "emma", "christopher", "steffan", "sonia", "ryan", "libby"];
const APPLE_EN_NATURAL = ["samantha", "ava", "allison", "daniel", "serena", "jamie", "nicky", "aaron", "zoe", "martha", "kate", "moira", "tessa"];
const WIN_EN_LOCAL = ["zira", "david", "mark", "george", "hazel", "susan"];

export const isTtsSupported =
  typeof window !== "undefined" &&
  ("speechSynthesis" in window) &&
  ("SpeechSynthesisUtterance" in window);

const ttsState = {
  voices: [],
  runId: 0,
  sessionId: null,
  status: "idle",
  chunks: [],
  chunkIndex: 0,
  rate: 0.95,
  currentUtterance: null,
  retriedLocal: false,
  wakeLock: null,
  lastActionAt: 0,
  callbacks: null
};

function loadVoices() {
  if (!isTtsSupported) return [];
  try {
    const list = window.speechSynthesis.getVoices() || [];
    if (list.length) ttsState.voices = list;
  } catch (_err) {}
  return ttsState.voices;
}

function includesAny(text, keywords) {
  for (let i = 0; i < keywords.length; i++) {
    if (text.indexOf(keywords[i]) !== -1) return true;
  }
  return false;
}

function scoreZhVoice(voice, normLang, nameLower, preferLocal) {
  let score = 0;
  if (/^(zh-tw|cmn-hant-tw|cmn-tw|zh-hant-tw)$/.test(normLang)) score += 1000;
  else if (/^(zh-hant|cmn-hant)/.test(normLang)) score += 720;
  else if (/^(zh-cn|cmn-hans|cmn|zh)/.test(normLang)) score += 300;
  else if (/^(zh-hk|yue)/.test(normLang)) score += 120;
  else return -9999;

  if (/online\s*\(natural\)|\bnatural\b|\bneural\b|\bwavenet\b/.test(nameLower)) score += 260;
  if (includesAny(nameLower, EDGE_ZH_NEURAL)) score += 220;
  if (/\bsiri\b|\bpremium\b|\benhanced\b/.test(nameLower)) score += 360;
  if (includesAny(nameLower, APPLE_ZH_NATURAL)) score += 210;
  if (/\bgoogle\b/.test(nameLower)) score += 310;
  if (includesAny(nameLower, WIN_ZH_LOCAL)) score += preferLocal ? 350 : 180;
  if (NOVELTY_RE.test(nameLower)) score -= 500;
  if (preferLocal) score += voice.localService ? 500 : -450;
  return score;
}

function scoreEnVoice(voice, normLang, nameLower, preferLocal) {
  let score = 0;
  if (normLang === "en-us") score += 1000;
  else if (normLang === "en-gb") score += 920;
  else if (/^en-(au|ca|ie|nz)$/.test(normLang)) score += 820;
  else if (normLang.indexOf("en") === 0) score += 620;
  else return -9999;

  if (/online\s*\(natural\)|\bnatural\b|\bneural\b|\bwavenet\b/.test(nameLower)) score += 260;
  if (includesAny(nameLower, EDGE_EN_NEURAL)) score += 220;
  if (/\bsiri\b|\bpremium\b|\benhanced\b/.test(nameLower)) score += 360;
  if (includesAny(nameLower, APPLE_EN_NATURAL)) score += 210;
  if (/\bgoogle\b/.test(nameLower)) score += 310;
  if (includesAny(nameLower, WIN_EN_LOCAL)) score += preferLocal ? 340 : 170;
  if (NOVELTY_RE.test(nameLower)) score -= 500;
  if (preferLocal) score += voice.localService ? 500 : -450;
  return score;
}

function pickBestVoice(langGroup, forceLocal) {
  const voices = loadVoices();
  if (!voices.length) return null;
  const preferLocal = Boolean(forceLocal || (typeof navigator !== "undefined" && navigator.onLine === false));
  let best = null;
  let bestScore = -9999;
  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    const normLang = String(v.lang || "").toLowerCase().replace(/_/g, "-");
    const nameLower = String(v.name || "").toLowerCase();
    const sc = langGroup === "zh"
      ? scoreZhVoice(v, normLang, nameLower, preferLocal)
      : scoreEnVoice(v, normLang, nameLower, preferLocal);
    if (sc > bestScore) {
      bestScore = sc;
      best = v;
    }
  }
  if (!best && preferLocal) {
    return pickBestVoice(langGroup, false);
  }
  return bestScore > -9000 ? best : null;
}

function formatVoiceName(voice) {
  if (!voice || !voice.name) return "";
  return String(voice.name)
    .replace(/^(Microsoft|Google)\s+/i, "")
    .replace(/\s*\(Natural\)\s*/i, " ")
    .replace(/\s+Online$/i, "")
    .trim();
}

export function getBestVoiceInfo(langGroup) {
  const voice = pickBestVoice(langGroup, false);
  return { voice, label: formatVoiceName(voice) };
}

export function sanitizeForTts(rawText, langGroup, isHeading) {
  let s = String(rawText == null ? "" : rawText);
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1");
  s = s.replace(/`([^`\n]+)`/g, "$1");
  s = s.replace(/^\s*#{1,6}\s*/gm, "");
  s = s.replace(/^\s*>\s*/gm, "");
  s = s.replace(/^\s*-\s+/gm, "");
  s = s.replace(/\*\*|\*/g, "");
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "");
  s = s.replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (isHeading && !/[。！？!?；;…\.]$/.test(s)) {
    s += langGroup === "zh" ? "。" : ".";
  }
  return s;
}

function splitOversizedSegment(seg, maxLen) {
  const out = [];
  let rest = seg.trim();
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(" ", maxLen);
    if (cut < Math.floor(maxLen * 0.45)) cut = maxLen;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function chunkText(text, maxChars = MAX_TTS_CHUNK_LEN) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const primaryParts = cleaned.match(/[^。！？!?\.]+[。！？!?\.]*[\x22\x27”’）\)]*\s*/g) || [cleaned];
  const chunks = [];
  let buf = "";

  function pushPiece(piece) {
    if (!piece) return;
    if (piece.length > maxChars) {
      if (buf) { chunks.push(buf.trim()); buf = ""; }
      const subParts = piece.match(/[^；;，,、：:]+[；;，,、：:]*\s*/g) || [piece];
      for (let k = 0; k < subParts.length; k++) {
        const sp = subParts[k].trim();
        if (!sp) continue;
        if (sp.length > maxChars) {
          if (buf) { chunks.push(buf.trim()); buf = ""; }
          const forced = splitOversizedSegment(sp, maxChars);
          for (let f = 0; f < forced.length; f++) chunks.push(forced[f]);
        } else if ((buf + (buf ? " " : "") + sp).length > maxChars) {
          chunks.push(buf.trim());
          buf = sp;
        } else {
          buf = buf ? (buf + " " + sp) : sp;
        }
      }
      return;
    }
    if ((buf + (buf ? " " : "") + piece).length > maxChars) {
      if (buf) chunks.push(buf.trim());
      buf = piece;
    } else {
      buf = buf ? (buf + " " + piece) : piece;
    }
  }

  for (let i = 0; i < primaryParts.length; i++) {
    pushPiece(primaryParts[i].trim());
  }
  if (buf) chunks.push(buf.trim());
  return chunks;
}

async function acquireWakeLock() {
  if (ttsState.wakeLock) return;
  try {
    if (navigator.wakeLock && typeof navigator.wakeLock.request === "function") {
      const lock = await navigator.wakeLock.request("screen");
      if (ttsState.status === "speaking") {
        ttsState.wakeLock = lock;
        lock.addEventListener("release", () => {
          if (ttsState.wakeLock === lock) ttsState.wakeLock = null;
        });
      } else {
        await lock.release();
      }
    }
  } catch (_err) {}
}

function releaseWakeLock() {
  const lock = ttsState.wakeLock;
  ttsState.wakeLock = null;
  if (lock) {
    try { lock.release().catch(() => {}); } catch (_err) {}
  }
}

function emitState(status, extra) {
  ttsState.status = status;
  if (ttsState.callbacks && typeof ttsState.callbacks.onStateChange === "function") {
    ttsState.callbacks.onStateChange(status, ttsState.sessionId, extra || {});
  }
}

function cancelNativeSpeech() {
  if (!isTtsSupported) return;
  try { window.speechSynthesis.cancel(); } catch (_err) {}
}

function speakCurrentChunk(forceLocal) {
  const myRun = ttsState.runId;
  if (ttsState.status !== "speaking") return;
  if (ttsState.chunkIndex >= ttsState.chunks.length) {
    ttsState.currentUtterance = null;
    releaseWakeLock();
    const endedCb = ttsState.callbacks;
    emitState("idle", { reason: "complete" });
    ttsState.sessionId = null;
    ttsState.callbacks = null;
    if (endedCb && typeof endedCb.onComplete === "function") endedCb.onComplete();
    return;
  }

  const chunk = ttsState.chunks[ttsState.chunkIndex];
  const utter = new SpeechSynthesisUtterance(chunk.text);
  const voice = pickBestVoice(chunk.lang, forceLocal);
  utter.lang = voice ? voice.lang : (chunk.lang === "zh" ? "zh-TW" : "en-US");
  utter.rate = ttsState.rate;
  if (voice) utter.voice = voice;

  ttsState.currentUtterance = utter;
  if (ttsState.callbacks && typeof ttsState.callbacks.onChunkStart === "function") {
    ttsState.callbacks.onChunkStart(chunk, ttsState.chunkIndex, ttsState.chunks.length, formatVoiceName(voice));
  }

  utter.onend = () => {
    if (myRun !== ttsState.runId) return;
    ttsState.currentUtterance = null;
    ttsState.retriedLocal = false;
    ttsState.chunkIndex++;
    speakCurrentChunk(false);
  };

  utter.onerror = (ev) => {
    if (myRun !== ttsState.runId) return;
    const errCode = ev && ev.error ? String(ev.error).toLowerCase() : "";
    if (IGNORED_ERRORS.has(errCode)) return;
    if (!ttsState.retriedLocal && voice && voice.localService === false) {
      ttsState.retriedLocal = true;
      cancelNativeSpeech();
      speakCurrentChunk(true);
      return;
    }
    const errCb = ttsState.callbacks;
    ttsEngine.stop();
    if (errCb && typeof errCb.onError === "function") {
      errCb.onError(errCode || "unknown");
    }
  };

  try {
    window.speechSynthesis.speak(utter);
  } catch (_err) {
    const errCb = ttsState.callbacks;
    ttsEngine.stop();
    if (errCb && typeof errCb.onError === "function") errCb.onError("speak_failed");
  }
}

function allowAction() {
  const now = Date.now();
  if (now - ttsState.lastActionAt < DEBOUNCE_MS) return false;
  ttsState.lastActionAt = now;
  return true;
}

export const ttsEngine = {
  getSession() {
    return { sessionId: ttsState.sessionId, status: ttsState.status };
  },
  setRate(rate) {
    const num = parseFloat(rate);
    ttsState.rate = isNaN(num) ? 0.95 : Math.max(0.6, Math.min(1.6, num));
  },
  playQueue({ sessionId, items, rate, callbacks }) {
    if (!isTtsSupported || !allowAction()) return false;
    const flat = [];
    for (let i = 0; i < (items || []).length; i++) {
      const it = items[i];
      const parts = chunkText(it.text, MAX_TTS_CHUNK_LEN);
      for (let j = 0; j < parts.length; j++) {
        flat.push({ text: parts[j], lang: it.lang || "en", meta: it.meta || {} });
      }
    }
    if (!flat.length) return false;
    this.stop(true);
    ttsState.sessionId = sessionId;
    ttsState.chunks = flat;
    ttsState.chunkIndex = 0;
    ttsState.retriedLocal = false;
    ttsState.callbacks = callbacks || null;
    this.setRate(rate);
    emitState("speaking", { reason: "start" });
    acquireWakeLock();
    speakCurrentChunk(false);
    return true;
  },
  pause() {
    if (!isTtsSupported || ttsState.status !== "speaking" || !allowAction()) return;
    ttsState.runId++;
    cancelNativeSpeech();
    ttsState.currentUtterance = null;
    releaseWakeLock();
    emitState("paused", { reason: "pause" });
  },
  resume() {
    if (!isTtsSupported || ttsState.status !== "paused" || !allowAction()) return;
    ttsState.runId++;
    emitState("speaking", { reason: "resume" });
    acquireWakeLock();
    speakCurrentChunk(false);
  },
  stop(silent) {
    ttsState.runId++;
    cancelNativeSpeech();
    ttsState.currentUtterance = null;
    ttsState.retriedLocal = false;
    releaseWakeLock();
    const prevCb = ttsState.callbacks;
    const prevSession = ttsState.sessionId;
    ttsState.status = "idle";
    ttsState.chunks = [];
    ttsState.chunkIndex = 0;
    ttsState.sessionId = null;
    ttsState.callbacks = null;
    if (!silent && prevCb && typeof prevCb.onStateChange === "function") {
      prevCb.onStateChange("idle", prevSession, { reason: "stop" });
    }
  }
};

if (isTtsSupported) {
  loadVoices();
  if (typeof window.speechSynthesis.addEventListener === "function") {
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
  } else {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ttsState.status === "speaking") {
      acquireWakeLock();
    }
  });
  window.addEventListener("pagehide", () => ttsEngine.stop(true));
}
