import {
  esc,
  lsGet,
  lsSet,
  pChipHtml,
  renderPacedText,
  requestPersistentStorage
} from "./utils.js";
import { getBestVoiceInfo, isTtsSupported, sanitizeForTts, ttsEngine } from "./tts.js";
import { launchTimerWithSeconds } from "./study-timer.js";

function buildDrillStepPanels(d, did, curStep) {
  const tags = d.rhetoricTags || [];
  const cues = d.backTranslationCues || [];
  let html = '<div class="drill-step-panel' + (curStep === "a" ? " active" : "") + '" data-step-panel="a">';
  html += '<h4>原文修辭標註版（司布真原句）</h4><div class="prose-en">' + esc(d.originalMarkedEn || "") + "</div>";
  if (tags.length) {
    html += '<div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">';
    for (let t = 0; t < tags.length; t++) {
      html += '<div style="font-size:0.88rem;background:var(--soft);padding:6px 10px;border-radius:8px;">';
      html += '<span class="pill gold" style="margin-right:6px;">' + esc(tags[t].deviceZh || tags[t].deviceEn || "") + "</span>";
      html += '<em>“' + esc(tags[t].excerptEn || "") + '”</em> &mdash; ' + esc(tags[t].effectZh || "") + "</div>";
    }
    html += "</div>";
  }
  html += '</div><div class="drill-step-panel' + (curStep === "b" ? " active" : "") + '" data-step-panel="b">';
  html += "<h4>現代化口說節奏版（演練講稿，非司布真原文）</h4>";
  html += '<div class="section-sub" style="margin-bottom:8px;">記號說明：<span class="pause-short">/</span> 短換氣　<span class="pause-long">//</span> 強調停頓　<strong class="stress">粗底線</strong> 句中重音</div>';
  html += '<div class="prose-en">' + renderPacedText(d.modernPacedEn || "") + '</div><div class="tts-bar">';
  if (isTtsSupported) {
    const voiceInfo = getBestVoiceInfo("en");
    const statusIdle = voiceInfo.label ? ("待命 · " + voiceInfo.label) : "待命（朗讀現代口說版英文）";
    html += '<button type="button" class="ghost-btn" data-tts-toggle="' + esc(did) + '">播放</button>';
    html += '<button type="button" class="ghost-btn" data-tts-stop="' + esc(did) + '" style="display:none;">停止</button>';
    html += '<label style="font-size:0.86rem;">語速 <select data-tts-rate="' + esc(did) + '"><option value="0.75">0.75x</option><option value="0.9" selected>0.9x</option><option value="1">1.0x</option><option value="1.15">1.15x</option></select></label>';
    html += '<span class="tts-status" data-tts-status="' + esc(did) + '">' + esc(statusIdle) + "</span>";
  } else {
    html += '<button type="button" disabled>語音不可用</button><span class="tts-status">此瀏覽器不支援語音朗讀，請直接依節奏記號開口跟讀。</span>';
  }
  html += '</div></div><div class="drill-step-panel' + (curStep === "c" ? " active" : "") + '" data-step-panel="c">';
  html += "<h4>中 &rarr; 英回譯提示卡（看意群與骨架詞開口講）</h4>";
  for (let c = 0; c < cues.length; c++) {
    html += '<div class="cue-row"><div><strong>' + esc((c + 1) + ". " + (cues[c].zhCue || "")) + '</strong></div><div class="colloc-list" style="margin-top:4px;">';
    html += (cues[c].keywordsEn || []).map((kw) => '<span class="colloc-pill">' + esc(kw) + "</span>").join("") + "</div></div>";
  }
  html += '<details style="margin-top:10px;background:var(--soft);padding:8px 12px;border-radius:8px;">';
  html += '<summary style="cursor:pointer;font-weight:600;">展開對照現代口說純英文答案</summary>';
  return html + '<p class="prose-en" style="margin:8px 0 0;">' + esc(d.modernPlainEn || "") + "</p></details></div>";
}

