'use strict';
const engine = new MamdaniFuzzyEngine(INPUTS, OUTPUTS, FUZZY_RULES, 100);

/* =====================================================================
   4. STATE
   ===================================================================== */
const DEMO = () => ([
  { id:uid(), emoji:'🤖', name:'AI & Fuzzy Logic Final Project',  deadline:3.0,  weightage:30, progress:15, difficulty:8 },
  { id:uid(), emoji:'🧮', name:'Calculus Weekly Online Quiz',     deadline:1.0,  weightage:5,  progress:85, difficulty:3 },
  { id:uid(), emoji:'💻', name:'Software Engineering SRS Report', deadline:5.5,  weightage:20, progress:45, difficulty:6 },
  { id:uid(), emoji:'📖', name:'Elective Literature Reflection',  deadline:11.0, weightage:10, progress:20, difficulty:2 }
]);
function uid(){ return Math.random().toString(36).slice(2, 10); }
const STORE = 'studyfirst.v3';
let state = load() || { tasks: DEMO(), selectedId: null, submitted: 0 };
if (!state.selectedId && state.tasks[0]) state.selectedId = state.tasks[0].id;
let results = new Map(), ranking = [], edfRank = new Map();
let ruleFilter = 'all', inspectorFor = undefined, lastUndo = null;

function load(){ try { const s = JSON.parse(localStorage.getItem(STORE)); return s && Array.isArray(s.tasks) ? s : null; } catch(e){ return null; } }
let saveT = 0;
function save(){ clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch(e){} }, 250); }
const selTask = () => state.tasks.find(t => t.id === state.selectedId) || null;

/* =====================================================================
   5. HELPERS
   ===================================================================== */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const termOf = (vk, t) => (INPUTS[vk] || OUTPUTS[vk]).terms[t];
