'use strict';
/* 3D study desk (pages/app.html). Every assignment in the queue is an object on the desk.
   Reads the same state and fuzzy results as script.js and re-syncs on each 'sf:update'. */
(() => {
  const stage = $('#deskStage'), labelsEl = $('#deskLabels'), panel = $('#deskPanel');
  const fail = msg => { stage.classList.add('off'); $('#deskMsg').textContent = msg; };
  if (!window.THREE) return fail('The 3D desk needs an internet connection to load. Everything below still works.');

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias:true }); }
  catch(e){ return fail('This browser cannot show 3D graphics. Everything below still works.'); }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.prepend(renderer.domElement);

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0e12);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  /* ---------------- building blocks ---------------- */
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness:.75, metalness:.05, ...o });
  function mesh(geo, material, x = 0, y = 0, z = 0, parent = scene){
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  const box = (w, h, d, color, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), mat(color), x, y, z, parent);
  const cyl = (rt, rb, h, color, x, y, z, parent) => mesh(new THREE.CylinderGeometry(rt, rb, h, 24), mat(color), x, y, z, parent);

  /* ---------------- room ---------------- */
  scene.add(new THREE.HemisphereLight(0xbfc7ff, 0x2a1c14, .65));
  const sun = new THREE.DirectionalLight(0xffffff, .55);
  sun.position.set(6, 12, 8); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left:-11, right:11, top:11, bottom:-11 });
  scene.add(sun);

  box(17, .5, 9.5, 0x7a5338, 0, -.26, 0);                       // desk top
  box(15, .04, 8, 0x1d2430, 0, .01, .1);                        // desk mat
  for (const x of [-7.9, 7.9]) for (const z of [-4.2, 4.2]) box(.45, 5, .45, 0x573a27, x, -3, z);
  box(40, 20, .3, 0x171a24, 0, 2, -6.2);                        // wall
  // pin board
  box(5, 2.8, .12, 0x6b4a30, -2.4, 3.2, -5.98);
  box(4.7, 2.5, .06, 0xa8794f, -2.4, 3.2, -5.9);
  [[-3.8, 3.8, 0xf6e58d], [-2.4, 3.6, 0x9ed8ff], [-1, 3.9, 0xffb3c1], [-3.1, 2.6, 0xc7f0bd]]
    .forEach(([x, y, c], i) => { box(.8, .8, .03, c, x, y, -5.85).rotation.z = (i % 2 ? 1 : -1) * .07; });
  // wall clock
  const clock = cyl(1, 1, .15, 0xeceef2, 2.1, 3.7, -5.95); clock.rotation.x = Math.PI / 2;
  box(.07, .65, .03, 0x22252c, 2.1, 3.98, -5.85);
  box(.5, .07, .03, 0xff6363, 2.33, 3.7, -5.83);
  // shelf with books
  box(4.2, .15, .9, 0x6b4a30, 5.9, 2.6, -5.6);
  [0x4f7cac, 0xc9a227, 0xb9453f, 0x3f8f6b, 0x7c5cbf].forEach((c, i) => box(.28, 1.1 + (i % 3) * .18, .65, c, 4.4 + i * .34, 3.23 + (i % 3) * .09, -5.6));
  cyl(.28, .2, .45, 0xb5603b, 7.3, 2.9, -5.6);
  mesh(new THREE.IcosahedronGeometry(.38, 0), mat(0x3f9e66, { flatShading:true }), 7.3, 3.42, -5.6);
  // mugs
  [[7.2, -3.3, 0xe8e8ec], [7.55, -2.55, 0xff6363]].forEach(([x, z, c]) => {
    cyl(.3, .26, .6, c, x, .3, z);
    mesh(new THREE.TorusGeometry(.17, .05, 8, 20), mat(c), x + .32, .32, z);
  });
  // desk lamp: its light follows the #1 priority
  cyl(.6, .7, .15, 0x16181d, -7.4, .08, -3.4);
  box(.14, 3.2, .14, 0x16181d, -7.4, 1.7, -3.4);
  box(1.5, .14, .14, 0x16181d, -6.75, 3.3, -3.4);
  const shade = mesh(new THREE.ConeGeometry(.6, .75, 24, 1, true), mat(0x23262d, { side:THREE.DoubleSide }), -6, 3.2, -3.4);
  shade.rotation.z = .5;
  const lamp = new THREE.SpotLight(0xffe2b0, 1.5, 30, .24, .6, 1);
  lamp.position.set(-5.9, 5.2, -2.4); scene.add(lamp, lamp.target);

  /* ---------------- assignment objects ---------------- */
  function laptop(g, accent){
    box(1.5, .1, 1.05, 0xb9bec9, 0, .1, .1, g);
    box(1.3, .02, .55, 0x31353f, 0, .16, 0, g);
    const lid = new THREE.Group(); lid.position.set(0, .14, -.42); lid.rotation.x = -.22; g.add(lid);
    box(1.5, 1, .07, 0xb9bec9, 0, .5, 0, lid);
    mesh(new THREE.PlaneGeometry(1.34, .84), mat(accent, { emissive:accent, emissiveIntensity:.55 }), 0, .5, .045, lid);
  }
  function books(g, accent){
    [accent, 0x4f7cac, 0xd9c8a0].forEach((c, i) => {
      const y = .15 + i * .24, turn = (i - 1) * .16;
      box(1.35, .2, 1, c, 0, y, 0, g).rotation.y = turn;
      box(1.28, .14, 1.02, 0xf3efe3, .05, y, 0, g).rotation.y = turn;
    });
  }
  function papers(g, accent){
    for (let i = 0; i < 6; i++) box(1.1, .045, 1.35, 0xf1f2f5, 0, .07 + i * .05, 0, g).rotation.y = (i % 3 - 1) * .09;
    box(.75, .02, .1, accent, -.05, .38, -.35, g);
    for (let i = 0; i < 4; i++) box(.8, .012, .05, 0x9aa0ac, 0, .375, -.1 + i * .17, g);
    const pencil = cyl(.055, .055, 1.2, 0xf2b705, .55, .43, .15, g); pencil.rotation.set(Math.PI / 2, 0, .35);
  }
  function flask(g, accent){
    const glass = mat(0xcfe8ff, { transparent:true, opacity:.35, roughness:.1 });
    mesh(new THREE.ConeGeometry(.6, 1, 24), glass, 0, .6, 0, g);
    mesh(new THREE.CylinderGeometry(.17, .17, .55, 20), glass, 0, 1.15, 0, g);
    mesh(new THREE.ConeGeometry(.45, .6, 24), mat(accent, { emissive:accent, emissiveIntensity:.3 }), 0, .4, 0, g);
    box(.8, .18, .6, 0x4f7cac, .55, .15, .45, g);
  }
  function folder(g, accent){
    box(1.4, .09, 1.1, accent, 0, .09, 0, g);
    box(.5, .09, .2, accent, -.4, .09, -.62, g);
    box(1.25, .09, .95, 0xf1f2f5, .03, .18, .02, g).rotation.y = .07;
    box(1.4, .07, 1.1, accent, 0, .27, .02, g).rotation.y = -.05;
  }
  const SHAPES = { '💻':laptop, '🤖':laptop, '📖':books, '📘':books, '🌍':books, '🧮':papers, '📝':papers, '📊':papers, '🧪':flask };

  /* Object + progress ring. The filled part of the ring is the assignment's progress. */
  function buildItem(t, color){
    const group = new THREE.Group(), model = new THREE.Group();
    const flat = (geo, c, opacity, y) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color:c, transparent:true, opacity, side:THREE.DoubleSide, depthWrite:false }));
      m.rotation.x = -Math.PI / 2; m.position.y = y; group.add(m); return m;
    };
    flat(new THREE.RingGeometry(1.05, 1.24, 48), color, .32, .11);
    if (t.progress > 0) flat(new THREE.RingGeometry(1.05, 1.24, 48, 1, Math.PI / 2, -Math.PI * 2 * t.progress / 100), color, .95, .12);
    const halo = flat(new THREE.RingGeometry(1.33, 1.41, 48), 0xffffff, .9, .13);
    (SHAPES[t.emoji] || folder)(model, new THREE.Color(color).getHex());
    group.add(model);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1.7, 12), new THREE.MeshBasicMaterial({ visible:false }));
    hit.position.y = .85; hit.userData.id = t.id; group.add(hit);
    return { group, model, halo, hit };
  }
  function dispose(obj){
    scene.remove(obj);
    obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }

  /* ---------------- sync with the queue ---------------- */
  const items = new Map(), leaving = [];
  let hoverId = null;

  function slot(i, n){
    const cols = n <= 5 ? n : Math.ceil(n / Math.ceil(n / 6)), rows = Math.ceil(n / cols);
    const dx = Math.min(3.6, 14.4 / cols), dz = Math.min(3.2, 7.2 / rows);
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), c = i - r * cols;
    return { x:(c - (inRow - 1) / 2) * dx, z:(r - (rows - 1) / 2) * dz + .4, scale:Math.min(1.25, dx / 2.85, dz / 2.7),
      below:rows > 1 && r === rows - 1 };      // front row labels sit under their object
  }

  function removeItem(id){
    const it = items.get(id); items.delete(id);
    it.label.remove();
    const how = window.lastTaskAction && window.lastTaskAction.id === id ? window.lastTaskAction.act : 'del';
    if (calm) return dispose(it.group);
    leaving.push({ group:it.group, how, age:0, scale:it.group.scale.x });
  }

  function sync(){
    const live = new Set(ranking.map(t => t.id));
    for (const id of [...items.keys()]) if (!live.has(id)) removeItem(id);

    labelsEl.classList.toggle('crowded', ranking.length > 6);
    ranking.forEach((t, i) => {
      const out = results.get(t.id).outputs, term = OUTPUTS.priorityScore.terms[out.priorityScore.winner];
      const sig = [t.emoji, term.c, t.progress].join('|');
      const pos = slot(i, ranking.length);
      let it = items.get(t.id);
      if (!it || it.sig !== sig){
        const built = buildItem(t, term.c);
        if (it){ built.group.position.copy(it.group.position); built.group.scale.copy(it.group.scale); dispose(it.group); }
        else { built.group.position.set(pos.x, 0, pos.z); built.group.scale.setScalar(calm ? pos.scale : .01); }
        scene.add(built.group);
        const label = it ? it.label : labelsEl.appendChild(Object.assign(document.createElement('button'), { type:'button', className:'dlabel' }));
        label.dataset.id = t.id;
        it = { ...built, label, sig };
        items.set(t.id, it);
      }
      it.target = pos; it.index = i; it.hot = out.priorityScore.winner === 'Critical';
      it.halo.visible = t.id === state.selectedId;
      it.label.setAttribute('aria-pressed', t.id === state.selectedId);
      it.label.style.setProperty('--c', term.c);
      it.label.innerHTML = `<span class="dl-top"><b>#${i + 1}</b><span class="dl-name">${esc(t.name)}</span><em>${out.priorityScore.crisp.toFixed(0)}</em></span>
        <span class="dl-sub">${t.deadline.toFixed(1)}d left · ${t.progress}% done</span><span class="dl-bar"><i style="width:${t.progress}%"></i></span>`;
    });

    if (ranking.length){ const p = slot(0, ranking.length); lamp.target.position.set(p.x, 0, p.z); }
    lamp.visible = ranking.length > 0;
    renderPanel();
  }

  function renderPanel(){
    const t = selTask();
    if (!t){
      panel.innerHTML = `<h3>Your desk is clear</h3><p class="dp-note">Add an assignment and it will appear here.</p>
        <button type="button" class="btn primary" data-desk="add">Add Assignment</button>`;
      return;
    }
    const r = results.get(t.id), o = r.outputs, rank = ranking.findIndex(x => x.id === t.id) + 1;
    const top = r.firings.filter(f => f.alpha > 0).sort((a, b) => b.alpha - a.alpha)[0];
    const label = k => esc(OUTPUTS[k].terms[o[k].winner].label);
    panel.innerHTML = `
      <div class="dp-rank">Priority #${rank} of ${ranking.length}</div>
      <h3>${esc(t.emoji || '')} ${esc(t.name)}</h3>
      <div class="dp-score"><b style="color:${OUTPUTS.priorityScore.terms[o.priorityScore.winner].c}">${o.priorityScore.crisp.toFixed(1)}</b>${badge('priorityScore', o.priorityScore.winner)}</div>
      <dl>
        <div><dt>Due in</dt><dd>${t.deadline.toFixed(1)} days</dd></div>
        <div><dt>Worth</dt><dd>${t.weightage}%</dd></div>
        <div><dt>Done</dt><dd>${t.progress}%</dd></div>
        <div><dt>Difficulty</dt><dd>${(+t.difficulty).toFixed(1)}/10</dd></div>
        <div><dt>Study today</dt><dd>${o.studyBlock.crisp.toFixed(1)} h</dd></div>
        <div><dt>Late risk</dt><dd>${label('lateRisk')}</dd></div>
      </dl>
      <p class="dp-note"><b>${label('strategyMode')}.</b> ${top ? esc(top.rule.why) : ''}</p>
      <div class="dp-actions">
        <button type="button" class="btn primary" data-desk="done">Submit</button>
        <button type="button" class="btn" data-desk="edit">Edit</button>
        <button type="button" class="btn danger" data-desk="del">Delete</button>
      </div>
      <button type="button" class="dp-more" data-desk="more">See full explanation ↓</button>`;
  }

  /* ---------------- interaction ---------------- */
  function select(id){ state.selectedId = id; save(); schedule(); }

  labelsEl.addEventListener('click', e => { const b = e.target.closest('.dlabel'); if (b) select(b.dataset.id); });
  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-desk]'); if (!b) return;
    const a = b.dataset.desk, t = selTask();
    if (a === 'add') return openTaskModal(null);
    if (a === 'more') return $('#explain').closest('.card').scrollIntoView({ behavior:calm ? 'auto' : 'smooth', block:'start' });
    if (t) taskAction(a, t.id, items.get(t.id).label.getBoundingClientRect());
  });
  $('#deskAdd').addEventListener('click', () => openTaskModal(null));

  const view = { yaw:0, pitch:.66, zoom:1 };
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  function pick(e){
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects([...items.values()].map(i => i.hit))[0];
    return hit ? hit.object.userData.id : null;
  }
  let drag = null;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { drag = { x:e.clientX, y:e.clientY, moved:0 }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!drag){ hoverId = pick(e); cv.style.cursor = hoverId ? 'pointer' : 'grab'; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    view.yaw = clamp(view.yaw - dx * .005, -.8, .8);
    view.pitch = clamp(view.pitch + dy * .004, .3, 1.25);
  });
  cv.addEventListener('pointerup', e => { if (drag && drag.moved < 6){ const id = pick(e); if (id) select(id); } drag = null; });
  cv.addEventListener('pointercancel', () => drag = null);
  $('#deskTools').addEventListener('click', e => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    if (b.dataset.view === 'reset') Object.assign(view, { yaw:0, pitch:.66, zoom:1 });
    else view.zoom = clamp(view.zoom * (b.dataset.view === 'in' ? .85 : 1.18), .55, 1.5);
  });

  /* ---------------- layout + render loop ---------------- */
  let W = 0, H = 0, dist = 18;
  function resize(){
    W = stage.clientWidth; H = stage.clientHeight;
    renderer.setSize(W, H);
    const side = getComputedStyle(panel).position === 'absolute' ? panel.offsetWidth + 14 : 0;
    camera.aspect = W / H;
    camera.setViewOffset(W, H, side / 2, 0, W, H);          // centre the desk in the space left of the panel
    dist = Math.max(15, 16.5 / (2 * Math.tan(camera.fov * Math.PI / 360) * Math.max(.3, (W - side) / H)));
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  const v3 = new THREE.Vector3(), clockT = new THREE.Clock();
  function frame(){
    const dt = Math.min(clockT.getDelta(), .05), time = clockT.elapsedTime, ease = calm ? 1 : 1 - Math.pow(.001, dt);
    const d = dist * view.zoom;
    camera.position.set(Math.sin(view.yaw) * Math.cos(view.pitch) * d, Math.sin(view.pitch) * d + .6, Math.cos(view.yaw) * Math.cos(view.pitch) * d);
    camera.lookAt(0, .9, -.6);
    camera.updateMatrixWorld();

    for (const [id, it] of items){
      const g = it.group;
      g.position.x += (it.target.x - g.position.x) * ease;
      g.position.z += (it.target.z - g.position.z) * ease;
      g.scale.setScalar(g.scale.x + (it.target.scale - g.scale.x) * ease);
      const active = id === state.selectedId || id === hoverId;
      const lift = active ? .22 : (it.hot && !calm ? Math.abs(Math.sin(time * 2.4)) * .12 : 0);   // critical work bounces
      it.model.position.y += (lift - it.model.position.y) * ease;

      const s = g.scale.x, below = it.target.below;
      if (below) v3.set(g.position.x, 0, g.position.z + 1.45 * s);
      else v3.set(g.position.x, (2 + (it.index % 2) * .85) * s, g.position.z);
      v3.project(camera);
      const half = it.label.offsetWidth / 2, h = it.label.offsetHeight;
      const x = clamp((v3.x + 1) / 2 * W, half + 4, W - half - 4);
      const y = clamp((1 - v3.y) / 2 * H - (below ? (it.index % 2 ? -h * .55 : 0) : h), 4, H - h - 4);
      it.label.style.transform = `translate(${x - half}px, ${y}px)`;
      it.label.style.zIndex = active ? 3 : 1;
    }

    for (let i = leaving.length - 1; i >= 0; i--){
      const l = leaving[i]; l.age += dt;
      const p = Math.min(1, l.age / .8);
      if (l.how === 'done'){ l.group.position.y = p * p * 5; l.group.rotation.y += dt * 6; }   // submitted: flies up
      else { l.group.rotation.z = p * 1.2; l.group.position.y = -p * .4; }                     // deleted: topples away
      l.group.scale.setScalar(Math.max(.01, l.scale * (1 - p)));
      if (p === 1){ dispose(l.group); leaving.splice(i, 1); }
    }
    renderer.render(scene, camera);
  }

  let visible = true;
  new IntersectionObserver(([e]) => visible = e.isIntersecting).observe(stage);
  renderer.setAnimationLoop(() => { if (visible) frame(); });

  document.addEventListener('sf:update', sync);
  sync();
})();