function buildDrillCardHtml(d, idx, curStep) {
  const did = d.id || ("D" + (idx + 1));
  let html = '<div class="drill-card" data-drill-card="' + esc(did) + '"><div class="drill-head"><div>';
  html += '<span class="pill accent" style="margin-right:6px;">' + esc(did) + " · " + esc(d.slotZh || "") + "</span>";
  html += '<strong style="font-size:1.08rem;">' + esc(d.titleZh || "") + "</strong> " + pChipHtml(d.paragraph) + "</div>";
  html += '<button type="button" class="ghost-btn" data-launch-timer="' + esc(d.targetSeconds || 60) + '" data-timer-label="' + esc((d.slotZh || did) + " 試講") + '">計時 ' + esc(d.targetSeconds || 60) + " 秒</button></div>";
  html += '<div class="seg-control drill-step-nav" role="tablist" aria-label="演練步驟">';
  html += '<button type="button" role="tab" aria-selected="' + (curStep === "a" ? "true" : "false") + '" data-drill-step="a">1. 看修辭</button>';
  html += '<button type="button" role="tab" aria-selected="' + (curStep === "b" ? "true" : "false") + '" data-drill-step="b">2. 跟讀節奏</button>';
  html += '<button type="button" role="tab" aria-selected="' + (curStep === "c" ? "true" : "false") + '" data-drill-step="c">3. 遮字回譯</button></div>';
  return html + buildDrillStepPanels(d, did, curStep) + "</div>";
}

function syncDrillTtsUi(card) {
  const ses = ttsEngine.getSession();
  const toggleBtns = card.querySelectorAll("[data-tts-toggle]");
  for (let i = 0; i < toggleBtns.length; i++) {
    const id = toggleBtns[i].getAttribute("data-tts-toggle");
    const isMine = ses.sessionId === ("drill:" + id) && ses.status !== "idle";
    toggleBtns[i].textContent = isMine ? (ses.status === "paused" ? "繼續" : "暫停") : "播放";
  }
  const stopBtns = card.querySelectorAll("[data-tts-stop]");
  for (let j = 0; j < stopBtns.length; j++) {
    const id = stopBtns[j].getAttribute("data-tts-stop");
    const show = ses.sessionId === ("drill:" + id) && ses.status !== "idle";
    stopBtns[j].style.display = show ? "inline-flex" : "none";
  }
}

function findDrillById(drills, id) {
  for (let x = 0; x < drills.length; x++) {
    if ((drills[x].id || ("D" + (x + 1))) === id) return drills[x];
  }
  return null;
}

function startDrillTts(rootCard, drills, drillCard, id) {
  const drillObj = findDrillById(drills, id);
  if (!drillObj) return;
  const text = sanitizeForTts(drillObj.modernPlainEn || "", "en", false);
  const rateEl = drillCard.querySelector("[data-tts-rate]");
  const statusEl = drillCard.querySelector("[data-tts-status]");
  const rate = rateEl ? parseFloat(rateEl.value) : 0.9;
  ttsEngine.playQueue({
    sessionId: "drill:" + id,
    items: [{ text, lang: "en", meta: { id } }],
    rate,
    callbacks: {
      onStateChange: (status, _sid, extra) => {
        syncDrillTtsUi(rootCard);
        if (status === "paused" && statusEl) statusEl.textContent = "已暫停";
        if (status === "idle" && statusEl) {
          statusEl.textContent = (extra && extra.reason === "complete") ? "朗讀完成" : "待命（朗讀現代口說版英文）";
        }
      },
      onChunkStart: (_c, idx, total, voiceLabel) => {
        if (statusEl) {
          statusEl.textContent = "朗讀中 (" + (idx + 1) + "/" + total + ")" + (voiceLabel ? " · " + voiceLabel : "");
        }
      },
      onError: () => {
        if (statusEl) statusEl.textContent = "語音播放失敗，請直接跟讀文字。";
      }
    }
  });
}

function handleDrillStepSwitch(stepBtn, drillStepMap, onLayoutChange) {
  const drillCard = stepBtn.closest(".drill-card");
  if (!drillCard) return;
  const step = stepBtn.getAttribute("data-drill-step");
  drillStepMap[drillCard.getAttribute("data-drill-card")] = step;
  drillCard.querySelectorAll("[data-drill-step]").forEach((t) => {
    t.setAttribute("aria-selected", t.getAttribute("data-drill-step") === step ? "true" : "false");
  });
  drillCard.querySelectorAll("[data-step-panel]").forEach((p) => {
    p.classList.toggle("active", p.getAttribute("data-step-panel") === step);
  });
  if (typeof onLayoutChange === "function") onLayoutChange();
}

