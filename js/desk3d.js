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
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  /* ---------------- building blocks ---------------- */
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  const mat = (color, { emissive, ...o } = {}) => new THREE.MeshStandardMaterial({ color:lin(color), roughness:.75, metalness:.05, ...(emissive != null ? { emissive:lin(emissive) } : {}), ...o });
  function mesh(geo, material, x = 0, y = 0, z = 0, parent = scene){
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  const asMat = c => c && c.isMaterial ? c : mat(c);              // every helper takes a colour or a ready material
  const box = (w, h, d, c, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), asMat(c), x, y, z, parent);
  const cyl = (rt, rb, h, c, x, y, z, parent) => mesh(new THREE.CylinderGeometry(rt, rb, h, 32), asMat(c), x, y, z, parent);
  const ball = (r, c, x, y, z, parent) => mesh(new THREE.SphereGeometry(r, 20, 14), asMat(c), x, y, z, parent);
  /* Box with rounded corners (seen from above) and softened edges. */
  function rbox(w, h, d, r, c, x, y, z, parent){
    const b = Math.min(.06, h * .3), W = w / 2 - b, D = d / 2 - b, s = new THREE.Shape();
    r = Math.min(r, W, D);
    s.moveTo(-W + r, -D); s.lineTo(W - r, -D); s.absarc(W - r, -D + r, r, -Math.PI / 2, 0); s.lineTo(W, D - r); s.absarc(W - r, D - r, r, 0, Math.PI / 2);
    s.lineTo(-W + r, D); s.absarc(-W + r, D - r, r, Math.PI / 2, Math.PI); s.lineTo(-W, -D + r); s.absarc(-W + r, -D + r, r, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth:h - 2 * b, bevelThickness:b, bevelSize:b, bevelSegments:3, curveSegments:6 });
    g.rotateX(-Math.PI / 2); g.center();
    return mesh(g, asMat(c), x, y, z, parent);
  }
  /* Round bar between two points. */
  function rod(a, b, r, c, parent){
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A);
    const m = cyl(r, r, dir.length(), c, 0, 0, 0, parent);
    m.position.copy(A).addScaledVector(dir, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  }

  /* ---------------- textures, all drawn in code (no image files) ---------------- */
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  function tex(w, h, draw, rx = 0, ry = 0){
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (rx){ t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
    return t;
  }
  function grain(g, x, y, w, h, n){                              // fine lines along x
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let i = 0; i < n; i++){
      const y0 = y + rnd() * h, amp = rnd() * 5, ph = rnd() * 6;
      g.strokeStyle = rnd() < .6 ? `rgba(60,30,10,${.05 + rnd() * .16})` : `rgba(255,240,215,${.04 + rnd() * .12})`; g.lineWidth = .5 + rnd() * 1.6;
      g.beginPath(); for (let k = 0; k <= 16; k++) g.lineTo(x + w * k / 16, y0 + Math.sin(k * .45 + ph) * amp); g.stroke();
    }
    g.restore();
  }
  const woodDraw = (g, w, h) => { g.fillStyle = '#e8dccb'; g.fillRect(0, 0, w, h); grain(g, 0, 0, w, h, 150); };
  const woodH = tex(512, 256, woodDraw), woodV = tex(512, 256, woodDraw, 1, 1);
  woodV.center.set(.5, .5); woodV.rotation = Math.PI / 2;
  const wood = (c, vertical) => mat(c, { map:vertical ? woodV : woodH, roughness:.6 });
  const OAK = wood(0x946b4c), OAKV = wood(0x946b4c, true), WALNUT = wood(0x6b4630), WALNUTV = wood(0x6b4630, true);
  const METAL = mat(0x2a2d35, { roughness:.35, metalness:.6 }), BRASS = mat(0xd0a04a, { roughness:.3, metalness:.55 });
  const glow = tex(128, 128, (g, w) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  function halo(color, size, opacity, x, y, z, parent = scene){
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map:glow, color:lin(color), opacity, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false }));
    s.position.set(x, y, z); s.scale.setScalar(size); parent.add(s); return s;
  }
  const ticks = [];                                              // room animations, called with the time in seconds

  /* ---------------- light ---------------- */
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  scene.background = lin(0x0b0c11);
  scene.add(new THREE.HemisphereLight(lin(0xc3ccff), lin(0x8a6a50), .5));
  const sun = new THREE.DirectionalLight(lin(0xffe6c8), .62);
  sun.position.set(13, 32, 20); sun.target.position.set(0, 0, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left:-27, right:27, top:24, bottom:-24, near:5, far:70 });
  scene.add(sun, sun.target);

  /* ---------------- room shell ---------------- */
  const FLOOR = -5.5, CEIL = 11, RX = 24, RZ = 24;
  function plane(w, h, material, x, y, z, rx, ry){              // one-sided, so the overhead camera sees through walls it is behind
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true; scene.add(m); return m;
  }
  const floorTex = tex(1024, 1024, (g, w, h) => {
    const rows = 8, rh = h / rows;
    for (let r = 0; r < rows; r++){
      const cut = w * (.2 + rnd() * .6);
      [[0, cut], [cut, w - cut]].forEach(([x, len]) => {
        g.fillStyle = `hsl(${24 + rnd() * 6},${34 + rnd() * 8}%,${32 + rnd() * 9}%)`; g.fillRect(x, r * rh, len, rh);
        grain(g, x, r * rh, len, rh, 45);
        g.fillStyle = 'rgba(15,8,4,.75)'; g.fillRect(x, r * rh, 3, rh);
      });
      g.fillStyle = 'rgba(15,8,4,.75)'; g.fillRect(0, r * rh, w, 3);
    }
  }, 4, 2.5);
  plane(48, 30, mat(0xffffff, { map:floorTex, roughness:.5 }), 0, FLOOR, 9, -Math.PI / 2, 0);
  const wallTex = tex(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++){ g.fillStyle = `rgba(0,0,0,${rnd() * .05})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } }, 6, 3);
  const WALL = mat(0x46506a, { map:wallTex, roughness:.95 }), PANEL = mat(0x2e3547, { roughness:.8 }), TRIM = mat(0x3d4559, { roughness:.6 });
  plane(48, 30, mat(0x59607a, { roughness:1 }), 0, CEIL, 9, Math.PI / 2, 0);
  const walls = [[48, 0, -6.05, 0], [30, -RX, 9, Math.PI / 2], [30, RX, 9, -Math.PI / 2], [48, 0, RZ, Math.PI]];
  walls.forEach(([w, x, z, ry]) => {
    plane(w, 16.5, WALL, x, 2.75, z, 0, ry);
    const nx = Math.sin(ry), nz = Math.cos(ry), at = (o, h, y, m) => plane(w, h, m, x + nx * o, y, z + nz * o, 0, ry);
    at(.03, 4.4, FLOOR + 2.2, PANEL); at(.06, .22, FLOOR + 4.45, TRIM); at(.06, .8, FLOOR + .4, TRIM); at(.06, .35, CEIL - .17, TRIM);
  });
  // ceiling light, also one-sided
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.7, 40), new THREE.MeshBasicMaterial({ color:lin(0xffedd0) }));
  disc.rotation.x = Math.PI / 2; disc.position.set(0, CEIL - .06, 9); scene.add(disc);
  const roomLight = new THREE.PointLight(lin(0xffdfb5), .75, 60); roomLight.position.set(0, CEIL - 2.5, 9); scene.add(roomLight);

  // rug
  const rugTex = tex(1024, 720, (g, w, h) => {
    g.fillStyle = '#4a2c35'; g.fillRect(0, 0, w, h);
    [[16, '#a8926f', 8], [40, '#2b3154', 26], [68, '#a8926f', 5]].forEach(([i, c, lw]) => { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(i, i, w - 2 * i, h - 2 * i); });
    for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++){
      const cx = 122 + x * 111.5, cy = 118 + y * 121, d = (s, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(cx, cy - s); g.lineTo(cx + s * .8, cy); g.lineTo(cx, cy + s); g.lineTo(cx - s * .8, cy); g.fill(); };
      d(46, '#2b3148'); d(26, '#8f5f4c'); d(12, '#cdb68f');
    }
    for (let i = 0; i < 9000; i++){ g.fillStyle = `rgba(0,0,0,${rnd() * .16})`; g.fillRect(rnd() * w, rnd() * h, 3, 1); }
  });
  const rug = plane(26, 18, mat(0xffffff, { map:rugTex, roughness:1 }), 0, FLOOR + .04, 4, -Math.PI / 2, 0);
  rug.material.polygonOffset = true; rug.material.polygonOffsetFactor = -1;

  /* ---------------- desk ---------------- */
  const deskTex = tex(1024, 512, (g, w, h) => { woodDraw(g, w, h); grain(g, 0, 0, w, h, 220); }, 1 / 17, 1 / 9.5);
  deskTex.offset.set(.5, .5);
  rbox(17, .5, 9.5, .35, mat(0x9a7050, { map:deskTex, roughness:.45 }), 0, -.26, 0);
  rbox(15, .05, 7.8, .3, mat(0x2a3247, { roughness:.95 }), 0, .015, .15);
  for (const x of [-7.8, 7.8]) for (const z of [-4, 4]) if (x < 0) box(.5, 5, .5, WALNUTV, x, -3, z);
  box(3.4, 4.99, 8.4, WALNUTV, 6.4, -3, 0);                     // drawer unit on the right
  [-1.35, -2.9, -4.45].forEach(y => { box(3, 1.4, .1, OAK, 6.4, y, 4.23); rod([5.8, y, 4.42], [7, y, 4.42], .06, BRASS); });
  box(11, 2.6, .15, WALNUT, -1.6, -1.9, -3.9);                  // back panel

  // mugs and pen pot
  [[6.9, -3.1, 0xe9e4da], [7.6, -2.2, 0xe25555]].forEach(([x, z, c]) => {
    const m = mat(c, { roughness:.3 });
    cyl(.32, .27, .62, m, x, .35, z); cyl(.27, .27, .02, 0x2b170d, x, .665, z);
    mesh(new THREE.TorusGeometry(.17, .045, 10, 24), m, x + .34, .36, z);
  });
  cyl(.34, .34, .75, METAL, 5.7, .4, -3.5);
  [[0xf2b705, -.12, .1], [0xe25555, .1, -.05], [0x4f8fd0, .02, .16], [0x3f9e66, -.05, -.14]].forEach(([c, a, b]) => rod([5.7 + a, .3, -3.5 + b], [5.7 + a * 2.6, 1.45, -3.5 + b * 2.4], .045, c));

  // desk lamp: the head turns to face the #1 priority
  cyl(.7, .78, .16, METAL, -7.3, .1, -3.5); rod([-7.3, .1, -3.5], [-7.9, 2.5, -3.8], .07, BRASS); ball(.13, METAL, -7.9, 2.5, -3.8);
  rod([-7.9, 2.5, -3.8], [-6.5, 4.2, -3.1], .07, BRASS); ball(.15, METAL, -6.5, 4.2, -3.1);
  const lampHead = new THREE.Group(); lampHead.position.set(-6.5, 4.2, -3.1); scene.add(lampHead);
  const shade = mesh(new THREE.CylinderGeometry(.22, .72, .95, 32, 1, true).rotateX(-Math.PI / 2), mat(0xc94f4f, { side:THREE.DoubleSide, roughness:.35, metalness:.3 }), 0, 0, .3, lampHead);
  shade.castShadow = false;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.24, 16, 12), new THREE.MeshBasicMaterial({ color:lin(0xffe7ba) })); bulb.position.z = .42; lampHead.add(bulb);
  const bulbGlow = halo(0xffc878, 2.4, .5, 0, 0, .6, lampHead);
  const lamp = new THREE.SpotLight(lin(0xffd9a0), 3.2, 30, .36, .75, 1);
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -.001; lamp.shadow.camera.near = 1;
  lamp.position.copy(lampHead.position); scene.add(lamp, lamp.target);
  function aimLamp(x, z){ lamp.target.position.set(x, 0, z); lampHead.lookAt(x, 0, z); }

  /* ---------------- back wall ---------------- */
  // pin board with the live top four
  box(6, 2.9, .12, OAK, -2.5, 3.25, -5.98);
  const cork = tex(512, 256, (g, w, h) => { g.fillStyle = '#c1935f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 6000; i++){ g.fillStyle = rnd() < .5 ? `rgba(80,45,15,${rnd() * .35})` : `rgba(255,225,175,${rnd() * .3})`; g.fillRect(rnd() * w, rnd() * h, 3, 2); } });
  box(5.7, 2.6, .06, mat(0xffffff, { map:cork, roughness:1 }), -2.5, 3.25, -5.9);
  const PAPER = ['#fff1a0', '#b5e3ff', '#ffc6d0', '#cdf2c2'];
  const notes = PAPER.map((color, i) => {
    const t = tex(256, 256, () => {}), x = -4.6 + i * 1.4, y = 3.2 + (i % 2 ? .22 : -.1);
    const m = mesh(new THREE.PlaneGeometry(1.24, 1.24), mat(0xffffff, { map:t, roughness:.95 }), x, y, -5.84);
    m.rotation.z = (i % 2 ? 1 : -1) * .05;
    const pin = ball(.07, [0xe25555, 0x4f8fd0, 0x3f9e66, 0xf2b705][i], x, y + .52, -5.79);
    return { t, m, pin, color, text:'' };
  });
  function drawNotes(){
    notes.forEach((n, i) => {
      const t = ranking[i], text = t ? `${i + 1}|${t.name}|${t.deadline}` : '';
      n.m.visible = n.pin.visible = !!t;
      if (!t || n.text === text) return;
      n.text = text;
      const g = n.t.image.getContext('2d'), font = '"Segoe Print","Bradley Hand","Comic Sans MS",cursive';
      g.fillStyle = n.color; g.fillRect(0, 0, 256, 256); g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(0, 0, 256, 50);
      g.fillStyle = '#2a2430'; g.textBaseline = 'top'; g.font = `bold 46px ${font}`; g.fillText('#' + (i + 1), 16, 42);
      g.font = `bold 27px ${font}`;
      const lines = ['']; for (const w of t.name.split(' ')){ const cur = lines[lines.length - 1]; if (cur && g.measureText(cur + ' ' + w).width > 226) lines.push(w); else lines[lines.length - 1] = cur ? cur + ' ' + w : w; }
      lines.slice(0, 3).forEach((l, k) => g.fillText(k === 2 && lines.length > 3 ? l + '…' : l, 16, 104 + k * 34, 226));
      g.fillStyle = '#b3323c'; g.fillText(`${t.deadline.toFixed(1)} days`, 16, 210);
      n.t.needsUpdate = true;
    });
  }
  // clock showing the real time
  const face = tex(256, 256, (g) => {
    g.fillStyle = '#f4efe4'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.fillStyle = '#2a2d35';
    for (let i = 0; i < 60; i++){ g.save(); g.rotate(i * Math.PI / 30); g.fillRect(i % 5 ? -1 : -3, -116, i % 5 ? 2 : 6, i % 5 ? 8 : 20); g.restore(); }
  });
  cyl(1.08, 1.08, .16, METAL, 2.2, 3.7, -5.95).rotation.x = Math.PI / 2;
  mesh(new THREE.CircleGeometry(.98, 48), mat(0xffffff, { map:face }), 2.2, 3.7, -5.86).castShadow = false;
  const hand = (w, l, c, z) => { const p = new THREE.Group(); p.position.set(2.2, 3.7, z); scene.add(p); box(w, l, .02, c, 0, l / 2 - .1, 0, p).castShadow = false; return p; };
  const hH = hand(.09, .62, 0x22252c, -5.83), hM = hand(.06, .88, 0x22252c, -5.81), hS = hand(.025, .95, 0xe03c3c, -5.79);
  ticks.push(() => { const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60; hS.rotation.z = -s * Math.PI / 30; hM.rotation.z = -m * Math.PI / 30; hH.rotation.z = -(d.getHours() % 12 + m / 60) * Math.PI / 6; });

  function plant(x, y, z, s, n){
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
    mesh(new THREE.LatheGeometry([[0, 0], [.62, 0], [.85, 1.25], [.95, 1.25], [.95, 1.5], [.8, 1.5], [.78, 1.3], [0, 1.3]].map(p => new THREE.Vector2(...p)), 28), mat(0xc4683f, { side:THREE.DoubleSide }), 0, 0, 0, g);
    const greens = [0x3f9e5c, 0x2f8050, 0x59b56a].map(c => mat(c, { roughness:.55 }));
    for (let i = 0; i < n; i++){
      const stem = new THREE.Group(), len = 1.5 + rnd() * 1.1;
      stem.position.y = 1.3; stem.rotation.set(0, i * 2.4, .2 + (i / n) * .95, 'YXZ'); g.add(stem);
      mesh(new THREE.SphereGeometry(1, 12, 10), greens[i % 3], 0, len * .75, 0, stem).scale.set(.07, len * .75, .34);
    }
    return g;
  }
  const BOOKS = [0x4a78b0, 0xd0a02c, 0xb8443f, 0x3c8c68, 0x7a5abf, 0xd8c69e, 0x30374f].map(c => mat(c, { roughness:.7 })), GILT = mat(0xe8cf8a, { roughness:.4, metalness:.3 });
  rbox(4.4, .16, 1, .1, OAK, 6, 2.6, -5.5);
  let bx = 4.05;
  for (let i = 0; i < 8; i++){ const w = .2 + rnd() * .14, h = .95 + rnd() * .45; box(w, h, .7, BOOKS[i % 7], bx + w / 2, 2.69 + h / 2, -5.55); box(w + .01, .05, .71, GILT, bx + w / 2, 2.69 + h * .8, -5.55); bx += w + .025; }
  plant(7.4, 2.68, -5.5, .32, 11);

  // neon sign
  const neon = tex(1024, 256, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 700 128px "Segoe Script","Brush Script MT",cursive'; g.lineJoin = 'round';
    [[44, .5], [22, .8]].forEach(([b, a]) => { g.shadowColor = '#ff4d4d'; g.shadowBlur = b; g.strokeStyle = `rgba(255,80,80,${a})`; g.lineWidth = 7; g.strokeText('StudyFirst', w / 2, h / 2); });
    g.shadowBlur = 0; g.strokeStyle = '#ffd9d4'; g.lineWidth = 3; g.strokeText('StudyFirst', w / 2, h / 2);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map:neon, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false }));
  sign.position.set(0, 7.4, -5.9); scene.add(sign);
  halo(0xff4a4a, 13, .16, 0, 7.4, -5.8).scale.set(15, 7, 1);

  /* ---------------- window corner ---------------- */
  const city = tex(1024, 768, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#0a1030'); sky.addColorStop(.55, '#2c3a78'); sky.addColorStop(1, '#c0708a'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++){ g.fillStyle = `rgba(255,255,255,${rnd()})`; g.fillRect(rnd() * w, rnd() * h * .5, 2, 2); }
    g.shadowColor = '#fff6d8'; g.shadowBlur = 60; g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(760, 150, 48, 0, 7); g.fill(); g.shadowBlur = 0;
    [['#38406e', 300, .25], ['#171c38', 210, .5]].forEach(([c, top, lit]) => {
      for (let x = -20; x < w;){
        const bw = 55 + rnd() * 75, bh = top * (.6 + rnd() * .9); g.fillStyle = c; g.fillRect(x, h - bh, bw, bh);
        for (let y = h - bh + 12; y < h - 8; y += 18) for (let k = x + 9; k < x + bw - 12; k += 16) if (rnd() < lit * .7){ g.fillStyle = rnd() < .8 ? '#ffd98a' : '#a8d4ff'; g.fillRect(k, y, 7, 9); }
        x += bw + rnd() * 12;
      }
    });
  });
  const pane = plane(8.6, 6.6, new THREE.MeshBasicMaterial({ map:city }), -RX + .1, 3.2, 8, 0, Math.PI / 2); pane.receiveShadow = false;
  const FRAME = mat(0xd9d3c7, { roughness:.5 });
  [[-.1, 9], [6.5, 9]].forEach(([y, w]) => box(.4, .3, w, FRAME, -RX + .2, y, 8));
  [3.6, 8, 12.4].forEach(z => box(.35, 6.7, z === 8 ? .16 : .3, FRAME, -RX + .2, 3.2, z)); box(.3, .14, 8.8, FRAME, -RX + .2, 3.2, 8);
  rbox(1.1, .2, 9.8, .1, FRAME, -RX + .5, -.35, 8);
  const winLight = new THREE.PointLight(lin(0x8fa8ff), 1.1, 26); winLight.position.set(-RX + 3, 4, 8); scene.add(winLight);
  const cloth = mat(0x8c3b44, { side:THREE.DoubleSide, roughness:.95 });
  [2.5, 13.5].forEach(z => {
    const g = new THREE.PlaneGeometry(2.6, 11.4, 40, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * .22);
    g.computeVertexNormals(); mesh(g, cloth, -RX + .85, 1.75, z).rotation.y = Math.PI / 2;
  });
  rod([-RX + .85, 7.5, .8], [-RX + .85, 7.5, 15.2], .1, BRASS);
  const patch = tex(256, 256, (g) => { const l = g.createLinearGradient(0, 0, 256, 0); l.addColorStop(0, 'rgba(150,175,255,.5)'); l.addColorStop(1, 'rgba(150,175,255,0)'); g.fillStyle = l; [[8, 8], [8, 132], [132, 8], [132, 132]].forEach(([x, y]) => g.fillRect(x, y, 116, 116)); });
  const beam = plane(8, 8.4, new THREE.MeshBasicMaterial({ map:patch, transparent:true, opacity:.45, blending:THREE.AdditiveBlending, depthWrite:false }), -18.6, FLOOR + .05, 8, -Math.PI / 2, 0); beam.receiveShadow = false;

  // reading chair and floor lamp
  const nook = new THREE.Group(); nook.position.set(-17.5, FLOOR, 16.5); nook.rotation.y = 2.2; scene.add(nook);
  const VELVET = mat(0x3f6b63, { roughness:.95 }), VELVET2 = mat(0x4c7f75, { roughness:.95 });
  rbox(4.4, 1.3, 4, .5, VELVET, 0, 1.4, 0, nook); rbox(3, .7, 3.2, .4, VELVET2, 0, 2.3, .3, nook);
  const backrest = rbox(4.4, 1, 4.6, .9, VELVET, 0, 3.6, -1.7, nook); backrest.rotation.x = Math.PI / 2 - .14;
  for (const x of [-1.95, 1.95]) rbox(.8, 1.5, 3.8, .35, VELVET, x, 2.6, .1, nook);
  for (const x of [-1.7, 1.7]) for (const z of [-1.5, 1.5]) cyl(.14, .09, .8, WALNUTV, x, .4, z, nook);
  rbox(1.7, .5, 1.7, .4, 0xd98b5f, -.5, 3.2, -.75, nook).rotation.set(1.2, 0, .15);
  const fl = [-21.3, 12.9 + 5.6];
  cyl(.9, 1, .18, METAL, fl[0], FLOOR + .1, fl[1]); rod([fl[0], FLOOR, fl[1]], [fl[0], 3.6, fl[1]], .08, BRASS);
  const shade2 = mesh(new THREE.CylinderGeometry(.8, 1.25, 1.7, 32, 1, true), mat(0xf3dcb4, { emissive:0xffb765, emissiveIntensity:.75, side:THREE.DoubleSide }), fl[0], 3.9, fl[1]); shade2.castShadow = false;
  const nookLight = new THREE.PointLight(lin(0xffb870), 1.5, 20); nookLight.position.set(fl[0], 3.6, fl[1]); scene.add(nookLight);
  plant(-RX + 2.3, FLOOR, RZ - 1.9, 1.25, 20);

  /* ---------------- right wall: door and bookcase ---------------- */
  box(.3, 11.6, 5.8, FRAME, RX - .1, FLOOR + 5.8, 1); box(.3, 11, 5, WALNUTV, RX - .2, FLOOR + 5.5, 1);
  for (const y of [2.9, 8]) for (const z of [-.1, 2.1]) box(.1, y < 5 ? 3.8 : 4.6, 1.7, OAKV, RX - .36, FLOOR + y, z);
  ball(.2, BRASS, RX - .62, FLOOR + 5.3, -.95); rod([RX - .62, FLOOR + 5.3, -.95], [RX - .3, FLOOR + 5.3, -.95], .08, BRASS);
  box(.2, 12, 9.4, WALNUTV, RX - .15, FLOOR + 6, 13);
  [8.3, 17.7].forEach(z => box(2.2, 12, .25, OAKV, RX - 1.2, FLOOR + 6, z)); box(2.4, .3, 9.9, OAK, RX - 1.2, FLOOR + 12, 13);
  for (let row = 0; row < 4; row++){
    const y = FLOOR + .4 + row * 2.9; box(2.1, .2, 9.2, OAK, RX - 1.2, y, 13);
    const gap = 9 + rnd() * 5;
    for (let z = 8.55; z < 17.2;){
      if (z > gap && z < gap + 2){ z += 2; continue; }           // space for an ornament
      const w = .3 + rnd() * .3, h = 1.7 + rnd() * .75, m = BOOKS[Math.floor(rnd() * 7)];
      box(1.5, h, w, m, RX - 1.3, y + .1 + h / 2, z + w / 2); box(1.51, .07, w + .01, GILT, RX - 1.3, y + .1 + h * .82, z + w / 2); z += w + .03;
    }
    const oz = gap + 1.2, oy = y + .1;
    if (row % 2) plant(RX - 1.4, oy, oz, .42, 10); else { cyl(.35, .45, .3, WALNUT, RX - 1.4, oy + .15, oz); mesh(new THREE.TorusKnotGeometry(.36, .12, 70, 10), BRASS, RX - 1.4, oy + .9, oz); }
  }

  /* ---------------- front wall: posters drawn from the real fuzzy system ---------------- */
  function poster(x, w, h, draw){
    plane(w + .4, h + .4, OAKV, x, 4, RZ - .08, 0, Math.PI);
    plane(w, h, mat(0xffffff, { map:tex(768, Math.round(768 * h / w), draw), roughness:.9 }), x, 4, RZ - .12, 0, Math.PI);
  }
  const title = (g, a, b) => { g.fillStyle = '#f4efe4'; g.fillRect(0, 0, 768, 2000); g.fillStyle = '#23263a'; g.font = '700 54px Georgia,serif'; g.fillText(a, 56, 104); g.font = '28px Georgia,serif'; g.fillStyle = '#6c6f80'; g.fillText(b, 56, 150); };
  poster(7, 8, 6, (g, w, h) => {
    const V = INPUTS.deadline; title(g, 'Deadline', 'Imminent, Soon, Distant');
    for (const d of Object.values(V.terms)){
      const at = v => [56 + v / V.max * (w - 112), h - 70 - 320 * MamdaniFuzzyEngine.prototype.membership(d, v)];
      g.beginPath(); g.moveTo(56, h - 70); for (let i = 0; i <= 200; i++) g.lineTo(...at(V.max * i / 200)); g.lineTo(w - 56, h - 70); g.closePath();
      g.globalAlpha = .4; g.fillStyle = d.c; g.fill(); g.globalAlpha = 1; g.strokeStyle = d.c; g.lineWidth = 6; g.stroke();
    }
  });
  poster(-5, 6, 8, (g, w, h) => {
    title(g, 'Centre of gravity', 'Where the area balances');
    const base = h - 330, cx = 440; g.fillStyle = '#e25555'; g.beginPath(); g.moveTo(90, base); g.lineTo(230, base - 210); g.lineTo(380, base - 210); g.lineTo(440, base - 400); g.lineTo(600, base - 400); g.lineTo(690, base); g.fill();
    g.fillStyle = '#23263a'; g.fillRect(60, base, w - 120, 6); g.fillRect(cx - 3, base - 440, 6, 440); g.beginPath(); g.moveTo(cx, base + 6); g.lineTo(cx - 34, base + 66); g.lineTo(cx + 34, base + 66); g.fill();
    g.font = 'italic 58px Georgia,serif'; g.textAlign = 'center'; g.fillText('x* = Σ x·μ(x) / Σ μ(x)', w / 2, h - 130);
  });

  // office chair, pulled out beside the desk
  const chair = new THREE.Group(); chair.position.set(12.2, FLOOR, 7.8); chair.rotation.y = -2.2; scene.add(chair);
  const SEAT = mat(0x343a4e, { roughness:.9 });
  rbox(3, .5, 2.9, .6, SEAT, 0, 3.1, 0, chair); const cb = rbox(2.8, .4, 3.3, .7, SEAT, 0, 5.4, -1.5, chair); cb.rotation.x = Math.PI / 2 - .12;
  rod([0, 3, -1.2], [0, 4.6, -1.75], .12, METAL, chair); cyl(.14, .14, 2.3, METAL, 0, 1.8, 0, chair);
  for (let i = 0; i < 5; i++){ const a = i * Math.PI * .4, x = Math.cos(a) * 1.5, z = Math.sin(a) * 1.5; rod([0, .75, 0], [x, .45, z], .11, METAL, chair); ball(.22, 0x15171c, x, .22, z, chair); }

  // dust in the light
  if (!calm){
    const n = 110, p = new Float32Array(n * 3); for (let i = 0; i < n; i++){ p[i * 3] = (rnd() - .5) * 44; p[i * 3 + 1] = FLOOR + rnd() * 15; p[i * 3 + 2] = -5 + rnd() * 28; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const dust = new THREE.Points(g, new THREE.PointsMaterial({ map:glow, color:lin(0xffe2b8), size:.11, transparent:true, opacity:.45, blending:THREE.AdditiveBlending, depthWrite:false })); scene.add(dust);
    ticks.push(t => { dust.position.set(Math.sin(t * .13) * .8, Math.sin(t * .09) * .7, Math.cos(t * .11) * .8); });
  }

  /* ---------------- assignment objects: one model per icon ---------------- */
  const hexCss = c => '#' + c.toString(16).padStart(6, '0');
  const screens = new Map();
  function screenTex(accent){
    if (!screens.has(accent)) screens.set(accent, tex(256, 160, (g, w, h) => {
      g.fillStyle = '#12141d'; g.fillRect(0, 0, w, h); g.fillStyle = hexCss(accent); g.fillRect(0, 0, w, 16);
      for (let i = 0; i < 9; i++){ let x = 14 + [0, 14, 28, 28, 14, 14, 28, 14, 0][i]; for (let k = 0; k < 3; k++){ const l = 18 + rnd() * 42; g.fillStyle = [hexCss(accent), '#cfd6e8', '#7f8bb0'][(i + k) % 3]; g.fillRect(x, 28 + i * 14, l, 6); x += l + 8; } }
    }));
    return screens.get(accent);
  }
  const keysTex = tex(256, 110, (g, w, h) => { g.fillStyle = '#2a2d36'; g.fillRect(0, 0, w, h); g.fillStyle = '#4a4e5c'; for (let y = 0; y < 5; y++) for (let x = 0; x < 13; x++) if (y < 4 || x < 3 || x > 9) g.fillRect(6 + x * 19, 6 + y * 21, 15, 16); g.fillRect(66, 90, 126, 16); });
  const ALU = 0xc3c8d2, PAPERW = 0xf6f3ea;
  function laptop(g, accent){
    const alu = mat(ALU, { roughness:.35, metalness:.4 });
    rbox(1.6, .1, 1.1, .1, alu, 0, .1, .12, g);
    const k = mesh(new THREE.PlaneGeometry(1.36, .56), mat(0xffffff, { map:keysTex }), 0, .156, -.02, g); k.rotation.x = -Math.PI / 2;
    box(.45, .008, .28, 0x9da3b0, 0, .152, .47, g);
    const lid = new THREE.Group(); lid.position.set(0, .15, -.42); lid.rotation.x = -.25; g.add(lid);
    rbox(1.6, .07, 1.05, .1, alu, 0, .53, 0, lid).rotation.x = Math.PI / 2;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.46, .91), new THREE.MeshBasicMaterial({ map:screenTex(accent) })); s.position.set(0, .53, .042); lid.add(s);
  }
  function robot(g, accent){
    const white = mat(0xe8eaf0, { roughness:.3 }), dark = mat(0x23262f, { roughness:.25 }), lit = () => mat(accent, { emissive:accent, emissiveIntensity:.9 });
    rbox(.8, .6, .6, .18, white, 0, .5, 0, g); cyl(.13, .13, .02, lit(), 0, .55, .31, g).rotation.x = Math.PI / 2;
    for (const x of [-.22, .22]) rbox(.26, .2, .42, .1, dark, x, .12, .04, g);
    for (const x of [-.52, .52]){ rod([x * .8, .7, 0], [x * 1.15, .4, .15], .075, dark, g); ball(.11, lit(), x * 1.17, .37, .16, g); }
    const head = new THREE.Group(); head.position.y = 1.12; g.add(head);
    rbox(1, .58, .66, .22, white, 0, 0, 0, head); rbox(.8, .38, .06, .03, dark, 0, 0, .33, head);
    for (const x of [-.19, .19]) ball(.085, lit(), x, .02, .36, head);
    rod([0, .28, 0], [0, .5, 0], .03, dark, head); ball(.08, lit(), 0, .54, 0, head);
    g.userData.tick = t => { head.rotation.y = Math.sin(t * .8) * .35; };
  }
  function books(g, accent){
    [[accent, 1.5, 1.08], [0x4a78b0, 1.38, 1], [0xd8b25a, 1.22, .92]].forEach(([c, w, d], i) => {
      const b = new THREE.Group(); b.position.y = .17 + i * .28; b.rotation.y = (i - 1) * .2; g.add(b);
      box(w, .035, d, c, 0, .115, 0, b); box(w, .035, d, c, 0, -.115, 0, b); box(.04, .26, d, c, -w / 2, 0, 0, b);
      box(w - .1, .2, d - .08, PAPERW, .01, 0, 0, b); box(.045, .262, .06, GILT, -w / 2, 0, d * .3, b); box(.045, .262, .06, GILT, -w / 2, 0, -d * .3, b);
    });
  }
  const pageTex = tex(256, 320, (g, w, h) => { g.fillStyle = '#f6f3ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#23263a'; g.fillRect(28, 30, 110, 12); g.fillStyle = '#a5a7b2'; for (let i = 0; i < 13; i++) g.fillRect(28, 64 + i * 18, i % 5 === 4 ? 110 : 196, 5); });
  function openBook(g, accent){
    rbox(1.9, .06, 1.3, .06, accent, 0, .08, 0, g);
    for (const s of [-1, 1]){
      const geo = new THREE.BoxGeometry(.88, .14, 1.18, 12, 1, 1), p = geo.attributes.position;   // pages curve up toward the spine
      for (let i = 0; i < p.count; i++){ const u = .5 - s * p.getX(i) / .88; if (p.getY(i) > 0) p.setY(i, .07 + Math.sin(Math.min(1, u * 1.15) * Math.PI * .85) * .11); }
      geo.computeVertexNormals();
      const paper = mat(PAPERW), page = mat(0xffffff, { map:pageTex });
      mesh(geo, [paper, paper, page, paper, paper, paper], s * .45, .18, 0, g);
    }
    box(.1, .01, 1.5, accent, .06, .3, .12, g);
  }
  const earth = tex(512, 256, (g, w, h) => {
    g.fillStyle = '#3f86c6'; g.fillRect(0, 0, w, h); g.fillStyle = '#62b06a';
    [[95, 75, 48, 34], [130, 105, 20, 22], [150, 165, 26, 44], [262, 75, 30, 22], [275, 135, 32, 46], [365, 80, 74, 38], [385, 118, 26, 24], [440, 178, 30, 18]].forEach(([x, y, a, b]) => { for (let k = 0; k < 7; k++){ g.beginPath(); g.ellipse(x + (rnd() - .5) * a, y + (rnd() - .5) * b, a * .6, b * .55, rnd() * 3, 0, 7); g.fill(); } });
    g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 16, w, 16);
  });
  function globe(g, accent){
    cyl(.42, .5, .1, WALNUT.clone(), 0, .1, 0, g); rod([0, .1, 0], [0, .32, 0], .05, BRASS.clone(), g);
    const tilt = new THREE.Group(); tilt.position.y = .92; tilt.rotation.z = -.4; g.add(tilt);
    const s = mesh(new THREE.SphereGeometry(.54, 32, 24), mat(0xffffff, { map:earth, roughness:.5 }), 0, 0, 0, tilt);
    const arc = mesh(new THREE.TorusGeometry(.62, .035, 10, 40, Math.PI), mat(accent, { roughness:.35 }), 0, 0, 0, tilt); arc.rotation.z = Math.PI / 2;
    g.userData.tick = t => { s.rotation.y = t * .35; };
  }
  function abacus(g, accent){
    const f = WALNUTV.clone(); for (const x of [-.72, .72]) rbox(.12, 1.2, .24, .04, f, x, .68, 0, g); for (const y of [.12, 1.24]) rbox(1.6, .12, .3, .05, f, 0, y, 0, g);
    const cols = [accent, 0xf0ead8, 0x4a78b0].map(c => mat(c, { roughness:.35 }));
    for (let r = 0; r < 4; r++){
      const y = .34 + r * .23; rod([-.7, y, 0], [.7, y, 0], .018, 0xb9bec9, g); const left = [4, 2, 5, 3][r];
      for (let i = 0; i < 7; i++){ const b = mesh(new THREE.SphereGeometry(.1, 14, 10), cols[r % 3], i < left ? -.58 + i * .15 : .58 - (6 - i) * .15, y, 0, g); b.scale.x = .7; }
    }
  }
  function clipboard(g, accent){
    rbox(1.2, .07, 1.6, .1, accent, 0, .1, 0, g); const p = mesh(new THREE.PlaneGeometry(1.04, 1.34), mat(0xffffff, { map:pageTex }), 0, .145, .06, g); p.rotation.x = -Math.PI / 2;
    rbox(.5, .1, .2, .05, mat(0xb9bec9, { roughness:.3, metalness:.5 }), 0, .18, -.7, g);
    const pen = new THREE.Group(); pen.position.set(.3, .21, .2); pen.rotation.y = .5; g.add(pen);
    const c = cyl(.05, .05, .95, 0xf2b705, 0, 0, 0, pen); c.rotation.x = Math.PI / 2; const tip = mesh(new THREE.ConeGeometry(.05, .16, 16), mat(0xe9cfa2), 0, 0, .55, pen); tip.rotation.x = Math.PI / 2;
    cyl(.052, .052, .12, 0xe88a94, 0, 0, -.52, pen).rotation.x = Math.PI / 2;
  }
  function barChart(g, accent){
    rbox(1.6, .1, 1.1, .1, 0xeef0f4, 0, .1, 0, g);
    [[.35, 0x4a78b0], [.62, 0x5fb08a], [.5, 0xe0b040], [1.05, accent]].forEach(([h, c], i) => rbox(.25, h, .3, .04, mat(c, { roughness:.4 }), -.54 + i * .36, .15 + h / 2, 0, g));
    [[-.54, .62], [-.18, .9], [.18, .78], [.54, 1.34]].forEach(([x, y], i, a) => { ball(.055, 0x2a2d36, x, y, 0, g); if (i) rod([a[i - 1][0], a[i - 1][1], 0], [x, y, 0], .018, 0x2a2d36, g); });
  }
  function flask(g, accent){
    const glass = mat(0xdcefff, { transparent:true, opacity:.28, roughness:.05, side:THREE.DoubleSide, depthWrite:false }), lathe = (pts, m) => mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 32), m, 0, .06, 0, g);
    lathe([[0, 0], [.58, 0], [.64, .08], [.2, .95], [.2, 1.3], [.26, 1.34]], glass).castShadow = false;
    lathe([[0, .03], [.54, .03], [.59, .1], [.4, .5], [0, .5]], mat(accent, { emissive:accent, emissiveIntensity:.35, roughness:.2 }));
    const bub = [0, 1, 2, 3].map(i => ball(.045 + i % 2 * .02, mat(accent, { emissive:accent, emissiveIntensity:.8 }), (i - 1.5) * .07, .6, (i % 2 - .5) * .1, g));
    g.userData.tick = t => bub.forEach((b, i) => { const p = (t * .35 + i * .27) % 1; b.position.y = .56 + p * .75; b.scale.setScalar(1 - p * .7); });
    const tube = mesh(new THREE.CylinderGeometry(.09, .09, .8, 16), mat(0x4a78b0, { roughness:.2 }), .75, .16, .35, g); tube.rotation.set(Math.PI / 2, 0, .5);
  }
  function palette(g, accent){
    const s = new THREE.Shape(); s.absellipse(0, 0, .85, .62, 0, Math.PI * 2); const h = new THREE.Path(); h.absellipse(.42, -.22, .12, .1, 0, Math.PI * 2); s.holes.push(h);
    const geo = new THREE.ExtrudeGeometry(s, { depth:.06, bevelThickness:.02, bevelSize:.02, bevelSegments:2, curveSegments:28 }); geo.rotateX(-Math.PI / 2); mesh(geo, mat(0xd9a56c, { roughness:.5 }), 0, .08, 0, g);
    [accent, 0x4a78b0, 0xf2c230, 0x5fb08a, 0xf6f3ea, 0x7a5abf].forEach((c, i) => { const a = 1.1 + i * .72, b = ball(.13, mat(c, { roughness:.25 }), Math.cos(a) * .55, .19, -Math.sin(a) * .38, g); b.scale.y = .45; });
    rod([-.7, .22, .62], [.5, .34, .1], .035, 0x9a5b34, g); rod([.5, .34, .1], [.62, .355, .05], .05, 0xc9ced8, g); rod([.62, .355, .05], [.8, .37, -.03], .045, accent, g);
  }
  function mic(g, accent){
    cyl(.45, .5, .1, 0x2a2d35, 0, .1, 0, g); rod([0, .1, 0], [0, .72, 0], .045, 0xb9bec9, g);
    const h = new THREE.Group(); h.position.y = .85; h.rotation.x = .3; g.add(h);
    cyl(.15, .11, .45, 0x2a2d35, 0, -.02, 0, h); cyl(.2, .2, .07, accent, 0, .22, 0, h);
    ball(.27, mat(0xaab0bd, { roughness:.35, metalness:.5 }), 0, .45, 0, h); const w = new THREE.Mesh(new THREE.SphereGeometry(.275, 14, 10), new THREE.MeshBasicMaterial({ color:lin(0x4a4f5c), wireframe:true })); w.position.y = .45; h.add(w);
  }
  const SHAPES = { '💻':laptop, '🤖':robot, '📖':openBook, '📘':books, '🌍':globe, '🧮':abacus, '📝':clipboard, '📊':barChart, '🧪':flask, '🎨':palette, '🎤':mic };

  /* Object + progress ring. The filled part of the ring is the assignment's progress. */
  function buildItem(t, color){
    const group = new THREE.Group(), model = new THREE.Group();
    const flat = (geo, c, opacity, y) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color:lin(c), toneMapped:false, transparent:true, opacity, side:THREE.DoubleSide, depthWrite:false }));
      m.rotation.x = -Math.PI / 2; m.position.y = y; group.add(m); return m;
    };
    flat(new THREE.RingGeometry(1.05, 1.24, 48), color, .32, .11);
    if (t.progress > 0) flat(new THREE.RingGeometry(1.05, 1.24, 48, 1, Math.PI / 2, -Math.PI * 2 * t.progress / 100), color, .95, .12);
    const selRing = flat(new THREE.RingGeometry(1.33, 1.41, 48), 0xffffff, .9, .13);
    (SHAPES[t.emoji] || books)(model, new THREE.Color(color).getHex());
    model.scale.setScalar(1.22); group.add(model);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1.7, 12), new THREE.MeshBasicMaterial({ visible:false }));
    hit.position.y = .85; hit.userData.id = t.id; group.add(hit);
    return { group, model, halo:selRing, hit };
  }
  function dispose(obj){
    scene.remove(obj);
    obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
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

    fitLabels();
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

    if (ranking.length){ const p = slot(0, ranking.length); aimLamp(p.x, p.z); }
    lamp.intensity = ranking.length ? 3.2 : 0; bulb.visible = bulbGlow.visible = ranking.length > 0;   // lamp is off when the desk is clear
    drawNotes();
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
  /* Walk mode: first-person camera standing on the floor. yaw > 0 turns left, pitch > 0 looks up. */
  const ORBIT_FOV = 38, WALK_FOV = 68, EYE = 5.2;
  const walk = { x:0, z:12.5, yaw:0, pitch:-.24, vx:0, vz:0, step:0 };
  const keys = new Set(), pad = { f:0, b:0, l:0, r:0 };
  let walking = false, mix = 0, run = false;
  const WALK_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
  const busy = e => /^(input|select|textarea)$/i.test(e.target.tagName) || document.querySelector('.overlay.show');
  const fitLabels = () => labelsEl.classList.toggle('crowded', walking || ranking.length > 6 || stage.clientWidth < 1100);   // short labels when space is tight
  function setWalking(on){
    walking = on;
    if (on && mix === 0) Object.assign(walk, { x:0, z:12.5, yaw:0, pitch:-.24, vx:0, vz:0 });
    stage.classList.toggle('walking', on);
    fitLabels();
    $('#deskWalk').textContent = on ? 'Stop walking' : 'Walk around';
    keys.clear(); Object.keys(pad).forEach(k => pad[k] = 0);
    if (on && document.activeElement) document.activeElement.blur();
  }
  window.addEventListener('keydown', e => {
    run = e.shiftKey;
    if (!walking || !visible || busy(e)) return;
    const k = e.key.toLowerCase();
    if (WALK_KEYS.includes(k)){ keys.add(k); e.preventDefault(); e.stopPropagation(); }   // capture: beats the queue's arrow-key shortcuts
  }, true);
  window.addEventListener('keyup', e => { run = e.shiftKey; keys.delete(e.key.toLowerCase()); }, true);
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && walking) setWalking(false); });
  $('#deskPad').addEventListener('pointerdown', e => { const b = e.target.closest('[data-pad]'); if (b){ pad[b.dataset.pad] = 1; b.setPointerCapture(e.pointerId); } });
  const padOff = e => { const b = e.target.closest('[data-pad]'); if (b) pad[b.dataset.pad] = 0; };
  $('#deskPad').addEventListener('pointerup', padOff);
  $('#deskPad').addEventListener('pointercancel', padOff);
  function collide(){
    for (const [x, z, r] of OBSTACLES){
      const dx = walk.x - x, dz = walk.z - z, d = Math.hypot(dx, dz);
      if (d < r){ walk.x = x + (d ? dx / d : 1) * r; walk.z = z + (d ? dz / d : 0) * r; }
    }
    walk.x = clamp(walk.x, -21.5, 20.5); walk.z = clamp(walk.z, -5.2, 22.5);
    const hx = 9.4, hz = 5.65;                                   // the desk, grown by the player's radius
    if (Math.abs(walk.x) < hx && Math.abs(walk.z) < hz){
      if (hx - Math.abs(walk.x) < hz - Math.abs(walk.z)) walk.x = (walk.x < 0 ? -1 : 1) * hx;
      else walk.z = (walk.z < 0 ? -1 : 1) * hz;
    }
  }
  const OBSTACLES = [[12.2, 7.8, 2.9], [-17.5, 16.5, 3.3], [-21.3, 18.5, 1.8], [-21.7, 22.1, 2.4]];   // chair, armchair, floor lamp, plant: x, z, radius
  function stepWalk(dt){
    const down = (k, p) => keys.has(k) || pad[p] ? 1 : 0;
    const f = down('w', 'f') + down('arrowup', 'f') - down('s', 'b') - down('arrowdown', 'b');
    const r = down('d', 'r') - down('a', 'l'), turn = (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0);
    walk.yaw -= turn * 1.8 * dt;
    const fw = clamp(f, -1, 1), sp = (run ? 16 : 9) * (fw && r ? .707 : 1), sy = Math.sin(walk.yaw), cy = Math.cos(walk.yaw);
    const k = calm ? 1 : 1 - Math.exp(-10 * dt);                  // ease in and out of each step
    walk.vx += ((-sy * fw + cy * r) * sp - walk.vx) * k; walk.vz += ((-cy * fw - sy * r) * sp - walk.vz) * k;
    walk.x += walk.vx * dt; walk.z += walk.vz * dt; walk.step += Math.hypot(walk.vx, walk.vz) * dt;
    collide();
  }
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
    if (walking){ walk.yaw += dx * .004; walk.pitch = clamp(walk.pitch + dy * .004, -1.2, 1); return; }   // drag the world, Street View style
    view.yaw = clamp(view.yaw - dx * .005, -.8, .8);
    view.pitch = clamp(view.pitch + dy * .004, .3, 1.25);
  });
  cv.addEventListener('pointerup', e => { if (drag && drag.moved < 6){ const id = pick(e); if (id) select(id); } drag = null; });
  cv.addEventListener('pointercancel', () => drag = null);
  $('#deskTools').addEventListener('click', e => {
    const b = e.target.closest('[data-view]'); if (!b) return;
    if (b.dataset.view === 'walk') return setWalking(!walking);
    if (b.dataset.view === 'reset'){ setWalking(false); Object.assign(view, { yaw:0, pitch:.66, zoom:1 }); }
    else view.zoom = clamp(view.zoom * (b.dataset.view === 'in' ? .85 : 1.18), .55, 1.5);
  });

  /* ---------------- layout + render loop ---------------- */
  let W = 0, H = 0, dist = 18;
  function resize(){
    W = stage.clientWidth; H = stage.clientHeight;
    renderer.setSize(W, H); fitLabels();
    const side = getComputedStyle(panel).position === 'absolute' ? panel.offsetWidth + 14 : 0;
    camera.aspect = W / H;
    camera.setViewOffset(W, H, side / 2, 0, W, H);          // centre the desk in the space left of the panel
    dist = Math.max(15, 16.5 / (2 * Math.tan(ORBIT_FOV * Math.PI / 360) * Math.max(.3, (W - side) / H)));
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  const v3 = new THREE.Vector3(), clockT = new THREE.Clock();
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), look = new THREE.Vector3(0, .9, -.6), up = new THREE.Vector3(0, 1, 0);
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), m4 = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  function placeCamera(dt){
    const d = dist * view.zoom;
    pa.set(Math.sin(view.yaw) * Math.cos(view.pitch) * d, Math.sin(view.pitch) * d + .6, Math.cos(view.yaw) * Math.cos(view.pitch) * d);
    m4.lookAt(pa, look, up); qa.setFromRotationMatrix(m4);
    mix = clamp(mix + (walking ? 1 : -1) * dt / (calm ? .01 : .9), 0, 1);
    if (walking) stepWalk(dt);
    const e = mix * mix * (3 - 2 * mix);
    if (mix > 0){                                                // blend between the orbit camera and the walking camera
      pb.set(walk.x, EYE + (calm ? 0 : Math.sin(walk.step * 1.1) * .07), walk.z); eul.set(walk.pitch, walk.yaw, 0); qb.setFromEuler(eul);
      camera.position.lerpVectors(pa, pb, e); camera.quaternion.copy(qa).slerp(qb, e);
    } else { camera.position.copy(pa); camera.quaternion.copy(qa); }
    const fov = ORBIT_FOV + (WALK_FOV - ORBIT_FOV) * e;
    if (camera.fov !== fov){ camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    return e;
  }
  function frame(){
    const dt = Math.min(clockT.getDelta(), .05), time = clockT.elapsedTime, ease = calm ? 1 : 1 - Math.pow(.001, dt);
    const blend = placeCamera(dt);
    ticks.forEach(f => f(time));

    for (const [id, it] of items){
      const g = it.group;
      g.position.x += (it.target.x - g.position.x) * ease;
      g.position.z += (it.target.z - g.position.z) * ease;
      g.scale.setScalar(g.scale.x + (it.target.scale - g.scale.x) * ease);
      const active = id === state.selectedId || id === hoverId;
      const lift = active ? .22 : (it.hot && !calm ? Math.abs(Math.sin(time * 2.4)) * .12 : 0);   // critical work bounces
      if (it.model.userData.tick && !calm) it.model.userData.tick(time);
      it.model.position.y += (lift - it.model.position.y) * ease;

      const s = g.scale.x, below = it.target.below;
      if (below) v3.set(g.position.x, 0, g.position.z + 1.45 * s);
      else v3.set(g.position.x, (2.25 + (it.index % 2) * .7) * s, g.position.z);
      v3.project(camera);
      const gone = blend > .5 && (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1);   // behind or beside the walker
      it.label.style.visibility = gone ? 'hidden' : '';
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
