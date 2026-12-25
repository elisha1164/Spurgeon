import {
  debounce,
  esc,
  formatInlineMd,
  lsGet,
  lsSet,
  pChipHtml,
  pChipsHtml,
  requestPersistentStorage,
  safeHttpUrl
} from "./utils.js";

function buildBodySpanMap(paras) {
  const map = {};
  let running = 0;
  for (let i = 0; i < paras.length; i++) {
    const para = paras[i];
    if (para.kind === "body") {
      const pw = para.enWords || 0;
      map[para.id] = { start: running, end: running + pw };
      running += pw;
    }
  }
  return { map, total: running };
}

function mergeSpans(rawSpans) {
  rawSpans.sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));
  const merged = [];
  for (let i = 0; i < rawSpans.length; i++) {
    const cur = rawSpans[i];
    if (!merged.length) {
      merged.push({ start: cur.start, end: cur.end });
      continue;
    }
    const last = merged[merged.length - 1];
    if (cur.start <= last.end) {
      if (cur.end > last.end) last.end = cur.end;
    } else {
      merged.push({ start: cur.start, end: cur.end });
    }
  }
  return merged;
}

function buildOutlineItemHtml(it, paraMap, paraSpanMap, bodyWords) {
  const pids = it.paragraphs || [];
  const seen = {};
  let wCount = 0;
  const rawSpans = [];
  for (let j = 0; j < pids.length; j++) {
    const pid = pids[j];
    if (!pid || seen[pid]) continue;
    seen[pid] = true;
    if (paraMap[pid]) wCount += (paraMap[pid].enWords || 0);
    if (paraSpanMap[pid]) rawSpans.push({ start: paraSpanMap[pid].start, end: paraSpanMap[pid].end });
  }
  const merged = mergeSpans(rawSpans);
  let fillsHtml = "";
  const rangeLabels = [];
  for (let m = 0; m < merged.length; m++) {
    const seg = merged[m];
    const leftPct = Math.max(0, Math.min(100, (seg.start / bodyWords) * 100));
    const endPct = Math.max(leftPct, Math.min(100, (seg.end / bodyWords) * 100));
    const widthPct = endPct - leftPct;
    if (widthPct > 0) {
      fillsHtml += '<div class="share-fill" style="left:' + leftPct.toFixed(2) + "%;width:" + widthPct.toFixed(2) + '%;"></div>';
      rangeLabels.push((Math.round(leftPct * 10) / 10) + "%\u2013" + (Math.round(endPct * 10) / 10) + "%");
    }
  }
  const pct = Math.min(100, Math.round((wCount / bodyWords) * 1000) / 10);
  const lvlClass = it.level === 2 ? "lvl-2" : "lvl-1";
  const trackTitle = rangeLabels.length ? (' title="位於正文 ' + esc(rangeLabels.join("、")) + '"') : "";
  let html = '<div class="outline-item ' + lvlClass + '"><div class="outline-top"><div>';
  html += '<span class="pill accent" style="margin-right:6px;">' + esc(it.role || "") + "</span>";
  if (it.sharedParagraph) html += '<span class="pill warn" style="margin-right:6px;">共用段</span>';
  html += '<span class="outline-title">' + esc(it.labelZh || "") + "</span>";
  if (it.labelEn) html += '<div class="outline-title-en">' + esc(it.labelEn) + "</div>";
  html += "</div><div>" + pChipsHtml(pids) + "</div></div>";
  if (it.summaryZh) html += '<p class="outline-summary">' + esc(it.summaryZh) + "</p>";
  if (it.highlightQuoteEn) html += '<div class="outline-quote">“' + esc(it.highlightQuoteEn) + '”</div>';
  html += '<div class="share-bar-row"><div class="share-track"' + trackTitle + ">" + fillsHtml + "</div>";
  html += it.sharedParagraph
    ? ('<span class="share-label">共用段落約 ' + wCount + " 英文詞（未重複計入比例）</span>")
    : ('<span class="share-label">' + wCount + " 英文詞（佔正文 " + pct + "%）</span>");
  return html + "</div></div>";
}