const tok = (vk, t) => { const d = termOf(vk, t); return `<span class="tok" style="--c:${d.c}">${esc(d.label)}</span>`; };
function hexA(hex, a){ const n = parseInt(hex.slice(1), 16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`; }
function scoreColor(v){
  const st = [[0,[15,118,110]],[30,[52,211,153]],[50,[250,204,21]],[70,[251,146,60]],[90,[244,63,94]],[100,[244,63,94]]];
  for (let i = 1; i < st.length; i++) if (v <= st[i][0]){
    const [a, ca] = st[i-1], [b, cb] = st[i], f = (v - a) / (b - a || 1);
    return ca.map((c, j) => Math.round(c + (cb[j] - c) * f));
  }
  return st[st.length-1][1];
}
const rgb = a => `rgb(${a[0]},${a[1]},${a[2]})`;
function badge(outKey, t){ const d = OUTPUTS[outKey].terms[t]; return `<span class="badge" style="color:${d.c};border-color:${hexA(d.c,.45)};background:${hexA(d.c,.1)}">${d.e} ${esc(d.label)}</span>`; }
function clauseHTML(rule, compact){
  const ifs = Object.entries(rule.if).filter(([,t]) => t != null)
    .map(([k,t]) => `${INPUTS[k].label} is ${tok(k,t)}`).join(' <span class="kw">AND</span> ');
  const th = compact
    ? `Priority ${tok('priorityScore', rule.then.priorityScore)} · ${tok('strategyMode', rule.then.strategyMode)}`
    : Object.keys(OUTPUTS).map(k => `${OUTPUTS[k].short} ${tok(k, rule.then[k])}`).join(' · ');
  return `<span class="kw">IF</span> ${ifs} <span class="kw">THEN</span> ${th}`;
}

/* HiDPI canvas prep */
function prep(cv, h){
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const w = Math.max(10, cv.clientWidth || cv.parentElement.clientWidth);
  if (cv._w !== w || cv._h !== h || cv._d !== dpr){
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.height = h + 'px'; cv._w = w; cv._h = h; cv._d = dpr;
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}
function rrect(ctx, x, y, w, h, r){
  ctx.beginPath(); ctx.moveTo(x+r, y); ctx.arcTo(x+w, y, x+w, y+h, r); ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r); ctx.arcTo(x, y, x+w, y, r); ctx.closePath();
}
const MONO = getComputedStyle(document.documentElement).getPropertyValue('--mono');

/* Collision-aware callout placement */
function layoutCallouts(ctx, items, bounds){
  const bh = 17;
  for (const it of items){
    it.bw = ctx.measureText(it.text).width + 12; it.bh = bh;
    it.bx = it.px + 9;
    if (it.bx + it.bw > bounds.r) it.bx = it.px - 9 - it.bw;
    it.bx = clamp(it.bx, bounds.l, bounds.r - it.bw);
    it.by = it.py - bh / 2;
  }
  items.sort((a, b) => a.by - b.by);
  for (let i = 0; i < items.length; i++){
    items[i].by = Math.max(items[i].by, bounds.t);
    if (i > 0 && items[i].by < items[i-1].by + bh + 3) items[i].by = items[i-1].by + bh + 3;
  }
  for (let i = items.length - 1; i >= 0; i--){
    const maxY = i === items.length - 1 ? bounds.b - bh : items[i+1].by - bh - 3;
    if (items[i].by > maxY) items[i].by = maxY;
  }
  return items;
}
function drawCallout(ctx, it, color){
  rrect(ctx, it.bx, it.by, it.bw, it.bh, 5);
  ctx.fillStyle = 'rgba(15,23,42,.94)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#f1f5f9'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(it.text, it.bx + 6, it.by + it.bh / 2 + .5);
}

/* =====================================================================
   6. COMPUTE
   ===================================================================== */
function computeAll(){
  results = new Map();
  for (const t of state.tasks) results.set(t.id, engine.evaluate(t));
  ranking = [...state.tasks].sort((a, b) => results.get(b.id).outputs.priorityScore.crisp - results.get(a.id).outputs.priorityScore.crisp);
  const edf = [...state.tasks].sort((a, b) => a.deadline - b.deadline);
  edfRank = new Map(edf.map((t, i) => [t.id, i + 1]));
}

/* =====================================================================
   7. RENDER: QUEUE, PLAN, TIP
   ===================================================================== */
const MEDALS = ['🥇','🥈','🥉'];
function renderQueue(){
  const host = $('#queue');
  const prev = {};
  host.querySelectorAll('.qi').forEach(el => prev[el.dataset.id] = el.getBoundingClientRect().top);
  if (!ranking.length){
    host.innerHTML = `<div class="empty"><div class="big">📭</div><b>Your queue is empty.</b><br>Add an assignment, or reload the demo scenarios.<br><br><button class="btn primary" data-act="add">＋ Add Assignment</button> <button class="btn" data-act="reset">↺ Reset Demo</button></div>`;
    return;
  }
  host.innerHTML = ranking.map((t, i) => {
    const r = results.get(t.id), p = r.outputs.priorityScore, d = OUTPUTS.priorityScore.terms[p.winner];
    const e = edfRank.get(t.id);
    return `<div class="qi ${t.id === state.selectedId ? 'sel' : ''} ${p.winner === 'Critical' ? 'hot' : ''}" data-id="${t.id}" tabindex="0" role="button" aria-label="Select ${esc(t.name)}">
      <div class="qi-rank">${MEDALS[i] || '#' + (i + 1)}</div>
      <div style="min-width:0">
        <div class="qi-title"><span>${esc(t.emoji || '📘')}</span><span class="qi-name">${esc(t.name)}</span></div>
        <div class="qi-meta mono">⏰ ${t.deadline.toFixed(1)}d · 🎯 ${t.weightage}% · 📈 ${t.progress}% · 🧠 ${(+t.difficulty).toFixed(1)}</div>
        <div class="qi-bar"><i style="width:${p.crisp}%;background:linear-gradient(90deg,${hexA(d.c,.5)},${d.c})"></i></div>
      </div>
      <div class="qi-side">
        <div class="qi-score mono" style="color:${d.c}">${p.crisp.toFixed(1)}</div>
        ${badge('priorityScore', p.winner)}
        <div class="qi-edf ${e !== i + 1 ? 'diff' : ''}">EDF #${e}${e !== i + 1 ? (e > i + 1 ? ' ↑' : ' ↓') : ''}</div>
      </div>
      <div class="qi-actions">
        <button class="icon-btn" data-act="edit" title="Edit">✏️ Edit</button>
        <button class="icon-btn" data-act="dup" title="Duplicate">⧉</button>
        <button class="icon-btn bad" data-act="del" title="Delete">🗑</button>
        <button class="icon-btn ok" data-act="done" title="Mark as submitted">✅ Submitted</button>
      </div>
    </div>`;
  }).join('');
  host.querySelectorAll('.qi').forEach(el => {
    const p = prev[el.dataset.id];
    if (p != null){
      const d = p - el.getBoundingClientRect().top;
      if (Math.abs(d) > 2 && el.animate) el.animate([{ transform:`translateY(${d}px)` }, { transform:'none' }], { duration:380, easing:'cubic-bezier(.2,.8,.2,1)' });
    }
  });
}

function renderPlan(){
  const host = $('#plan');
  if (!ranking.length){ host.innerHTML = `<div class="empty" style="padding:14px">Nothing scheduled. Enjoy the free time! 🎉</div>`; return; }
  const items = ranking.map(t => ({ t, h: results.get(t.id).outputs.studyBlock.crisp, c: OUTPUTS.priorityScore.terms[results.get(t.id).outputs.priorityScore.winner].c }));
  const total = items.reduce((a, b) => a + b.h, 0);
  const [lvl, col] = total <= 4 ? ['😌 Chill day', '#34d399'] : total <= 7 ? ['💪 Solid, doable day', '#facc15'] : total <= 9 ? ['😤 Heavy day, protect your sleep', '#fb923c'] : ['🥵 Overloaded: trim or delay low-ranked tasks', '#f43f5e'];
  host.innerHTML = `<div class="plan-bar">${items.map(x => `<div class="plan-seg" style="flex-basis:${x.h / total * 100}%;background:${x.c}" title="${esc(x.t.name)}: ${x.h.toFixed(1)} h">${x.h / total > .12 ? esc(x.t.emoji || '') + ' ' + x.h.toFixed(1) + 'h' : ''}</div>`).join('')}</div>
    <div class="plan-meta"><div class="plan-legend">${items.map(x => `<span><i style="background:${x.c}"></i>${esc(x.t.name.length > 22 ? x.t.name.slice(0, 21) + '…' : x.t.name)} <b class="num">${x.h.toFixed(1)}h</b></span>`).join('')}</div>
    <div class="load" style="color:${col}"><span class="num">${total.toFixed(1)} h</span> · ${lvl}</div></div>`;
}

function renderTip(){
  const el = $('#tip');
  if (!ranking.length){ el.innerHTML = `<b>Prof. Fuzzy:</b> An empty queue! Add an assignment and I'll reason about it in shades of grey, not just black and white.`; return; }
  const t = ranking[0], r = results.get(t.id).outputs;
  const st = OUTPUTS.strategyMode.terms[r.strategyMode.winner], rk = OUTPUTS.lateRisk.terms[r.lateRisk.winner];
  const edfFirst = [...edfRank.entries()].find(([, v]) => v === 1);
  const edfT = edfFirst && state.tasks.find(x => x.id === edfFirst[0]);
  let extra = '';
  if (edfT && edfT.id !== t.id) extra = ` A deadline-only planner would start <b>${esc(edfT.name)}</b>, but it's worth less or is nearly done, so fuzzy logic ranks it lower.`;
  el.innerHTML = `<b>Prof. Fuzzy:</b> Today, start with <b>${esc(t.emoji || '')} ${esc(t.name)}</b> for about <b class="num">${r.studyBlock.crisp.toFixed(1)} h</b> using ${st.e} <b>${esc(st.label)}</b> (risk: ${rk.e} ${esc(rk.label)}).${extra}`;
}

/* =====================================================================
   8. INSPECTOR (sliders built once per selection; updated in place)
   ===================================================================== */
function buildInspector(){
  const t = selTask(), host = $('#inspector');
  inspectorFor = t ? t.id : null;
  if (!t){ host.innerHTML = `<div class="empty"><div class="big">🎛️</div>Select an assignment from the queue to inspect it.</div>`; return; }
  host.innerHTML = `<div class="insp-head"><span style="font-size:20px" id="inspEmoji"></span><span class="nm" id="inspName"></span><button class="icon-btn" id="inspEdit">✏️ Rename / Edit</button></div>` +
    Object.entries(INPUTS).map(([k, v]) => `
    <div class="slider-block">
      <div class="sb-head"><span class="sb-label">${v.icon} ${v.label}</span><span class="sb-hint">${v.hint}</span><output class="sb-val mono" id="val-${k}"></output></div>
      <input type="range" id="rng-${k}" data-var="${k}" min="${v.min}" max="${v.max}" step="${v.step}" value="${t[k]}" aria-label="${v.label}">
      <div class="strip">${Object.entries(v.terms).map(([tn, d]) => `
        <div class="st" id="st-${k}-${tn}"><div class="st-top"><span class="sw" style="background:${d.c}"></span><span class="st-name">${d.label}</span><span class="st-mu mono">μ = 0.00</span></div><div class="st-bar"><i style="background:${d.c}"></i></div></div>`).join('')}
      </div>
      <canvas class="mfc" id="cv-${k}"></canvas>
    </div>`).join('');
  host.querySelectorAll('input[type=range]').forEach(inp => inp.addEventListener('input', onSlide));
  $('#inspEdit').addEventListener('click', () => openTaskModal(selTask()));
}
function onSlide(e){
  const t = selTask(); if (!t) return;
  t[e.target.dataset.var] = parseFloat(e.target.value);
  schedule(); save();
}
function updateInspector(t, r){
  $('#inspEmoji').textContent = t.emoji || '📘';
  $('#inspName').textContent = t.name;
  for (const [k, v] of Object.entries(INPUTS)){
    const rng = $('#rng-' + k);
    if (document.activeElement !== rng && parseFloat(rng.value) !== t[k]) rng.value = t[k];
    rng.style.setProperty('--pct', ((t[k] - v.min) / (v.max - v.min) * 100) + '%');
    $('#val-' + k).textContent = v.fmt(t[k]);
    for (const tn of Object.keys(v.terms)){
      const mu = r.fuzzified[k][tn], el = $(`#st-${k}-${tn}`);
      el.classList.toggle('zero', mu <= 0);
      el.querySelector('.st-mu').textContent = 'μ = ' + mu.toFixed(2);
      el.querySelector('.st-bar i').style.width = (mu * 100) + '%';
    }
    drawInputMF($('#cv-' + k), k, t[k]);
  }
}

/* =====================================================================
   9. CANVAS: INPUT MEMBERSHIP GRAPHS (120px)
   ===================================================================== */
function drawInputMF(cv, k, x){
  const V = INPUTS[k], { ctx, w, h } = prep(cv, 120);
  const P = { l:30, r:10, t:18, b:20 }, pw = w - P.l - P.r, ph = h - P.t - P.b;
  const X = v => P.l + (v - V.min) / (V.max - V.min) * pw, Y = m => P.t + (1 - m) * ph;
  ctx.fillStyle = '#090f1d'; ctx.fillRect(0, 0, w, h);
  // grid
  ctx.font = `10px ${MONO}`; ctx.textBaseline = 'middle';
  for (const m of [0, .5, 1]){
    ctx.strokeStyle = m === 0 ? 'rgba(148,163,184,.35)' : 'rgba(148,163,184,.13)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(P.l, Math.round(Y(m)) + .5); ctx.lineTo(w - P.r, Math.round(Y(m)) + .5); ctx.stroke();
    ctx.fillStyle = '#64748b'; ctx.textAlign = 'right'; ctx.fillText(m.toFixed(1), P.l - 5, Y(m));
  }
  ctx.textBaseline = 'top';
  const mid = (V.min + V.max) / 2;
  [[V.min, 'left'], [mid, 'center'], [V.max, 'right']].forEach(([v, al]) => {
    ctx.textAlign = al; ctx.fillStyle = '#64748b';
    ctx.fillText(v.toFixed(V.dec) + V.unit, X(v), h - P.b + 5);
    ctx.strokeStyle = 'rgba(148,163,184,.3)'; ctx.beginPath(); ctx.moveTo(X(v) + .5, Y(0)); ctx.lineTo(X(v) + .5, Y(0) + 3); ctx.stroke();
  });
  // curves
  const SAMPLES = 220;
  for (const [tn, d] of Object.entries(V.terms)){
    ctx.beginPath(); ctx.moveTo(X(V.min), Y(0));
    for (let i = 0; i <= SAMPLES; i++){ const v = V.min + (V.max - V.min) * i / SAMPLES; ctx.lineTo(X(v), Y(engine.membership(d, v))); }
    ctx.lineTo(X(V.max), Y(0)); ctx.closePath();
    ctx.fillStyle = hexA(d.c, .13); ctx.fill();
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES; i++){ const v = V.min + (V.max - V.min) * i / SAMPLES, yy = Y(engine.membership(d, v)); i ? ctx.lineTo(X(v), yy) : ctx.moveTo(X(v), yy); }
    ctx.strokeStyle = d.c; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    // label over peak/plateau
    const px = d.mf === 'tri' ? d.p[1] : (d.p[1] + d.p[2]) / 2;
    ctx.font = `600 10px ${getComputedStyle(document.body).fontFamily}`;
    const tw = ctx.measureText(d.label).width;
    ctx.fillStyle = d.c; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(d.label, clamp(X(px), P.l + tw / 2 + 2, w - P.r - tw / 2 - 2), Y(1) - 3);
  }
  // cursor
  const cx = X(x);
  ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(226,232,240,.75)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(cx, P.t - 4); ctx.lineTo(cx, Y(0)); ctx.stroke();
  // intersections
  const active = Object.entries(V.terms).map(([tn, d]) => ({ d, mu: engine.membership(d, x) })).filter(o => o.mu > 0);
  for (const o of active){
    ctx.strokeStyle = hexA(o.d.c, .6); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(P.l, Y(o.mu)); ctx.lineTo(cx, Y(o.mu)); ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const o of active){
    ctx.beginPath(); ctx.arc(cx, Y(o.mu), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = o.d.c; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#090f1d'; ctx.stroke();
  }
  ctx.font = `10.5px ${MONO}`;
  const items = layoutCallouts(ctx, active.map(o => ({ px:cx, py:Y(o.mu), text:`(${x.toFixed(V.dec)}, ${o.mu.toFixed(2)})`, c:o.d.c })), { l:P.l + 2, r:w - 4, t:2, b:Y(0) - 1 });
  for (const it of items) drawCallout(ctx, it, it.c);
}

/* =====================================================================
   10. CANVAS: OUTPUT CENTROID CHARTS (215px)
   ===================================================================== */
function drawOutput(cv, k, o){
  const V = OUTPUTS[k], { ctx, w, h } = prep(cv, 215);
  const P = { l:32, r:12, t:40, b:24 }, pw = w - P.l - P.r, ph = h - P.t - P.b;
  const X = v => P.l + (v - V.min) / (V.max - V.min) * pw, Y = m => P.t + (1 - m) * ph;
  ctx.fillStyle = '#090f1d'; ctx.fillRect(0, 0, w, h);
  ctx.font = `10px ${MONO}`; ctx.textBaseline = 'middle';
  for (const m of [0, .5, 1]){
    ctx.strokeStyle = m === 0 ? 'rgba(148,163,184,.35)' : 'rgba(148,163,184,.13)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(P.l, Math.round(Y(m)) + .5); ctx.lineTo(w - P.r, Math.round(Y(m)) + .5); ctx.stroke();
    ctx.fillStyle = '#64748b'; ctx.textAlign = 'right'; ctx.fillText(m.toFixed(1), P.l - 5, Y(m));
  }
  ctx.textBaseline = 'top';
  for (let i = 0; i <= 4; i++){
    const v = V.min + (V.max - V.min) * i / 4;
    ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center'; ctx.fillStyle = '#64748b';
    ctx.fillText(k === 'studyBlock' ? v.toFixed(1) : v.toFixed(0), X(v), h - P.b + 6);
  }
  // term curves (dashed) + subtle fills + labels
  const S = 200, bodyFont = getComputedStyle(document.body).fontFamily;
  for (const [tn, d] of Object.entries(V.terms)){
    ctx.beginPath(); ctx.moveTo(X(V.min), Y(0));
    for (let i = 0; i <= S; i++){ const v = V.min + (V.max - V.min) * i / S; ctx.lineTo(X(v), Y(engine.membership(d, v))); }
    ctx.lineTo(X(V.max), Y(0)); ctx.closePath(); ctx.fillStyle = hexA(d.c, .05); ctx.fill();
    ctx.setLineDash([5, 4]); ctx.strokeStyle = hexA(d.c, .75); ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= S; i++){ const v = V.min + (V.max - V.min) * i / S, yy = Y(engine.membership(d, v)); i ? ctx.lineTo(X(v), yy) : ctx.moveTo(X(v), yy); }
    ctx.stroke(); ctx.setLineDash([]);
    const px = d.mf === 'tri' ? d.p[1] : (d.p[1] + d.p[2]) / 2;
    ctx.font = `600 9.5px ${bodyFont}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const short = d.label.split(' ')[0].replace('-', '‑');
    const tw = ctx.measureText(short).width;
    ctx.fillStyle = hexA(d.c, .9); ctx.fillText(short, clamp(X(px), P.l + tw / 2, w - P.r - tw / 2), Y(1) - 3);
  }
  if (!o) return;
  const win = V.terms[o.winner], col = win.c;
  // aggregated area
  const xs = o.xs, agg = o.agg, N = xs.length;
  const grad = ctx.createLinearGradient(0, Y(1), 0, Y(0));
  grad.addColorStop(0, hexA(col, .6)); grad.addColorStop(1, hexA(col, .06));
  ctx.beginPath(); ctx.moveTo(X(V.min), Y(0));
  for (let i = 0; i < N; i++) ctx.lineTo(X(xs[i]), Y(agg[i]));
  ctx.lineTo(X(V.max), Y(0)); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(X(V.min), Y(agg[0]));
  for (let i = 0; i < N; i++) ctx.lineTo(X(xs[i]), Y(agg[i]));
  ctx.lineTo(X(V.max), Y(agg[N - 1]));
  ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0;
  // μ_agg(x*)
  const dx = (V.max - V.min) / N, fi = (o.crisp - V.min) / dx - 0.5;
  const i0 = clamp(Math.floor(fi), 0, N - 1), i1 = clamp(i0 + 1, 0, N - 1), fr = clamp(fi - i0, 0, 1);
  const muStar = agg[i0] + (agg[i1] - agg[i0]) * fr;
  const cx = X(o.crisp), cy = Y(muStar);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(cx, Y(0)); ctx.lineTo(cx, P.t - 6); ctx.stroke();
  ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(226,232,240,.7)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(P.l, cy); ctx.lineTo(cx, cy); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.stroke();
  // header badge
  ctx.font = `700 11px ${MONO}`;
  const txt = `x* = ${V.fmt(o.crisp)}${V.unit.trim() ? ' ' + V.unit.trim() : ''} · ${win.label}`;
  const bw = ctx.measureText(txt).width + 18, bx = clamp(cx - bw / 2, 4, w - bw - 4);
  rrect(ctx, bx, 6, bw, 20, 10); ctx.fillStyle = hexA(col, .18); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, bx + 9, 16.5);
  // callout
  ctx.font = `10.5px ${MONO}`;
  const it = layoutCallouts(ctx, [{ px:cx, py:cy - 14, text:`(${V.fmt(o.crisp)}, ${muStar.toFixed(2)})` }], { l:P.l + 2, r:w - P.r, t:P.t - 4, b:Y(0) - 2 })[0];
  drawCallout(ctx, it, col);
}

/* =====================================================================
   11. DECISION SURFACE (cached per weightage/difficulty)
   ===================================================================== */
const SURF = { nx:70, ny:44, key:'', off:document.createElement('canvas') };
function drawSurface(t){
  const cv = $('#surface'), { ctx, w, h } = prep(cv, 260);
  const P = { l:40, r:12, t:12, b:30 }, pw = w - P.l - P.r, ph = h - P.t - P.b;
  ctx.fillStyle = '#090f1d'; ctx.fillRect(0, 0, w, h);
  if (!t){ ctx.fillStyle = '#64748b'; ctx.textAlign = 'center'; ctx.font = '13px sans-serif'; ctx.fillText('Select an assignment', w / 2, h / 2); return; }
  const key = t.weightage + '|' + t.difficulty;
  if (SURF.key !== key){
    SURF.key = key; const { nx, ny, off } = SURF; off.width = nx; off.height = ny;
    const octx = off.getContext('2d'), img = octx.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++){
      const dl = (i + .5) / nx * 14, pg = 100 - (j + .5) / ny * 100;
      const v = engine.quickCrisp({ deadline:dl, weightage:t.weightage, progress:pg, difficulty:t.difficulty }, 'priorityScore');
      const c = scoreColor(v), o = (j * nx + i) * 4;
      img.data[o] = c[0]; img.data[o+1] = c[1]; img.data[o+2] = c[2]; img.data[o+3] = 235;
    }
    octx.putImageData(img, 0, 0);
  }
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(SURF.off, P.l, P.t, pw, ph);
  ctx.strokeStyle = 'rgba(148,163,184,.25)'; ctx.strokeRect(P.l + .5, P.t + .5, pw - 1, ph - 1);
  ctx.font = `10px ${MONO}`; ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const d of [0, 3.5, 7, 10.5, 14]) ctx.fillText(d + 'd', P.l + d / 14 * pw, P.t + ph + 5);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const p of [0, 50, 100]) ctx.fillText(p + '%', P.l - 5, P.t + (1 - p / 100) * ph);
  ctx.save(); ctx.translate(10, P.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText('Progress', 0, 0); ctx.restore();
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText('Deadline →', w - P.r, h - 1);
  // other tasks (same weight/difficulty context differs → hollow markers)
  for (const o of state.tasks){
    if (o.id === t.id) continue;
    const ox = P.l + o.deadline / 14 * pw, oy = P.t + (1 - o.progress / 100) * ph;
    ctx.beginPath(); ctx.arc(ox, oy, 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  const cx = P.l + t.deadline / 14 * pw, cy = P.t + (1 - t.progress / 100) * ph;
  ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, P.t); ctx.lineTo(cx, P.t + ph); ctx.moveTo(P.l, cy); ctx.lineTo(P.l + pw, cy); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#0b1120'; ctx.stroke();
  const sc = results.get(t.id).outputs.priorityScore.crisp;
  ctx.font = `700 11px ${MONO}`;
  const label = `${t.emoji || ''} ${sc.toFixed(1)}`, lw = ctx.measureText(label).width + 14;
  const lx = clamp(cx + 10, P.l + 2, P.l + pw - lw - 2), ly = clamp(cy - 24, P.t + 2, P.t + ph - 20);
  rrect(ctx, lx, ly, lw, 18, 6); ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, lx + 7, ly + 9.5);
  cv._geo = { P, pw, ph };
  $('#surfSub').textContent = `Weightage ${t.weightage}% · Difficulty ${(+t.difficulty).toFixed(1)} · ○ = other tasks · click to move`;
}
$('#surface').addEventListener('click', e => {
  const t = selTask(), cv = e.currentTarget, g = cv._geo; if (!t || !g) return;
  const rc = cv.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
  const d = clamp((x - g.P.l) / g.pw, 0, 1) * 14, p = (1 - clamp((y - g.P.t) / g.ph, 0, 1)) * 100;
  t.deadline = Math.round(d * 2) / 2; t.progress = Math.round(p / 5) * 5;
  schedule(); save();
});

/* =====================================================================
   12. KPI CARDS + EXPLAINER
   ===================================================================== */
function renderKPIs(r){
  const host = $('#kpis');
  if (!r){ host.innerHTML = Object.values(OUTPUTS).map(v => `<div class="kpi"><div class="kpi-l">${v.icon} ${v.label}</div><div class="kpi-v num">—</div></div>`).join(''); return; }
  host.innerHTML = Object.entries(OUTPUTS).map(([k, v]) => {
    const o = r.outputs[k], d = v.terms[o.winner], pct = (o.crisp - v.min) / (v.max - v.min) * 100;
    const stops = Object.values(v.terms).map(x => x.c).join(',');
    return `<div class="kpi" style="--kc:${d.c}"><div class="kpi-l">${v.icon} ${v.label}</div>
      <div class="kpi-v num" style="color:${d.c}">${v.fmt(o.crisp)}<small>${v.unit}</small></div>
      <div class="kpi-t">${d.e} ${esc(d.label)}</div>
      <div class="kpi-track"><b style="background:linear-gradient(90deg,${stops})"></b><i style="left:${pct}%"></i></div></div>`;
  }).join('');
}

function reasonsFor(a, b){ // why a is more urgent than b
  const out = [];
  if (b.deadline - a.deadline >= .5) out.push(`due <b>${(b.deadline - a.deadline).toFixed(1)} days sooner</b>`);
  if (a.weightage - b.weightage >= 3) out.push(`worth <b>${a.weightage - b.weightage}% more</b> of the grade`);
  if (b.progress - a.progress >= 10) out.push(`<b>${b.progress - a.progress}% less complete</b>`);
  if (a.difficulty - b.difficulty >= 1) out.push(`<b>harder</b> (${(+a.difficulty).toFixed(1)} vs ${(+b.difficulty).toFixed(1)})`);
  return out;
}
const joinNice = arr => arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];

function renderExplainer(t, r){
  const host = $('#explain');
  if (!t){ host.innerHTML = `<div class="empty">Select an assignment to see the reasoning trace.</div>`; return; }
  // 1. Fuzzification
  const fz = Object.entries(INPUTS).map(([k, v]) => {
    const parts = Object.entries(r.fuzzified[k]).filter(([, m]) => m > .1).sort((a, b) => b[1] - a[1])
      .map(([tn, m]) => `<b class="num">${Math.round(m * 100)}%</b> ${tok(k, tn)}`).join(' &amp; ');
    return `<div><span class="k">${v.icon} ${v.label} (<span class="num">${v.fmt(t[k])}</span>):</span><span>${parts}</span></div>`;
  }).join('');
  // 2. Top rules
  const top = r.firings.filter(f => f.alpha > 0).sort((a, b) => b.alpha - a.alpha || a.rule.id - b.rule.id).slice(0, 3);
  const rules = top.map(f => `<div class="tr"><div class="rid">R${String(f.rule.id).padStart(2, '0')}<br><span style="color:var(--dim);font-size:10px">Grp ${f.rule.group}</span></div>
    <div class="clause" title="${esc(f.rule.why)}">${clauseHTML(f.rule, false)}</div>
    <div><div class="abar"><i style="width:${f.alpha * 100}%"></i></div><div class="aval">α = ${f.alpha.toFixed(2)}</div></div></div>`).join('');
  const nActive = r.firings.filter(f => f.alpha > 0).length;
  // 3. Trade-off
  const rank = ranking.findIndex(x => x.id === t.id), pr = r.outputs.priorityScore.crisp;
  let trade = '';
  if (ranking.length < 2) trade = `This is the only assignment in the queue, so it gets your full attention.`;
  else if (rank === 0){
    const o = ranking[1], d = pr - results.get(o.id).outputs.priorityScore.crisp, why = reasonsFor(t, o);
    trade = `🥇 <b>${esc(t.name)}</b> ranks <b>#1</b>, <b class="num">${d.toFixed(1)}</b> points ahead of <b>${esc(o.name)}</b>${why.length ? `, because it is ${joinNice(why)}` : ', because of the combined effect of its fuzzy memberships'}.`;
    if (reasonsFor(o, t).length) trade += ` <b>${esc(o.name)}</b> is ${joinNice(reasonsFor(o, t))}, but overall the rule base gives more weight to the factors above.`;
  } else {
    const o = ranking[0], d = results.get(o.id).outputs.priorityScore.crisp - pr, why = reasonsFor(o, t);
    trade = `This assignment is <b>#${rank + 1}</b>, <b class="num">${d.toFixed(1)}</b> points behind <b>${esc(o.name)}</b>${why.length ? `, which is ${joinNice(why)}` : ''}. Work on the leader first, then give this one its own block.`;
  }
  const e = edfRank.get(t.id);
  if (ranking.length > 1 && e !== rank + 1) trade += ` <br><span style="color:#fcd34d">⚖️ Earliest-Deadline-First would rank it <b>#${e}</b>. The fuzzy system moves it to <b>#${rank + 1}</b> because it also considers stakes, progress and difficulty.</span>`;
  const sb = r.outputs.studyBlock, sm = r.outputs.strategyMode, lr = r.outputs.lateRisk;
  const smd = OUTPUTS.strategyMode.terms[sm.winner], lrd = OUTPUTS.lateRisk.terms[lr.winner], sbd = OUTPUTS.studyBlock.terms[sb.winner];
  const pom = Math.max(1, Math.round(sb.crisp * 60 / 30));
  host.innerHTML = `
    <div class="xp-sec"><h3>① Fuzzification summary <span style="text-transform:none;color:var(--dim);font-weight:500">(memberships &gt; 10%)</span></h3><div class="fz-list">${fz}</div></div>
    <div class="xp-sec"><h3>② Top 3 firing rules <span style="text-transform:none;color:var(--dim);font-weight:500">(${nActive} of ${FUZZY_RULES.length} active)</span></h3>${rules || '<div class="empty">No rule fired.</div>'}</div>
    <div class="xp-sec"><h3>③ Trade-off &amp; actionable recommendation</h3>
      <div class="tradeoff">${trade}</div>
      <div class="reco">
        <div class="reco-row"><span class="ic">${sbd.e}</span><div><b>Study ${sb.crisp.toFixed(1)} h today</b> (${esc(sbd.label)}), which is about <b class="num">${pom}</b> × 25-min Pomodoros with 5-min breaks.</div></div>
        <div class="reco-row"><span class="ic">${smd.e}</span><div><b>${esc(smd.label)}</b> <span class="num" style="color:var(--dim)">(${sm.crisp.toFixed(0)}/100)</span>: ${esc(smd.d)}</div></div>
        <div class="reco-row"><span class="ic">${lrd.e}</span><div><b>Late risk ${lr.crisp.toFixed(0)}%, ${esc(lrd.label)}.</b> ${esc(lrd.d)}</div></div>
      </div></div>`;
}

