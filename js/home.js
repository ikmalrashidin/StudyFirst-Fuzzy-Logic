'use strict';
/* Home page: everything shown here is read from fuzzy-engine.js, the same
   definitions the prioritiser (app.html) uses, so the two stay in step. */

const N = 100;
const homeEngine = new MamdaniFuzzyEngine(INPUTS, OUTPUTS, FUZZY_RULES, N);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const f2 = v => v.toFixed(2);

const OUTPUT_DESC = {
  priorityScore: 'How urgently the assignment should be worked on. This score sets the order of the queue.',
  studyBlock:    'Recommended hours of focused study per day for this assignment.',
  strategyMode:  'How to approach the work, from light preparation to emergency triage.',
  lateRisk:      'Estimated risk that the assignment will be submitted late.'
};

/* ---------------- Counts ---------------- */
const nIn = Object.keys(INPUTS).length;
const nOut = Object.keys(OUTPUTS).length;
const termCount = vars => Object.values(vars).reduce((s, v) => s + Object.keys(v.terms).length, 0);
const nInTerms = termCount(INPUTS), nOutTerms = termCount(OUTPUTS);
const nRules = FUZZY_RULES.length;
const nGroups = Object.keys(GROUPS).length;

$('stats').innerHTML = [
  ['Input variables', nIn], ['Output variables', nOut],
  ['Input terms', nInTerms], ['Output terms', nOutTerms],
  ['Fuzzy rules', nRules], ['Rule groups', nGroups]
].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
$('specN').textContent = N;

$('varSummary').textContent =
  `The system uses ${nIn + nOut} linguistic variables: ${nIn} inputs described by ${nInTerms} fuzzy sets and ` +
  `${nOut} outputs described by ${nOutTerms} fuzzy sets, ${nInTerms + nOutTerms} membership functions in total. ` +
  `Neighbouring sets overlap, so a value can belong partly to two categories at once. For example, a deadline 2 days away is partly "Imminent" and partly "Soon".`;

/* ---------------- Membership-function charts ---------------- */
function mfSvg(v, opts = {}){
  const W = 520, H = opts.h || 140, L = 30, R = 12, T = 12, B = 24;
  const pw = W - L - R, ph = H - T - B;
  const sx = x => L + (x - v.min) / (v.max - v.min) * pw;
  const sy = m => T + (1 - m) * ph;
  let g = '';
  // grid + axes
  for (const m of [0, 0.5, 1]){
    g += `<line x1="${L}" x2="${W - R}" y1="${sy(m)}" y2="${sy(m)}" stroke="rgba(148,163,184,${m ? .1 : .3})"/>`;
    g += `<text x="${L - 6}" y="${sy(m) + 3}" text-anchor="end">${m}</text>`;
  }
  const ticks = 5;
  for (let i = 0; i <= ticks; i++){
    const x = v.min + (v.max - v.min) * i / ticks;
    g += `<text x="${sx(x)}" y="${H - 7}" text-anchor="middle">${+x.toFixed(2)}</text>`;
  }
  // terms
  for (const t of Object.values(v.terms)){
    const pts = t.mf === 'tri'
      ? [[t.p[0], 0], [t.p[1], 1], [t.p[2], 0]]
      : [[t.p[0], 0], [t.p[1], 1], [t.p[2], 1], [t.p[3], 0]];
    // shoulders: start/end at 1 when the plateau touches the universe edge
    if (t.mf === 'trap' && t.p[0] === t.p[1]) pts[0][1] = 1;
    if (t.mf === 'trap' && t.p[2] === t.p[3]) pts[3][1] = 1;
    const line = pts.map(([x, m]) => `${sx(x).toFixed(1)},${sy(m).toFixed(1)}`).join(' ');
    const area = `${sx(pts[0][0]).toFixed(1)},${sy(0)} ${line} ${sx(pts[pts.length - 1][0]).toFixed(1)},${sy(0)}`;
    g += `<polygon points="${area}" fill="${t.c}" fill-opacity=".12"/>`;
    g += `<polyline points="${line}" fill="none" stroke="${t.c}" stroke-width="2"/>`;
  }
  if (opts.extra) g += opts.extra(sx, sy);
  return `<svg class="mf-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(v.label)} membership functions">${g}</svg>`;
}