export function renderHero(meta, stats, paras) {
  const parts = [];
  if (meta.sermonNumber) parts.push("No. " + esc(meta.sermonNumber));
  if (meta.weekKey) parts.push("週次 " + esc(meta.weekKey));
  if (meta.sermonTypeZh) parts.push(esc(meta.sermonTypeZh));
  let html = parts.length ? ('<div class="hero-meta-line">' + parts.join(" &middot; ") + "</div>") : "";
  html += '<h1 class="hero-title-zh">' + esc(meta.titleZh || "") + "</h1>";
  html += '<div class="hero-title-en">' + esc(meta.titleEn || "") + "</div>";
  html += '<div class="section-sub">' + esc(meta.dateInfoZh || "");
  const safeUrl = safeHttpUrl(meta.url);
  if (safeUrl) html += ' &middot; <a href="' + esc(safeUrl) + '" target="_blank" rel="noopener noreferrer">原文 &nearr;</a>';
  html += "</div>";
  const themes = meta.themesZh || [];
  if (themes.length) {
    html += '<div class="hero-themes">' + themes.map((t) => "<span>#" + esc(t) + "</span>").join("") + "</div>";
  }
  html += '<div class="scripture-box"><div style="font-weight:700;margin-bottom:6px;">主題經文：' + esc(meta.scriptureRefZh || "") + " / " + esc(meta.scriptureRefEn || "") + "</div>";
  if (meta.scriptureTextEn) html += '<p class="scripture-en">“' + esc(meta.scriptureTextEn) + '”</p>';
  if (meta.scriptureTextZh) html += '<p class="scripture-zh">' + esc(meta.scriptureTextZh) + "</p>";
  if (meta.scriptureNoteZh) html += '<p class="scripture-note">經文提示：' + esc(meta.scriptureNoteZh) + "</p>";
  html += '</div><div class="stats-grid">';
  html += '<div class="stat-box"><div class="stat-val">' + esc(stats.bodyEnWords || 0) + '</div><div class="stat-lbl">正文英文詞數 (含標題共 ' + esc(stats.totalEnWords || 0) + ")</div></div>";
  html += '<div class="stat-box"><div class="stat-val">' + esc(stats.bodyZhChars || 0) + '</div><div class="stat-lbl">正文中文總字數</div></div>';
  html += '<div class="stat-box"><div class="stat-val">' + esc(stats.estMinutesMin || 0) + "–" + esc(stats.estMinutesMax || 0) + ' 分</div><div class="stat-lbl">英文講台預估時長 (120–140 WPM)</div></div>';
  html += '<div class="stat-box"><div class="stat-val">' + esc(stats.totalRows || paras.length) + ' 段</div><div class="stat-lbl">原文分段數 (P01–P' + esc(String(paras.length).padStart(2, "0")) + ")</div></div></div>";
  html += '<div class="big-idea-grid"><div class="big-idea-card"><h3>核心命題 Big Idea（中文）</h3><p>' + esc(meta.bigIdeaZh || "") + "</p></div>";
  html += '<div class="big-idea-card"><h3>核心命題 Big Idea（現代講台英文）</h3><p>' + esc(meta.bigIdeaEnModern || "") + "</p></div></div>";
  document.getElementById("heroCard").innerHTML = html;
}

export function renderOutline(study, stats, paras, paraMap) {
  const items = study.outline || [];
  const spanInfo = buildBodySpanMap(paras);
  const bodyWords = spanInfo.total > 0 ? spanInfo.total : (stats.bodyEnWords || 1);
  let html = '<div class="section-head"><h2>一、講章結構藍圖與篇幅佔比</h2><span class="section-sub">色條對應區段在正文中的累積位置，點擊 Pxx &nearr; 可跳轉原文段落</span></div><div class="outline-list">';
  for (let i = 0; i < items.length; i++) {
    html += buildOutlineItemHtml(items[i], paraMap, spanInfo.map, bodyWords);
  }
  document.getElementById("outlineCard").innerHTML = html + "</div>";
}