/* =====================================================================
   13. RULES DRAWER (built once; updated in place)
   ===================================================================== */
const ruleEls = [];
function buildRules(){
  const tabs = [['all', 'All ' + FUZZY_RULES.length], ['active', 'Active Only'], ...Object.keys(GROUPS).map(g => [g, GROUPS[g].name + ' · ' + GROUPS[g].title.replace(' Deadline', '')])];
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button class="tab ${k === ruleFilter ? 'on' : ''}" data-f="${k}">${l}<span class="ct" id="ct-${k}"></span></button>`).join('');
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (!b) return; ruleFilter = b.dataset.f; $('#tabs').querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b)); schedule(); });
  const host = $('#rules');
  host.innerHTML = FUZZY_RULES.map(r => `<div class="rule" id="rule-${r.id}" title="${esc(r.why)}">
    <div><span class="rid">R${String(r.id).padStart(2, '0')}</span><span class="gch">Grp ${r.group}</span></div>
    <div class="clause">${clauseHTML(r, false)}</div>
    <div><div class="abar"><i></i></div><div class="aval">α = 0.00</div></div></div>`).join('');
  FUZZY_RULES.forEach(r => { const el = $('#rule-' + r.id); ruleEls[r.id] = { el, bar: el.querySelector('.abar i'), val: el.querySelector('.aval') }; });
}
function updateRules(r){
  let active = 0; const gc = Object.fromEntries(Object.keys(GROUPS).map(g => [g, 0]));
  for (const rule of FUZZY_RULES){
    const a = r ? r.firings[rule.id - 1].alpha : 0, on = a > 0, x = ruleEls[rule.id];
    if (on){ active++; gc[rule.group]++; }
    x.el.classList.toggle('on', on);
    x.bar.style.width = (a * 100) + '%';
    x.val.textContent = 'α = ' + a.toFixed(2);
    const show = ruleFilter === 'all' || (ruleFilter === 'active' ? on : rule.group === ruleFilter);
    x.el.style.display = show ? '' : 'none';
  }
  $('#activeCt').textContent = active;
  $('#ct-all').textContent = '';
  $('#ct-active').textContent = active;
  for (const g of Object.keys(GROUPS)) $('#ct-' + g).textContent = gc[g] + '/' + FUZZY_RULES.filter(x => x.group === g).length;
  $('#groupDesc').innerHTML = GROUPS[ruleFilter] ? `<b>${GROUPS[ruleFilter].name}: ${GROUPS[ruleFilter].title}.</b> ${GROUPS[ruleFilter].desc}` :
    ruleFilter === 'active' ? 'Rules with firing strength α > 0 for the selected assignment. Hover over a rule to see why it exists.' :
    'The complete knowledge base. Active rules are highlighted in green, and the bar shows each rule\'s firing strength α = min(antecedent memberships).';
}
$('#drawerToggle').addEventListener('click', toggleDrawer);
function toggleDrawer(){ const d = $('#drawer'); d.classList.toggle('open'); $('#drawerToggle').setAttribute('aria-expanded', d.classList.contains('open')); }

/* =====================================================================
   14. MAIN UPDATE LOOP (rAF-throttled)
   ===================================================================== */
let raf = 0;
function schedule(){ if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); }
function update(){
  if (state.selectedId && !selTask()) state.selectedId = null;
  if (!state.selectedId && state.tasks.length) state.selectedId = state.tasks[0].id;
  computeAll(); renderQueue(); renderPlan(); renderTip();
  $('#xp').textContent = state.submitted || 0;
  const t = selTask();
  if (inspectorFor !== (t ? t.id : null)) buildInspector();
  const r = t ? results.get(t.id) : null;
  $('#selName').textContent = t ? `${t.emoji || ''} ${t.name}` : '—';
  if (t) updateInspector(t, r);
  renderKPIs(r); renderExplainer(t, r);
  for (const k of Object.keys(OUTPUTS)) drawOutput($('#oc-' + k), k, r ? r.outputs[k] : null);
  drawSurface(t); updateRules(r);
}

/* =====================================================================
   15. CRUD + MODALS
   ===================================================================== */
let editingId = null;
const F = { name:$('#fName'), emoji:$('#fEmoji'), deadline:$('#fDeadline'), weightage:$('#fWeightage'), progress:$('#fProgress'), difficulty:$('#fDifficulty') };
function syncFormOutputs(){ for (const k of Object.keys(INPUTS)) $('#o' + k[0].toUpperCase() + k.slice(1)).textContent = INPUTS[k].fmt(parseFloat(F[k].value)); }
Object.keys(INPUTS).forEach(k => F[k].addEventListener('input', syncFormOutputs));
function openTaskModal(t){
  editingId = t ? t.id : null;
  $('#tmTitle').textContent = t ? 'Edit Assignment' : 'Add Assignment';
  $('#fSubmit').textContent = t ? 'Save Changes' : 'Add to Queue';
  const v = t || { name:'', emoji:'📘', deadline:4, weightage:15, progress:0, difficulty:5 };
  F.name.value = v.name; F.emoji.value = v.emoji || '📘';
  for (const k of Object.keys(INPUTS)) F[k].value = v[k];
  syncFormOutputs(); $('#fErr').textContent = '';
  openModal('#taskModal'); setTimeout(() => F.name.focus(), 30);
}
$('#taskForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = F.name.value.trim();
  if (!name){ $('#fErr').textContent = 'Please give the assignment a name.'; F.name.focus(); return; }
  const data = { name, emoji:F.emoji.value };
  for (const k of Object.keys(INPUTS)) data[k] = parseFloat(F[k].value);
  if (editingId){ Object.assign(state.tasks.find(t => t.id === editingId), data); }
  else { const t = { id:uid(), ...data }; state.tasks.push(t); state.selectedId = t.id; }
  closeModals(); save(); schedule();
  toast(editingId ? '✏️ Changes saved' : '✨ Added. The fuzzy engine has re-ranked your queue.');
});
function openModal(sel){ $(sel).classList.add('show'); if (sel === '#archModal') runCoverage(); }
function closeModals(){ document.querySelectorAll('.overlay').forEach(o => o.classList.remove('show')); }
document.querySelectorAll('.overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-close]')) closeModals(); }));

$('#queue').addEventListener('click', e => {
  const act = e.target.closest('[data-act]');
  if (act && act.dataset.act === 'add') return openTaskModal(null);
  if (act && act.dataset.act === 'reset') return resetDemo();
  const item = e.target.closest('.qi'); if (!item) return;
  const id = item.dataset.id, t = state.tasks.find(x => x.id === id);
  if (!act){ state.selectedId = id; schedule(); save(); return; }
  const a = act.dataset.act;
  if (a === 'edit') openTaskModal(t);
  if (a === 'dup'){ const c = { ...t, id:uid(), name:t.name + ' (copy)' }; state.tasks.splice(state.tasks.indexOf(t) + 1, 0, c); state.selectedId = c.id; toast('⧉ Duplicated'); }
  if (a === 'del'){ const idx = state.tasks.indexOf(t); state.tasks.splice(idx, 1); lastUndo = () => { state.tasks.splice(idx, 0, t); state.selectedId = t.id; }; toast(`🗑 Deleted “${t.name}”`, true); }
  if (a === 'done'){ const idx = state.tasks.indexOf(t); state.tasks.splice(idx, 1); state.submitted = (state.submitted || 0) + 1;
    lastUndo = () => { state.tasks.splice(idx, 0, t); state.submitted--; state.selectedId = t.id; };
    const rc = item.getBoundingClientRect(); confetti(rc.left + rc.width - 60, rc.top + rc.height / 2);
    toast(`🎉 Submitted “${t.name}”. Nice work!`, true); }
  save(); schedule();
});
$('#queue').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('qi')){ e.preventDefault(); state.selectedId = e.target.dataset.id; schedule(); } });
function resetDemo(){ state.tasks = DEMO(); state.selectedId = state.tasks[0].id; save(); schedule(); toast('↺ Demo scenarios restored'); }
$('#btnAdd').addEventListener('click', () => openTaskModal(null));
$('#btnReset').addEventListener('click', resetDemo);
$('#btnArch').addEventListener('click', () => openModal('#archModal'));

let toastT = 0;
function toast(msg, undo){
  $('#toastMsg').textContent = msg; $('#toastBtn').style.display = undo ? '' : 'none';
  if (!undo) lastUndo = null;
  $('#toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('show'), 4200);
}
$('#toastBtn').addEventListener('click', () => { if (lastUndo){ lastUndo(); lastUndo = null; save(); schedule(); } $('#toast').classList.remove('show'); });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') return closeModals();
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea' || document.querySelector('.overlay.show')) return;
  if (e.key === 'n' || e.key === 'N'){ e.preventDefault(); openTaskModal(null); }
  if (e.key === 'r' || e.key === 'R') toggleDrawer();
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && ranking.length){
    e.preventDefault();
    const i = ranking.findIndex(t => t.id === state.selectedId);
    state.selectedId = ranking[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, ranking.length - 1)].id; schedule();
  }
});

/* =====================================================================
   16. ARCHITECTURE MODAL: tables + exhaustive coverage proof
   ===================================================================== */
function fillArch(){
  $('#archIn').innerHTML = `<tr><th>Variable</th><th>Term</th><th>MF</th><th>Params</th></tr>` + Object.entries(INPUTS).map(([k, v]) =>
    Object.entries(v.terms).map(([tn, d], i) => `<tr><td>${i ? '' : v.icon + ' ' + v.label + ` <span style="color:var(--dim)">[${v.min}–${v.max}]</span>`}</td><td>${tok(k, tn)}</td><td>${d.mf}mf</td><td class="mono">[${d.p.join(', ')}]</td></tr>`).join('')).join('');
  $('#archOut').innerHTML = `<tr><th>Variable</th><th>Term</th><th>MF</th><th>Params</th></tr>` + Object.entries(OUTPUTS).map(([k, v]) =>
    Object.entries(v.terms).map(([tn, d], i) => `<tr><td>${i ? '' : v.icon + ' ' + v.short + ` <span style="color:var(--dim)">[${v.min}–${v.max}]</span>`}</td><td>${tok(k, tn)}</td><td>${d.mf}mf</td><td class="mono">[${d.p.join(', ')}]</td></tr>`).join('')).join('');
}
let coverageDone = false;
function runCoverage(){
  if (coverageDone) return;
  setTimeout(() => {
    const t0 = performance.now(), keys = Object.keys(INPUTS);
    const vals = keys.map(k => { const v = INPUTS[k], a = []; for (let x = v.min; x <= v.max + 1e-9; x += v.step) a.push(+x.toFixed(4)); return a; });
    const tabs = keys.map((k, i) => vals[i].map(x => { const o = {}; for (const [tn, d] of Object.entries(INPUTS[k].terms)) o[tn] = engine.membership(d, x); return o; }));
    const ants = FUZZY_RULES.map(r => keys.map(k => r.if[k] || null));
    let n = 0, dead = 0, minMax = 1;
    for (let a = 0; a < vals[0].length; a++) for (let b = 0; b < vals[1].length; b++) for (let c = 0; c < vals[2].length; c++) for (let d = 0; d < vals[3].length; d++){
      const fz = [tabs[0][a], tabs[1][b], tabs[2][c], tabs[3][d]]; let best = 0;
      for (let r = 0; r < ants.length; r++){
        const an = ants[r]; let al = 1;
        for (let q = 0; q < 4; q++){ if (an[q]){ const m = fz[q][an[q]]; if (m < al) al = m; if (al <= best) break; } }
        if (al > best) best = al;
      }
      n++; if (best <= 0) dead++; if (best < minMax) minMax = best;
    }
    coverageDone = true;
    $('#coverage').innerHTML = `${dead ? '❌' : '✅'} <b>Exhaustive coverage proof:</b> checked <b class="num">${n.toLocaleString()}</b> input combinations (every slider step of all 4 inputs) in <span class="num">${(performance.now() - t0).toFixed(0)} ms</span>. Dead zones: <b class="num">${dead}</b>. The weakest point still fires a rule with α = <b class="num">${minMax.toFixed(2)}</b>.`;
  }, 60);
}

/* =====================================================================
   17. CONFETTI 🎉
   ===================================================================== */
const cf = $('#confetti'), cctx = cf.getContext('2d'); let parts = [], cfRaf = 0;
function confetti(x, y){
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dpr = window.devicePixelRatio || 1; cf.width = innerWidth * dpr; cf.height = innerHeight * dpr; cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cols = ['#818cf8', '#f472b6', '#34d399', '#facc15', '#fb923c', '#38bdf8'];
  for (let i = 0; i < 140; i++){ const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 8;
    parts.push({ x, y, vx:Math.cos(a) * s, vy:Math.sin(a) * s - 6, r:Math.random() * 6.28, vr:(Math.random() - .5) * .4, c:cols[i % cols.length], w:5 + Math.random() * 5, life:0 }); }
  if (!cfRaf) cfRaf = requestAnimationFrame(stepConfetti);
}
function stepConfetti(){
  cctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.life < 140 && p.y < innerHeight + 20);
  for (const p of parts){ p.vy += .28; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
    cctx.save(); cctx.translate(p.x, p.y); cctx.rotate(p.r); cctx.globalAlpha = Math.max(0, 1 - p.life / 140); cctx.fillStyle = p.c; cctx.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2); cctx.restore(); }
  cfRaf = parts.length ? requestAnimationFrame(stepConfetti) : 0;
}

/* =====================================================================
   18. BOOT
   ===================================================================== */
buildRules(); fillArch(); update();
let rzT = 0;
new ResizeObserver(() => { clearTimeout(rzT); rzT = setTimeout(schedule, 60); }).observe(document.body);
window.MamdaniFuzzyEngine = MamdaniFuzzyEngine; window.FUZZY_RULES = FUZZY_RULES; window.engine = engine;