function varCard(key, v, desc){
  const rows = Object.values(v.terms).map(t =>
    `<tr><td><span class="swatch" style="background:${t.c}"></span>${esc(t.label)}</td>
         <td>${t.mf === 'tri' ? 'Triangular' : 'Trapezoidal'}</td>
         <td class="num">[${t.p.join(', ')}]</td></tr>`).join('');
  return `<article class="var-card">
    <header><h4>${esc(v.label)}</h4><span class="range">U = [${v.min}, ${v.max}]${v.unit && !v.unit.trim().startsWith('/') ? ' ' + esc(v.unit.trim()) : ''}</span></header>
    <p class="desc">${esc(desc)}</p>
    ${mfSvg(v)}
    <table class="term-table"><thead><tr><th>Term</th><th>Shape</th><th>Parameters</th></tr></thead><tbody>${rows}</tbody></table>
  </article>`;
}
const capitalise = s => s.charAt(0).toUpperCase() + s.slice(1);
$('inputVars').innerHTML = Object.entries(INPUTS).map(([k, v]) => varCard(k, v, capitalise(v.hint) + '.')).join('');
$('outputVars').innerHTML = Object.entries(OUTPUTS).map(([k, v]) => varCard(k, v, OUTPUT_DESC[k] || '')).join('');

/* ---------------- Rule base ---------------- */
const byGroup = {};
for (const r of FUZZY_RULES) (byGroup[r.group] ||= []).push(r);
const antCounts = FUZZY_RULES.map(r => Object.values(r.if).filter(t => t != null).length);
$('ruleSummary').textContent =
  `The knowledge base has ${nRules} IF–THEN rules in ${nGroups} groups, one for every combination of input terms. Each rule names ` +
  `${Math.min(...antCounts) === nIn ? 'all ' + nIn + ' inputs' : Math.min(...antCounts) + ' to ' + Math.max(...antCounts) + ' of the ' + nIn + ' inputs'} and sets a term for all ${nOut} outputs, ` +
  `so each evaluation clips ${nRules * nOut} consequent sets (${nRules} rules × ${nOut} outputs).`;

$('ruleGroups').innerHTML = Object.entries(GROUPS).map(([g, info]) => {
  const rs = byGroup[g] || [];
  return `<article class="group-card">
    <div class="g-count">${rs.length}</div>
    <div class="g-range">Rules ${rs[0].id}–${rs[rs.length - 1].id}</div>
    <h4>${esc(info.title)}</h4>
    <p>${esc(info.desc)}</p>
  </article>`;
}).join('');

const termLabel = (vars, k, t) => vars[k].terms[t].label;
const inKeys = Object.keys(INPUTS), outKeys = Object.keys(OUTPUTS);
$('ruleTable').innerHTML =
  `<thead><tr><th>#</th><th>Group</th>${inKeys.map(k => `<th>${esc(INPUTS[k].label)}</th>`).join('')}
   ${outKeys.map(k => `<th>${esc(OUTPUTS[k].short)}</th>`).join('')}<th>Rationale</th></tr></thead><tbody>` +
  FUZZY_RULES.map(r => `<tr><td class="num">${r.id}</td><td>${r.group}</td>
    ${inKeys.map(k => r.if[k] ? `<td>${esc(termLabel(INPUTS, k, r.if[k]))}</td>` : '<td class="any">any</td>').join('')}
    ${outKeys.map(k => `<td>${esc(termLabel(OUTPUTS, k, r.then[k]))}</td>`).join('')}
    <td class="why">${esc(r.why)}</td></tr>`).join('') + '</tbody>';