export function renderExegesis(study) {
  const ex = study.exegesis || {};
  const strengths = ex.strengths || [];
  const cautions = ex.cautions || [];
  let html = '<div class="section-head"><h2>二、解經與神學評析</h2><span class="section-sub">辨識講章推進脈絡、值得效法與宜謹慎之處</span></div>';
  html += '<div style="margin-bottom:14px;"><p><strong>講道類型與釋經進路：</strong>' + esc(ex.typeAnalysisZh || "") + "</p>";
  html += "<p><strong>接回基督與福音轉折：</strong>" + esc(ex.christCenteredMoveZh || "") + "</p></div>";
  html += '<div class="two-col"><div class="subcard strengths"><h3>可借鏡（值得效法的講道手法）</h3>';
  for (let i = 0; i < strengths.length; i++) {
    html += '<div class="point-item"><strong>' + esc(strengths[i].titleZh || "") + "</strong> " + pChipsHtml(strengths[i].paragraphs) + '<p style="margin:6px 0 0;">' + esc(strengths[i].detailZh || "") + "</p></div>";
  }
  html += '</div><div class="subcard cautions"><h3>宜謹慎（時代處境與釋經邊界）</h3>';
  for (let j = 0; j < cautions.length; j++) {
    html += '<div class="point-item"><strong>' + esc(cautions[j].titleZh || "") + "</strong> " + pChipsHtml(cautions[j].paragraphs) + '<p style="margin:6px 0 0;">' + esc(cautions[j].detailZh || "") + "</p></div>";
  }
  document.getElementById("exegesisCard").innerHTML = html + "</div></div>";
}

export function renderIllustrationsAndEngagement(study) {
  const ill = study.illustrations || [];
  let iHtml = '<div class="section-head"><h2>三、例證、意象與轉場拆解</h2><span class="section-sub">觀察司布真如何從故事切入並拉回真理</span></div>';
  iHtml += '<div class="table-wrap"><table><thead><tr><th>類型與例證</th><th>段落</th><th>切入與鋪陳方式</th><th>拉回真理的轉折原句</th></tr></thead><tbody>';
  for (let i = 0; i < ill.length; i++) {
    const r = ill[i];
    iHtml += '<tr><td><span class="pill gold" style="margin-bottom:4px;">' + esc(r.categoryZh || "") + "</span><br><strong>" + esc(r.titleZh || "") + "</strong></td>";
    iHtml += "<td>" + pChipHtml(r.paragraph) + "</td><td>" + esc(r.entryAndDevelopmentZh || "") + "</td>";
    iHtml += '<td><div class="prose-en" style="font-size:0.92rem;font-style:italic;">“' + esc(r.pivotQuoteEn || "") + '”</div><div style="color:var(--muted);font-size:0.86rem;margin-top:4px;">' + esc(r.pivotQuoteZh || "") + "</div></td></tr>";
  }
  document.getElementById("illustrationsCard").innerHTML = iHtml + "</tbody></table></div>";

  const eng = study.audienceEngagement || [];
  let eHtml = '<div class="section-head"><h2>聽眾互動與牧養張力手法</h2><span class="section-sub">設問、反詰、牧者同理與呼召張力</span></div>';
  eHtml += '<div class="table-wrap"><table><thead><tr><th>修辭／牧養手法</th><th>段落</th><th>原文示範</th><th>功能解析</th></tr></thead><tbody>';
  for (let j = 0; j < eng.length; j++) {
    const e = eng[j];
    eHtml += '<tr><td><span class="pill accent">' + esc(e.techniqueZh || "") + "</span></td><td>" + pChipHtml(e.paragraph) + "</td>";
    eHtml += '<td class="prose-en" style="font-size:0.92rem;font-style:italic;">“' + esc(e.quoteEn || "") + '”</td><td>' + esc(e.analysisZh || "") + "</td></tr>";
  }
  document.getElementById("engagementCard").innerHTML = eHtml + "</tbody></table></div>";
}