export function renderDrills(study, onLayoutChange) {
  const drills = study.oralDrills || [];
  const card = document.getElementById("drillsCard");
  const drillStepMap = {};
  let html = '<div class="section-head"><div><h2>八、精華選段「口說演練腳本」</h2><span class="section-sub">依序切換每張卡片的三個演練步驟</span></div><button type="button" id="openFreeTimerBtn" class="ghost-btn">自由計時</button></div>';
  for (let i = 0; i < drills.length; i++) {
    const did = drills[i].id || ("D" + (i + 1));
    drillStepMap[did] = "a";
    html += buildDrillCardHtml(drills[i], i, "a");
  }
  card.innerHTML = html;

  card.addEventListener("click", (ev) => {
    const target = ev.target && ev.target.closest ? ev.target : null;
    if (!target) return;
    if (target.closest("#openFreeTimerBtn")) {
      const drawer = document.getElementById("timerDrawer");
      if (drawer) drawer.classList.add("open");
      return;
    }
    const launcher = target.closest("[data-launch-timer]");
    if (launcher) {
      launchTimerWithSeconds(
        parseInt(launcher.getAttribute("data-launch-timer"), 10) || 60,
        launcher.getAttribute("data-timer-label") || "練習計時器"
      );
      return;
    }
    const stepBtn = target.closest("[data-drill-step]");
    if (stepBtn) { handleDrillStepSwitch(stepBtn, drillStepMap, onLayoutChange); return; }
    const ttsToggle = target.closest("[data-tts-toggle]");
    if (ttsToggle && isTtsSupported) {
      const id = ttsToggle.getAttribute("data-tts-toggle");
      const ses = ttsEngine.getSession();
      if (ses.sessionId === ("drill:" + id) && ses.status === "speaking") ttsEngine.pause();
      else if (ses.sessionId === ("drill:" + id) && ses.status === "paused") ttsEngine.resume();
      else startDrillTts(card, drills, ttsToggle.closest(".drill-card"), id);
      return;
    }
    if (target.closest("[data-tts-stop]")) ttsEngine.stop();
  });

  syncDrillTtsUi(card);
}

export function renderChecklist(study, slug) {
  const list = study.weeklyChecklist || [];
  const stateKey = "spurgeon_checklist_" + slug;
  const card = document.getElementById("checklistCard");
  let checkedMap = {};
  try { checkedMap = JSON.parse(lsGet(stateKey, "{}")); } catch (_err) { checkedMap = {}; }

  function draw() {
    let doneCount = 0;
    for (let i = 0; i < list.length; i++) {
      if (checkedMap[String(i)]) doneCount++;
    }
    let html = '<div class="section-head"><h2>九、每週微練習清單</h2><span class="section-sub">進度：已完成 ' + doneCount + " / " + list.length + " 日（自動儲存於這台裝置）</span></div>";
    for (let j = 0; j < list.length; j++) {
      const item = list[j];
      const isDone = !!checkedMap[String(j)];
      html += '<label class="check-item ' + (isDone ? "done" : "") + '"><input type="checkbox" data-chk-idx="' + j + '"' + (isDone ? " checked" : "") + ">";
      html += '<div class="check-text"><span class="pill gold" style="margin-right:6px;">' + esc(item.day || "") + " · " + esc(item.minutes || 15) + " 分鐘</span>" + esc(item.taskZh || "") + "</div></label>";
    }
    card.innerHTML = html;
    card.querySelectorAll("[data-chk-idx]").forEach((inp) => {
      inp.addEventListener("change", function () {
        checkedMap[this.getAttribute("data-chk-idx")] = this.checked;
        lsSet(stateKey, JSON.stringify(checkedMap));
        requestPersistentStorage();
        draw();
      });
    });
  }
  draw();
}