/* ---------------- Worked example ---------------- */
const PRESETS = [
  { name:'Final project',      deadline:3.0,  weightage:30, progress:15, difficulty:8 },
  { name:'Weekly quiz',        deadline:1.0,  weightage:5,  progress:85, difficulty:3 },
  { name:'SRS report',         deadline:5.5,  weightage:20, progress:45, difficulty:6 },
  { name:'Reflection essay',   deadline:11.0, weightage:10, progress:20, difficulty:2 }
];
const state = { ...PRESETS[0] };
delete state.name;

$('presets').innerHTML = PRESETS.map((p, i) => `<button class="btn" data-p="${i}">${esc(p.name)}</button>`).join('');
$('presets').addEventListener('click', e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  const p = PRESETS[+b.dataset.p];
  for (const k of inKeys){ state[k] = p[k]; $('in_' + k).value = p[k]; }
  render();
});

$('sliders').innerHTML = inKeys.map(k => {
  const v = INPUTS[k];
  return `<div><label for="in_${k}">${esc(v.label)} <b id="val_${k}"></b></label>
    <input type="range" id="in_${k}" min="${v.min}" max="${v.max}" step="${v.step}" value="${state[k]}"></div>`;
}).join('');
for (const k of inKeys) $('in_' + k).addEventListener('input', e => { state[k] = +e.target.value; render(); });

function render(){
  for (const k of inKeys){
    const v = INPUTS[k];
    $('in_' + k).style.setProperty('--pct', (state[k] - v.min) / (v.max - v.min) * 100 + '%');
  }
  for (const k of inKeys) $('val_' + k).textContent = INPUTS[k].fmt(state[k]);
  const res = homeEngine.evaluate(state);

  /* Step 1: fuzzification table */
  const maxTerms = Math.max(...inKeys.map(k => Object.keys(INPUTS[k].terms).length));
  $('tblFuzz').innerHTML =
    `<thead><tr><th>Input</th><th class="num">Crisp x</th>${Array.from({ length: maxTerms }, (_, i) => `<th>Term ${i + 1}: μ(x)</th>`).join('')}</tr></thead><tbody>` +
    inKeys.map(k => {
      const cells = Object.entries(res.fuzzified[k]).map(([t, m]) =>
        `<td>${esc(INPUTS[k].terms[t].label)}: <span class="num deg ${m ? '' : 'zero'}">${f2(m)}</span>${m ? `<span class="bar" style="width:${Math.round(m * 50)}px"></span>` : ''}</td>`).join('');
      return `<tr><td>${esc(INPUTS[k].label)}</td><td class="num">${INPUTS[k].fmt(state[k])}</td>${cells}</tr>`;
    }).join('') + '</tbody>';

  /* Step 2: fired rules */
  const fired = res.firings.filter(f => f.alpha > 0).sort((a, b) => b.alpha - a.alpha || a.rule.id - b.rule.id);
  $('firedCount').textContent = `${fired.length} of ${nRules} rules fired (α > 0)`;
  $('tblFire').innerHTML = fired.length
    ? `<thead><tr><th>#</th>${inKeys.map(k => `<th>${esc(INPUTS[k].label)}</th>`).join('')}<th class="num">α = min</th>
        ${outKeys.map(k => `<th>${esc(OUTPUTS[k].short)}</th>`).join('')}</tr></thead><tbody>` +
      fired.map((f, i) => `<tr class="${i < 3 ? 'strong' : ''}"><td class="num">R${f.rule.id}</td>
        ${inKeys.map(k => {
          const t = f.rule.if[k];
          return t ? `<td>${esc(INPUTS[k].terms[t].label)} <span class="num muted">${f2(res.fuzzified[k][t])}</span></td>` : '<td class="any">any</td>';
        }).join('')}
        <td class="num"><b>${f2(f.alpha)}</b></td>
        ${outKeys.map(k => `<td>${esc(OUTPUTS[k].terms[f.rule.then[k]].label)}</td>`).join('')}</tr>`).join('') + '</tbody>'
    : '<tbody><tr><td>No rule fired, so each output falls back to the midpoint of its universe.</td></tr></tbody>';

  /* Steps 3–4: aggregation + centroid */
  $('outGrid').innerHTML = outKeys.map(k => {
    const v = OUTPUTS[k], o = res.outputs[k];
    let num = 0, den = 0;
    for (let i = 0; i < o.xs.length; i++){ num += o.xs[i] * o.agg[i]; den += o.agg[i]; }
    const extra = (sx, sy) => {
      let d = `M${sx(o.xs[0]).toFixed(1)},${sy(0)}`;
      for (let i = 0; i < o.xs.length; i++) d += ` L${sx(o.xs[i]).toFixed(1)},${sy(o.agg[i]).toFixed(1)}`;
      d += ` L${sx(o.xs[o.xs.length - 1]).toFixed(1)},${sy(0)} Z`;
      const cx = sx(o.crisp).toFixed(1);
      return `<path d="${d}" fill="#ff6363" fill-opacity=".3" stroke="#ff8f8f" stroke-width="1.5"/>
        <line x1="${cx}" x2="${cx}" y1="${sy(1)}" y2="${sy(0)}" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="${cx}" y="${sy(1) - 2}" text-anchor="middle" style="fill:#fff">y*</text>`;
    };
    const clips = Object.entries(o.levels).map(([t, a]) =>
      `<span><span class="swatch" style="background:${v.terms[t].c}"></span>${esc(v.terms[t].label)} clipped at <span class="num">${f2(a)}</span></span>`).join('');
    return `<article class="out-card">
      <header><h5>${esc(v.label)}</h5>
        <div><div class="crisp">${v.fmt(o.crisp)}<span class="muted">${esc(v.unit)}</span></div>
        <div class="label">${esc(v.terms[o.winner].label)}</div></div></header>
      ${mfSvg(v, { h: 130, extra })}
      <div class="clip-list">${clips}</div>
      <p class="calc">y* = Σ yμ / Σ μ = ${num.toFixed(2)} / ${den.toFixed(2)} = ${(den ? num / den : o.crisp).toFixed(2)}</p>
    </article>`;
  }).join('');
}
render();