export function renderReflections(study, slug) {
  const qs = study.reflectionQuestions || [];
  let html = '<div class="section-head"><h2>四、今日講台改編思考題（可儲存筆記）</h2><span class="section-sub">筆記自動儲存在這台裝置中</span></div>';
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    const noteKey = "spurgeon_notes_" + slug + "_" + i;
    html += '<div class="subcard" style="margin-bottom:12px;"><span class="pill gold" style="margin-bottom:6px;">' + esc(q.focusZh || "") + "</span>";
    html += '<div style="font-weight:700;margin-top:4px;">' + esc((i + 1) + ". " + (q.questionZh || "")) + "</div>";
    html += '<textarea data-note-key="' + esc(noteKey) + '" placeholder="在此記下你的現代講台改編構想...">' + esc(lsGet(noteKey, "")) + "</textarea></div>";
  }
  const card = document.getElementById("reflectionCard");
  card.innerHTML = html;

  const pendingNotes = {};
  const flushNotes = () => {
    const keys = Object.keys(pendingNotes);
    for (let k = 0; k < keys.length; k++) {
      lsSet(keys[k], pendingNotes[keys[k]]);
      delete pendingNotes[keys[k]];
    }
    if (keys.length) requestPersistentStorage();
  };
  const debouncedFlush = debounce(flushNotes, 300);
  const tas = card.querySelectorAll("textarea[data-note-key]");
  for (let j = 0; j < tas.length; j++) {
    tas[j].addEventListener("input", function () {
      pendingNotes[this.getAttribute("data-note-key")] = this.value;
      debouncedFlush();
    });
    tas[j].addEventListener("blur", flushNotes);
  }
  window.addEventListener("pagehide", flushNotes);
}

export function renderAntiArchaism(study) {
  let filter = "all";
  const card = document.getElementById("antiArchaismCard");
  function draw() {
    const rawItems = study.antiArchaism || [];
    const rankMap = { replace: 0, adapt: 1, "read-only": 2 };
    const sorted = rawItems.map((item, origIdx) => ({ item, origIdx }));
    const replaceCount = rawItems.filter((x) => x.action === "replace").length;
    sorted.sort((a, b) => {
      const ra = Object.prototype.hasOwnProperty.call(rankMap, a.item.action) ? rankMap[a.item.action] : 9;
      const rb = Object.prototype.hasOwnProperty.call(rankMap, b.item.action) ? rankMap[b.item.action] : 9;
      return ra !== rb ? ra - rb : a.origIdx - b.origIdx;
    });
    let html = '<div class="section-head"><h2>五、古英語 &rarr; 現代講台用語濾網</h2><span class="section-sub">依「必須替換」優先排序，避免誤用過時 KJV 詞彙</span></div>';
    html += '<div class="filter-bar"><div class="seg-control" role="group" aria-label="古英語篩選">';
    html += '<button type="button" class="' + (filter === "all" ? "active" : "") + '" data-arch-filter="all">全部 (' + rawItems.length + ")</button>";
    html += '<button type="button" class="' + (filter === "replace" ? "active" : "") + '" data-arch-filter="replace">只看必須替換 (' + replaceCount + ")</button></div></div>";
    html += '<div class="table-wrap"><table><thead><tr><th>原文段落</th><th>建議現代講台說法</th><th>處理建議</th><th>說明</th></tr></thead><tbody>';
    let shown = 0;
    for (let i = 0; i < sorted.length; i++) {
      const it = sorted[i].item;
      if (filter === "replace" && it.action !== "replace") continue;
      shown++;
      const badgeClass = it.action === "replace" ? "warn" : (it.action === "adapt" ? "gold" : "ok");
      html += '<tr><td class="prose-en" style="font-size:0.94rem;"><strong>' + esc(it.archaicEn || "") + "</strong><br>" + pChipHtml(it.paragraph) + "</td>";
      html += '<td class="prose-en" style="font-size:0.94rem;">' + esc(it.modernEn || "") + "</td>";
      html += '<td><span class="pill ' + badgeClass + '">' + esc(it.actionLabelZh || it.action || "") + "</span></td><td>" + esc(it.noteZh || "") + "</td></tr>";
    }
    if (!shown) html += '<tr><td colspan="4" style="text-align:center;color:var(--muted);">沒有符合篩選條件的詞條。</td></tr>';
    card.innerHTML = html + "</tbody></table></div>";
    const btns = card.querySelectorAll("[data-arch-filter]");
    for (let b = 0; b < btns.length; b++) {
      btns[b].addEventListener("click", function () {
        filter = this.getAttribute("data-arch-filter");
        draw();
      });
    }
  }
  draw();
}

