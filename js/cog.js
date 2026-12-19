'use strict';
/* Centre of Gravity (COG) card: graph + worked calculation for the selected assignment.
   Uses the engine's own samples, so the numbers match the outputs shown elsewhere. */
(() => {
  const BANDS = 10;                 // the 100 samples are summed in 10 bands of 10
  let outKey = 'priorityScore', hover = -1;
  const cv = $('#cogGraph');

  const current = () => {
    const t = selTask(), r = t && results.get(t.id);
    return r ? { t, o:r.outputs[outKey], V:OUTPUTS[outKey] } : null;
  };

  function sums(o, from, to){
    let den = 0, num = 0;
    for (let i = from; i < to; i++){ den += o.agg[i]; num += o.xs[i] * o.agg[i]; }
    return { den, num };
  }

  function drawGraph(){
    const { ctx, w, h } = prep(cv, 300), c = current();
    ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, 0, w, h);
    if (!c){ cv._geo = null; return; }
    const { o, V } = c, N = o.xs.length, win = V.terms[o.winner];
    const P = { l:34, r:14, t:34, b:44 }, pw = w - P.l - P.r, ph = h - P.t - P.b;
    const X = v => P.l + (v - V.min) / (V.max - V.min) * pw, Y = m => P.t + (1 - m) * ph;
    cv._geo = { P, pw, N };

    ctx.font = `10px ${MONO}`; ctx.textBaseline = 'middle';
    for (const m of [0, .25, .5, .75, 1]){
      ctx.strokeStyle = m === 0 ? 'rgba(148,163,184,.4)' : 'rgba(148,163,184,.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(P.l, Math.round(Y(m)) + .5); ctx.lineTo(w - P.r, Math.round(Y(m)) + .5); ctx.stroke();
      ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'right'; ctx.fillText(m.toFixed(2), P.l - 5, Y(m));
    }
    // one bar per sample: height = aggregated membership
    const bw = pw / N;
    for (let i = 0; i < N; i++){
      if (o.agg[i] <= 0) continue;
      ctx.fillStyle = i === hover ? '#fff' : hexA(win.c, .55);
      ctx.fillRect(P.l + i * bw + .5, Y(o.agg[i]), Math.max(1, bw - 1), Y(0) - Y(o.agg[i]));
    }
    // output term shapes, dashed, for reference
    ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2;
    for (const d of Object.values(V.terms)){
      ctx.strokeStyle = hexA(d.c, .6); ctx.beginPath();
      for (let i = 0; i <= 200; i++){ const v = V.min + (V.max - V.min) * i / 200, y = Y(engine.membership(d, v)); i ? ctx.lineTo(X(v), y) : ctx.moveTo(X(v), y); }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // x axis
    ctx.textBaseline = 'top'; ctx.fillStyle = '#94a3b8';
    for (let i = 0; i <= 5; i++){
      const v = V.min + (V.max - V.min) * i / 5;
      ctx.textAlign = i === 0 ? 'left' : i === 5 ? 'right' : 'center';
      ctx.fillText(outKey === 'studyBlock' ? v.toFixed(1) : v.toFixed(0), X(v), Y(0) + 20);
    }
    // COG line and the balance point under the axis
    const cx = X(o.crisp);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx, P.t - 6); ctx.lineTo(cx, Y(0)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, Y(0) + 2); ctx.lineTo(cx - 9, Y(0) + 17); ctx.lineTo(cx + 9, Y(0) + 17); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.font = `700 11px ${MONO}`;
    const label = `COG x* = ${o.crisp.toFixed(2)}`, lw = ctx.measureText(label).width + 16, lx = clamp(cx - lw / 2, 4, w - lw - 4);
    rrect(ctx, lx, 6, lw, 20, 10); ctx.fillStyle = 'rgba(18,19,23,.95)'; ctx.fill(); ctx.strokeStyle = win.c; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, lx + 8, 16.5);
  }

  function readout(){
    const c = current(), el = $('#cogRead');
    if (!c || hover < 0){ el.textContent = 'Hover over a bar to see that sample.'; return; }
    const x = c.o.xs[hover], m = c.o.agg[hover];
    el.textContent = `Sample ${hover + 1}: x = ${x.toFixed(3)} · μ = ${m.toFixed(4)} · x·μ = ${(x * m).toFixed(4)}`;
  }

  function renderCalc(){
    const c = current(), host = $('#cogCalc'), all = $('#cogAll');
    if (!c){ host.innerHTML = '<div class="empty">Select an assignment to see the calculation.</div>'; all.innerHTML = ''; return; }
    const { t, o, V } = c, N = o.xs.length, per = N / BANDS, total = sums(o, 0, N), dx = (V.max - V.min) / N;
    const unit = V.unit.trim() ? ' ' + V.unit.trim() : '';
    const clips = Object.entries(V.terms).filter(([k]) => o.levels[k] > 0)
      .map(([k, d]) => `${tok(outKey, k)} clipped at <b class="num">${o.levels[k].toFixed(2)}</b>`).join(' · ');
    const rows = Array.from({ length:BANDS }, (_, b) => {
      const s = sums(o, b * per, (b + 1) * per);
      return `<tr class="${s.den ? '' : 'nil'}"><td>${b * per + 1}–${(b + 1) * per}</td><td>${(V.min + b * per * dx).toFixed(2)} – ${(V.min + (b + 1) * per * dx).toFixed(2)}</td><td>${s.den.toFixed(4)}</td><td>${s.num.toFixed(4)}</td></tr>`;
    }).join('');
    host.innerHTML = `
      <p class="cog-note"><b>${esc(t.name)}</b> · ${V.label}. ${clips || 'No rule fired.'}</p>
      <div class="cog-formula mono">
        <div>x* = Σ xᵢ·μ(xᵢ) / Σ μ(xᵢ)</div>
        <div>x* = ${total.num.toFixed(4)} / ${total.den.toFixed(4)}</div>
        <div class="cog-result">x* = ${o.crisp.toFixed(4)}${unit}</div>
      </div>
      <p class="cog-note">Result: <b class="num">${V.fmt(o.crisp)}${unit}</b>, which is <b>${esc(V.terms[o.winner].label)}</b>.</p>
      <table class="cog-table"><thead><tr><th>Samples</th><th>x range</th><th>Σ μ</th><th>Σ x·μ</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td colspan="2">Total</td><td>${total.den.toFixed(4)}</td><td>${total.num.toFixed(4)}</td></tr></tfoot></table>`;
    all.innerHTML = `<table class="cog-table"><thead><tr><th>i</th><th>xᵢ</th><th>μ(xᵢ)</th><th>xᵢ·μ(xᵢ)</th></tr></thead><tbody>${
      Array.from(o.xs, (x, i) => o.agg[i] > 0 ? `<tr><td>${i + 1}</td><td>${x.toFixed(3)}</td><td>${o.agg[i].toFixed(4)}</td><td>${(x * o.agg[i]).toFixed(4)}</td></tr>` : '').join('')
    }</tbody></table>`;
  }

  function render(){ drawGraph(); readout(); renderCalc(); }

  $('#cogTabs').innerHTML = Object.entries(OUTPUTS).map(([k, v]) => `<button type="button" class="tab ${k === outKey ? 'on' : ''}" data-k="${k}">${v.label}</button>`).join('');
  $('#cogTabs').addEventListener('click', e => {
    const b = e.target.closest('.tab'); if (!b) return;
    outKey = b.dataset.k; hover = -1;
    $('#cogTabs').querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === b));
    render();
  });
  cv.addEventListener('pointermove', e => {
    const g = cv._geo; if (!g) return;
    const i = Math.floor((e.clientX - cv.getBoundingClientRect().left - g.P.l) / g.pw * g.N);
    const next = i >= 0 && i < g.N ? i : -1;
    if (next !== hover){ hover = next; drawGraph(); readout(); }
  });
  cv.addEventListener('pointerleave', () => { hover = -1; drawGraph(); readout(); });
  document.addEventListener('sf:update', render);
  render();
})();