/* ---------------- Hero preview: the example presets ranked by the real engine ---------------- */
const palItems = PRESETS.map(p => ({ p, out: homeEngine.evaluate(p).outputs }))
  .sort((a, b) => b.out.priorityScore.crisp - a.out.priorityScore.crisp);
const palTerm = (item, k) => OUTPUTS[k].terms[item.out[k].winner];
$('palRows').innerHTML = palItems.map((it, i) => `<button type="button" class="pal-row" data-i="${i}">
  <span class="pal-rank" style="--c:${palTerm(it, 'priorityScore').c}">${i + 1}</span>
  <span class="pal-name">${esc(it.p.name)} <span class="pal-sub">&nbsp;${esc(palTerm(it, 'priorityScore').label)}</span></span>
  <span class="pal-score">${it.out.priorityScore.crisp.toFixed(1)}</span></button>`).join('');
function pickRow(i){
  document.querySelectorAll('.pal-row').forEach((el, j) => el.setAttribute('aria-pressed', i === j));
  const it = palItems[i];
  $('palInfo').textContent = `${it.out.studyBlock.crisp.toFixed(1)} h today · ${palTerm(it, 'strategyMode').label} · ${palTerm(it, 'lateRisk').label}`;
}
$('palRows').addEventListener('click', e => { const b = e.target.closest('.pal-row'); if (b) pickRow(+b.dataset.i); });
pickRow(0);

/* ---------------- Scroll reveal ---------------- */
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting){
      const el = e.target; el.classList.add('in'); io.unobserve(el);
      setTimeout(() => { el.classList.remove('reveal', 'in'); el.style.transitionDelay = ''; }, 1200); // hand hover effects back
    }
  }, { threshold: 0.12 });
  document.querySelectorAll('.sec-head, .feature, .pipeline li, .spec, .var-card, .group-card, .formula, .worked, .cta-in, .keys > div')
    .forEach((el, i) => { el.classList.add('reveal'); el.style.transitionDelay = (i % 4) * 70 + 'ms'; io.observe(el); });
}