export function renderPatterns(study) {
  const list = study.sentencePatterns || [];
  let html = '<div class="section-head"><h2>六、可遷移英文講台句型庫</h2><span class="section-sub">區分司布真原文與現代講台訓練改寫句</span></div>';
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    html += '<div class="pattern-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">';
    html += '<span class="pill accent">' + esc(p.functionZh || "") + "</span>" + pChipHtml(p.paragraph) + "</div>";
    html += '<div class="pattern-orig"><span class="section-sub">司布真原句：</span>' + formatInlineMd(esc(p.originalEn || "")) + "</div>";
    html += '<div class="pattern-template"><strong>句型骨架：</strong>' + esc(p.templateEn || "") + "</div>";
    html += '<div class="training-demo"><span class="pill gold" style="margin-bottom:6px;">訓練示範句（非司布真原文）</span>';
    html += '<div class="prose-en" style="margin-top:4px;">' + esc(p.modernExampleEn || "") + '</div><div style="color:var(--muted);margin-top:4px;">' + esc(p.modernExampleZh || "") + "</div></div>";
    if (p.tipZh) html += '<div class="section-sub" style="margin-top:6px;">口說提示：' + esc(p.tipZh) + "</div>";
    html += "</div>";
  }
  document.getElementById("patternsCard").innerHTML = html;
}

export function renderVocabularyAndScripture(study) {
  const vocs = study.vocabulary || [];
  let vHtml = '<div class="section-head"><h2>七、神學關鍵詞與白話講台釋義</h2><span class="section-sub">訓練用淺白英文向會眾與慕道友解釋核心教義</span></div><div class="vocab-grid">';
  for (let i = 0; i < vocs.length; i++) {
    const v = vocs[i];
    vHtml += '<div class="vocab-card"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><div>';
    vHtml += '<strong style="font-size:1.08rem;color:var(--accent);">' + esc(v.termEn || "") + '</strong> <span style="font-weight:700;">' + esc(v.termZh || "") + "</span>";
    if (v.ipaOrStress) vHtml += '<div class="section-sub" style="font-family:var(--font-mono);">' + esc(v.ipaOrStress) + "</div>";
    vHtml += "</div><div>" + pChipsHtml(v.paragraphs) + "</div></div>";
    if (v.collocations && v.collocations.length) {
      vHtml += '<div class="colloc-list">' + v.collocations.map((c) => '<span class="colloc-pill">' + esc(c) + "</span>").join("") + "</div>";
    }
    vHtml += '<p style="margin:8px 0 4px;"><strong>白話講台英文定義：</strong><span class="prose-en" style="font-size:0.94rem;">' + esc(v.plainEnglishDef || "") + "</span></p>";
    if (v.usageNoteZh) vHtml += '<p class="section-sub" style="margin:4px 0 0;">' + esc(v.usageNoteZh) + "</p>";
    vHtml += "</div>";
  }
  document.getElementById("vocabularyCard").innerHTML = vHtml + "</div>";

  const refs = study.scriptureIndex || [];
  let sHtml = '<div class="section-head"><h2>經文與詩歌引用索引</h2><span class="section-sub">中文經文嚴格核對《和合本2010》，英文僅列本篇講道原句</span></div>';
  sHtml += '<div class="table-wrap"><table><thead><tr><th>出處</th><th>性質</th><th>段落</th><th>和合本 2010</th><th>講道原句與說明</th></tr></thead><tbody>';
  for (let j = 0; j < refs.length; j++) {
    const r = refs[j];
    const kindClass = r.kind === "明引" ? "accent" : (r.kind === "暗引" ? "gold" : "ok");
    const rcuvDisplay = (r.rcuvZh && r.rcuvZh.trim() !== "") ? esc(r.rcuvZh) : '<span style="color:var(--muted);">—</span>';
    sHtml += "<tr><td><strong>" + esc(r.refZh || "") + '</strong><br><span class="section-sub">' + esc(r.refEn || "") + "</span></td>";
    sHtml += '<td><span class="pill ' + kindClass + '">' + esc(r.kind || "") + "</span></td><td>" + pChipsHtml(r.paragraphs) + "</td>";
    sHtml += '<td class="prose-zh" style="font-size:0.92rem;">' + rcuvDisplay + '</td><td><div class="prose-en" style="font-size:0.92rem;font-style:italic;">' + (r.spurgeonExcerptEn ? ("“" + esc(r.spurgeonExcerptEn) + "”") : "—") + "</div>";
    if (r.noteZh) sHtml += '<div class="section-sub" style="margin-top:4px;">' + esc(r.noteZh) + "</div>";
    sHtml += "</td></tr>";
  }
  document.getElementById("scriptureIndexCard").innerHTML = sHtml + "</tbody></table></div>";
}
