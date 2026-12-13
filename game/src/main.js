// Lantern Lake — First Cast
// A dawn fishing game: charge a cast, watch the bobber, strike on the bite,
// then hold and release against a fighting fish to keep line tension in the
// green. Every catch is counted, weighed, logged and sold; coins buy better
// tackle at the dock shop before the day timer runs out.
// Classic scripts (species.js, audio.js, then this file) so the game also
// runs straight from file:// with no server and no network.

const W = 1280, H = 720;
const WATER_Y = 430;               // surface line
const DOCK_X = 250, ANGLER_X = 300, ANGLER_Y = 392;
const canvas = document.getElementById('lake');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot') || '';

// Deterministic RNG so screenshot states and tests are reproducible.
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rand() {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return ((seed >>> 0) % 100000) / 100000;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const audio = new LakeAudio();
const SPOTS = [
  { name: 'Lantern Dock', sky: ['#2b3a67', '#e88ca0', '#ffd9a0'], sun: '#ffdf8e', water: ['#2e6f8e', '#123a52'], hill: '#3d5a80' },
  { name: 'Reed Hollow', sky: ['#274156', '#7fb069', '#f2e8a2'], sun: '#fff3b0', water: ['#2f7d6b', '#123f36'], hill: '#2d5a45' },
  { name: 'Ember Cove', sky: ['#3a2c5a', '#e07a5f', '#ffd97a'], sun: '#ffb35c', water: ['#4a5d8f', '#1d2440'], hill: '#4a3a6b' },
];
const UPGRADES = [
  { id: 'rod', name: 'Willow Rod', desc: 'Longer casts, calmer tension', base: 60 },
  { id: 'line', name: 'Braided Line', desc: 'Wider safe tension zone', base: 50 },
  { id: 'lure', name: 'Glow Lure', desc: 'Rarer fish come to look', base: 70 },
  { id: 'bait', name: 'Honey Bait', desc: 'Bites come sooner', base: 40 },
];

const G = {
  mode: 'title',            // title | idle | charging | flying | waiting | bite | reeling | caught | summary
  overlay: null,            // null | shop | help | pause
  time: 0, dayLeft: 180, day: 1,
  coins: 25, catches: 0, score: 0, dayValue: 0, bestKg: 0,
  spot: 0, power: 0, powerDir: 1, aim: 0.62,
  bobber: null, hookFish: null, tension: 0.45, reelDist: 0, struggle: 0,
  waitT: 0, biteT: 0, msg: '', msgT: 0, popup: null, popupT: 0,
  log: [], records: {}, levels: { rod: 0, line: 0, lure: 0, bait: 0 },
  ripples: [], splashes: [], birds: [], clouds: [], stars: [],
  castAnim: 0, holding: false, mouseX: 900, mouseY: 300,
};
for (let i = 0; i < 90; i++) G.stars.push({ x: rand() * W, y: rand() * 240, r: 0.6 + rand() * 1.6, tw: rand() * 6.28 });
for (let i = 0; i < 7; i++) G.clouds.push({ x: rand() * W, y: 40 + rand() * 150, s: 0.7 + rand() * 1.1, v: 4 + rand() * 7 });
for (let i = 0; i < 6; i++) G.birds.push({ x: rand() * W, y: 90 + rand() * 130, v: 22 + rand() * 20, ph: rand() * 6.28 });

// Ambient fish cruising under the surface, always visible through the water.
const swimmers = [];
function spawnSwimmers() {
  swimmers.length = 0;
  for (let i = 0; i < 11; i++) {
    const sp = SPECIES[Math.floor(rand() * 6)];
    swimmers.push({
      sp, x: 380 + rand() * 850, y: WATER_Y + 45 + sp.depth * 190 + rand() * 30,
      dir: rand() < 0.5 ? -1 : 1, speed: 18 + rand() * 34, ph: rand() * 6.28,
      size: 0.38 + rand() * 0.42,
    });
  }
}
spawnSwimmers();

function say(text, secs = 2.6) { G.msg = text; G.msgT = secs; }
function rodTip() {
  const bend = G.mode === 'reeling' ? G.tension * 46 : G.mode === 'charging' ? G.power * 26 : 8;
  return { x: ANGLER_X + 128 - bend * 0.35, y: ANGLER_Y - 128 + bend };
}
function addRipple(x, y, big = false) { G.ripples.push({ x, y, r: big ? 10 : 5, a: 0.75, big }); }
function addSplash(x, y, n = 16) {
  for (let i = 0; i < n; i++) {
    G.splashes.push({ x, y, vx: (rand() - 0.5) * 190, vy: -60 - rand() * 190, life: 0.55 + rand() * 0.4 });
  }
}

function startDay() {
  G.dayLeft = 180; G.dayValue = 0; G.mode = 'idle'; G.overlay = null;
  G.bobber = null; G.hookFish = null; G.popup = null;
  say(`Day ${G.day} on ${SPOTS[G.spot].name} — catch fish worth 300 coins before dark!`, 4);
}
function endDay() {
  G.mode = 'summary'; G.bobber = null; G.hookFish = null;
  audio.dayEnd();
}
function beginCharge() {
  if (G.mode !== 'idle' || G.overlay) return;
  G.mode = 'charging'; G.power = 0; G.powerDir = 1;
}
function releaseCast() {
  if (G.mode !== 'charging') return;
  const reach = 300 + G.power * (520 + G.levels.rod * 45);
  const tx = clamp(ANGLER_X + 140 + reach, 520, 1230);
  const tip = rodTip();
  G.bobber = { x: tip.x, y: tip.y, sx: tip.x, sy: tip.y, tx, ty: WATER_Y + 4, t: 0, dur: 0.85 + G.power * 0.35 };
  G.mode = 'flying'; G.castAnim = 1;
  audio.castWhoosh();
}
function landBobber() {
  G.mode = 'waiting';
  G.waitT = Math.max(0.9, 2.6 - G.levels.bait * 0.45) + rand() * 2.4;
  if (G.spot === 1) G.waitT *= 0.65; // rain at Reed Hollow wakes the fish
  addRipple(G.bobber.tx, WATER_Y + 6, true);
  addSplash(G.bobber.tx, WATER_Y + 2, 14);
  audio.splash();
  say('The bobber settles… watch for the !', 2.2);
}
function strike() {
  if (G.mode !== 'bite') return;
  const sp = pickSpecies(rand, G.levels.lure);
  const kg = rollWeight(rand, sp);
  G.hookFish = { sp, kg, value: fishValue(sp, kg), x: G.bobber.tx, y: WATER_Y + 60 + sp.depth * 120, ph: rand() * 6.28 };
  G.mode = 'reeling'; G.tension = 0.45; G.reelDist = 1; G.struggle = 0;
  addSplash(G.bobber.tx, WATER_Y + 2, 22);
  audio.splash(true);
  say(`Hooked! Something ${kg >= 3 ? 'heavy' : 'lively'} pulls — hold & release!`, 2.6);
}
function landFish() {
  const f = G.hookFish;
  G.catches += 1; G.score += f.value; G.coins += f.value; G.dayValue += f.value;
  G.bestKg = Math.max(G.bestKg, f.kg);
  if (!G.records[f.sp.id] || f.kg > G.records[f.sp.id]) G.records[f.sp.id] = f.kg;
  G.log.unshift({ name: f.sp.name, kg: f.kg, value: f.value, sp: f.sp });
  G.popup = { ...f, count: G.catches }; G.popupT = 3.4;
  G.mode = 'caught'; G.hookFish = null; G.bobber = null;
  addSplash(ANGLER_X + 150, WATER_Y + 4, 26);
  audio.catchJingle(f.sp.rarity <= 3);
}
function loseFish(why) {
  G.mode = 'idle'; G.hookFish = null; G.bobber = null;
  audio.snap();
  say(why, 3);
}
function buyUpgrade(u) {
  const lvl = G.levels[u.id];
  if (lvl >= 5) { say(`${u.name} is fully upgraded.`); return; }
  const cost = u.base + lvl * 45;
  if (G.coins < cost) { say(`Need ${cost} coins for ${u.name} — sell more fish!`); return; }
  G.coins -= cost; G.levels[u.id] += 1;
  audio.coin();
  say(`${u.name} upgraded to Lv ${G.levels[u.id]}!`);
}

function update(dt) {
  G.time += dt;
  if (G.msgT > 0) G.msgT -= dt;
  if (G.popupT > 0) { G.popupT -= dt; if (G.popupT <= 0 && G.mode === 'caught') G.mode = 'idle'; }
  if (G.castAnim > 0) G.castAnim = Math.max(0, G.castAnim - dt * 1.6);
  for (const c of G.clouds) { c.x += c.v * dt; if (c.x > W + 180) c.x = -180; }
  for (const b of G.birds) { b.x += b.v * dt; b.ph += dt * 7; if (b.x > W + 40) { b.x = -40; b.y = 80 + rand() * 140; } }
  for (const s of swimmers) {
    s.x += s.dir * s.speed * dt; s.ph += dt * 5;
    if (s.x < 360) s.dir = 1;
    if (s.x > 1250) s.dir = -1;
    // Curious fish drift toward a waiting bobber.
    if (G.mode === 'waiting' && G.bobber && Math.abs(s.x - G.bobber.tx) < 260) {
      s.dir = s.x < G.bobber.tx ? 1 : -1;
      s.y = lerp(s.y, WATER_Y + 55 + s.sp.depth * 120, dt * 0.7);
    }
  }
  G.ripples = G.ripples.filter(r => (r.r += dt * (r.big ? 55 : 34), r.a -= dt * 0.55, r.a > 0));
  G.splashes = G.splashes.filter(p => (p.x += p.vx * dt, p.y += p.vy * dt, p.vy += 620 * dt, (p.life -= dt) > 0));
  if (G.overlay || G.mode === 'title' || G.mode === 'summary') return;

  if (G.mode !== 'idle' || true) {
    G.dayLeft -= dt;
    if (G.dayLeft <= 0) { G.dayLeft = 0; endDay(); return; }
  }
  if (G.mode === 'charging') {
    G.power += G.powerDir * dt * 1.15;
    if (G.power >= 1) { G.power = 1; G.powerDir = -1; }
    if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
  } else if (G.mode === 'flying' && G.bobber) {
    const b = G.bobber;
    b.t += dt / b.dur;
    const t = clamp(b.t, 0, 1);
    b.x = lerp(b.sx, b.tx, t);
    b.y = lerp(b.sy, b.ty, t) - Math.sin(t * Math.PI) * (150 + G.power * 90);
    if (b.t >= 1) landBobber();
  } else if (G.mode === 'waiting') {
    G.waitT -= dt;
    if (rand() < dt * 0.5) addRipple(G.bobber.tx + (rand() - 0.5) * 30, WATER_Y + 8);
    if (G.waitT <= 0) {
      G.mode = 'bite'; G.biteT = 0.85;
      addRipple(G.bobber.tx, WATER_Y + 6, true);
      addSplash(G.bobber.tx, WATER_Y + 2, 10);
      audio.bite();
    }
  } else if (G.mode === 'bite') {
    G.biteT -= dt;
    if (G.biteT <= 0) loseFish('Too slow — the fish stole the bait and vanished.');
  } else if (G.mode === 'reeling' && G.hookFish) {
    const f = G.hookFish;
    G.struggle += dt * (1.6 + f.sp.fight);
    const surge = Math.sin(G.struggle * 2.1) * 0.5 + Math.sin(G.struggle * 5.3) * 0.28;
    const pull = 0.16 * f.sp.fight * (1 + Math.max(0, surge));
    if (G.holding) {
      G.tension += dt * (0.42 + pull);
      G.reelDist -= dt * (0.16 + G.levels.rod * 0.018) * (1.15 - G.tension * 0.55);
      if (rand() < dt * 14) audio.reelTick();
    } else {
      G.tension -= dt * 0.5;
      G.reelDist += dt * 0.045 * f.sp.fight;
    }
    G.tension = clamp(G.tension + surge * dt * 0.12, 0, 1.12);
    G.reelDist = clamp(G.reelDist, 0, 1.25);
    const targetX = lerp(ANGLER_X + 170, G.bobber.tx, G.reelDist);
    f.x = lerp(f.x, targetX + Math.sin(G.struggle * 3) * 26, dt * 3);
    f.y = WATER_Y + 46 + f.sp.depth * 110 + Math.sin(G.struggle * 4.2) * 22;
    if (rand() < dt * 6) addRipple(f.x, WATER_Y + 6);
    if (G.tension >= 1) loseFish('SNAP! Tension maxed out and the line broke.');
    else if (G.reelDist >= 1.24) loseFish('It shook the hook and slipped into the deep.');
    else if (G.reelDist <= 0.02) landFish();
  }
}

// ---------------- rendering ----------------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(x, y, w, h, fill = 'rgba(16,28,48,0.88)') {
  ctx.fillStyle = fill; roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.55)'; ctx.lineWidth = 2; ctx.stroke();
}
function text(str, x, y, size = 20, color = '#f5e9cf', align = 'left', bold = true) {
  ctx.font = `${bold ? '700' : '400'} ${size}px Georgia, serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

function drawSky() {
  const spot = SPOTS[G.spot];
  const g = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  g.addColorStop(0, spot.sky[0]); g.addColorStop(0.55, spot.sky[1]); g.addColorStop(1, spot.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, WATER_Y);
  for (const s of G.stars) {
    ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(G.time * 0.8 + s.tw));
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Low dawn sun with halo + reflection column handled in water.
  const sunX = 980, sunY = 268;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
  halo.addColorStop(0, 'rgba(255,223,142,0.85)'); halo.addColorStop(1, 'rgba(255,223,142,0)');
  ctx.fillStyle = halo; ctx.fillRect(sunX - 280, sunY - 280, 560, 560);
  ctx.fillStyle = spot.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(sunX, sunY, 40, 0, 6.29); ctx.fill();
  // Clouds
  ctx.fillStyle = 'rgba(255,240,220,0.75)';
  for (const c of G.clouds) {
    for (const [dx, dy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [8, -14, 26]]) {
      ctx.beginPath(); ctx.arc(c.x + dx * c.s, c.y + dy * c.s, r * c.s, 0, 6.29); ctx.fill();
    }
  }
  // Birds
  ctx.strokeStyle = 'rgba(30,35,60,0.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of G.birds) {
    const flap = Math.sin(b.ph) * 6;
    ctx.beginPath();
    ctx.moveTo(b.x - 13, b.y + flap); ctx.quadraticCurveTo(b.x - 4, b.y - 5, b.x, b.y);
    ctx.quadraticCurveTo(b.x + 4, b.y - 5, b.x + 13, b.y + flap);
    ctx.stroke();
  }
  // Layered hills + pine silhouettes
  drawHills(spot.hill, 300, 46, 0.5);
  drawHills('#22354f', 356, 34, 0.85);
}
function drawHills(color, baseY, amp, alpha) {
  ctx.globalAlpha = alpha; ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 32) {
    ctx.lineTo(x, baseY - Math.abs(Math.sin(x * 0.004 + baseY)) * amp - Math.sin(x * 0.011) * 12);
  }
  ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  // pines on the near ridge
  if (alpha > 0.8) {
    ctx.fillStyle = '#16263a';
    for (let x = 30; x < W; x += 57) {
      const y = baseY - Math.abs(Math.sin(x * 0.004 + baseY)) * amp + 16;
      const h = 34 + ((x * 37) % 26);
      ctx.beginPath();
      ctx.moveTo(x, y - h); ctx.lineTo(x - 11, y); ctx.lineTo(x + 11, y); ctx.closePath(); ctx.fill();
      ctx.fillRect(x - 2, y, 4, 8);
    }
  }
}
function drawWater() {
  const spot = SPOTS[G.spot];
  const g = ctx.createLinearGradient(0, WATER_Y, 0, H);
  g.addColorStop(0, spot.water[0]); g.addColorStop(1, spot.water[1]);
  ctx.fillStyle = g; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
  // Sun glitter path
  for (let i = 0; i < 46; i++) {
    const y = WATER_Y + 8 + i * 6.2;
    const wob = Math.sin(G.time * 2.2 + i * 1.7) * (8 + i * 0.7);
    const w = 26 + i * 2.4 + Math.sin(G.time * 3 + i) * 14;
    ctx.fillStyle = `rgba(255,223,142,${0.34 - i * 0.006})`;
    roundRect(980 + wob - w / 2, y, w, 3.2, 2); ctx.fill();
  }
  // Moving wave strokes
  ctx.strokeStyle = 'rgba(220,245,255,0.35)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let row = 0; row < 7; row++) {
    const y = WATER_Y + 16 + row * 38;
    for (let x = 0; x < W; x += 92) {
      const off = Math.sin(G.time * 1.4 + row * 2 + x * 0.01) * 12;
      ctx.beginPath(); ctx.moveTo(x + off, y); ctx.quadraticCurveTo(x + 22 + off, y - 5, x + 46 + off, y); ctx.stroke();
    }
  }
  // Underwater light rays + plants + rocks
  ctx.fillStyle = 'rgba(180,230,255,0.07)';
  for (let i = 0; i < 5; i++) {
    const x = 520 + i * 150 + Math.sin(G.time * 0.5 + i) * 14;
    ctx.beginPath(); ctx.moveTo(x, WATER_Y); ctx.lineTo(x + 52, WATER_Y); ctx.lineTo(x + 130, H); ctx.lineTo(x + 30, H); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(70,160,110,0.75)'; ctx.lineWidth = 4;
  for (let x = 400; x < W; x += 64) {
    const sway = Math.sin(G.time * 1.6 + x) * 9;
    ctx.beginPath(); ctx.moveTo(x, H);
    ctx.quadraticCurveTo(x + sway, H - 52, x + sway * 1.7, H - 92 - ((x * 13) % 40)); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(20,40,60,0.55)';
  for (const [x, w] of [[470, 90], [760, 130], [1080, 110]]) {
    ctx.beginPath(); ctx.ellipse(x, H - 8, w, 26, 0, Math.PI, 6.29); ctx.fill();
  }
  // Surface line
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(0, WATER_Y - 1.5, W, 3);
}
function drawFish(x, y, sp, scale, dir, ph, alpha = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * scale, scale); ctx.globalAlpha = alpha;
  const wag = Math.sin(ph) * 0.28;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath(); ctx.moveTo(-34, 0);
  ctx.quadraticCurveTo(-58, -20 + wag * 22, -62, -24 + wag * 30);
  ctx.quadraticCurveTo(-52, 0, -62, 24 + wag * 30);
  ctx.quadraticCurveTo(-58, 20 + wag * 22, -34, 0); ctx.fill();
  // body
  const g = ctx.createLinearGradient(0, -22, 0, 22);
  g.addColorStop(0, sp.body); g.addColorStop(1, sp.belly);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, 44, 21, 0, 0, 6.29); ctx.fill();
  // dorsal + pectoral fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath(); ctx.moveTo(-14, -17); ctx.quadraticCurveTo(2, -34, 18, -16); ctx.quadraticCurveTo(2, -11, -14, -17); ctx.fill();
  ctx.beginPath(); ctx.moveTo(8, 8); ctx.quadraticCurveTo(22, 24 + wag * 8, 30, 10); ctx.quadraticCurveTo(18, 4, 8, 8); ctx.fill();
  // stripes / spots
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (const sx of [-18, -2, 14]) { ctx.beginPath(); ctx.ellipse(sx, 0, 4.5, 15, 0.25, 0, 6.29); ctx.fill(); }
  if (sp.id === 'king' || sp.id === 'koi') {
    ctx.fillStyle = sp.id === 'king' ? '#f7c548' : '#d64541';
    ctx.beginPath(); ctx.arc(6, -4, 9, 0, 6.29); ctx.fill();
  }
  // eye + mouth
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(30, -6, 6.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#14202e'; ctx.beginPath(); ctx.arc(32, -6, 3.4, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(20,32,46,0.65)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(40, 4, 6, 0.4, 2.4); ctx.stroke();
  ctx.restore();
}
function drawDockAndAngler() {
  // Dock planks + posts + lanterns
  ctx.fillStyle = '#5a4030';
  for (let i = 0; i < 9; i++) ctx.fillRect(28 + i * 40, 404, 36, 14);
  ctx.fillStyle = '#43301f';
  for (const x of [52, 168, 322]) ctx.fillRect(x, 414, 16, 96);
  ctx.fillStyle = '#6d4f36'; ctx.fillRect(20, 396, 372, 10);
  for (const lx of [66, 356]) {
    ctx.strokeStyle = '#2c2118'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(lx, 404); ctx.lineTo(lx, 322); ctx.stroke();
    const glow = ctx.createRadialGradient(lx, 308, 4, lx, 308, 62);
    glow.addColorStop(0, 'rgba(255,205,100,0.9)'); glow.addColorStop(1, 'rgba(255,205,100,0)');
    ctx.fillStyle = glow; ctx.fillRect(lx - 64, 244, 128, 128);
    ctx.fillStyle = '#ffd97a'; roundRect(lx - 11, 292, 22, 30, 6); ctx.fill();
    ctx.strokeStyle = '#2c2118'; ctx.lineWidth = 2.5; roundRect(lx - 11, 292, 22, 30, 6); ctx.stroke();
    ctx.fillStyle = '#2c2118'; ctx.fillRect(lx - 14, 286, 28, 7);
  }
  // Bucket + tackle box on the dock
  ctx.fillStyle = '#8a5a2b'; ctx.fillRect(112, 372, 44, 28);
  ctx.fillStyle = '#c98f3d'; ctx.fillRect(112, 372, 44, 8);
  ctx.fillStyle = '#b8c4ce';
  ctx.beginPath(); ctx.moveTo(196, 404); ctx.lineTo(202, 374); ctx.lineTo(232, 374); ctx.lineTo(238, 404); ctx.closePath(); ctx.fill();
  drawFish(217, 380, SPECIES[2], 0.42, 1, G.time * 6);
  // Angler: legs, coat, head, hat, arm to rod
  const bob = Math.sin(G.time * 1.8) * 2;
  const ax = ANGLER_X, ay = ANGLER_Y + bob;
  ctx.strokeStyle = '#2e4057'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax - 4, ay - 52); ctx.lineTo(ax - 14, ay + 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ax + 6, ay - 52); ctx.lineTo(ax + 20, ay + 4); ctx.stroke();
  ctx.fillStyle = '#1c1c22';
  ctx.fillRect(ax - 26, ay + 2, 24, 9); ctx.fillRect(ax + 10, ay + 2, 26, 9);
  const coat = ctx.createLinearGradient(ax, ay - 118, ax, ay - 44);
  coat.addColorStop(0, '#c94f3d'); coat.addColorStop(1, '#93392c');
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(ax - 24, ay - 44); ctx.quadraticCurveTo(ax - 28, ay - 104, ax - 12, ay - 118);
  ctx.lineTo(ax + 18, ay - 118); ctx.quadraticCurveTo(ax + 30, ay - 88, ax + 24, ay - 44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c14e'; ctx.fillRect(ax - 24, ay - 62, 49, 8); // belt
  ctx.fillStyle = '#f0c297';
  ctx.beginPath(); ctx.arc(ax + 4, ay - 134, 17, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e9b44c'; // hat
  ctx.beginPath(); ctx.ellipse(ax + 4, ay - 146, 30, 8, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(ax + 4, ay - 146, 17, Math.PI, 6.29); ctx.fill();
  ctx.fillStyle = '#93392c'; ctx.fillRect(ax - 13, ay - 150, 34, 6);
  ctx.fillStyle = '#14202e'; ctx.beginPath(); ctx.arc(ax + 15, ay - 134, 2.6, 0, 6.29); ctx.fill();
  // Rod, bent by charge / tension
  const tip = rodTip();
  const hand = { x: ax + 30, y: ay - 96 };
  ctx.strokeStyle = '#f0c297'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(ax + 14, ay - 104); ctx.lineTo(hand.x, hand.y); ctx.stroke();
  ctx.strokeStyle = '#3a2c1c'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(ax + 8, ay - 82);
  ctx.quadraticCurveTo(ax + 84, ay - 138, tip.x, tip.y); ctx.stroke();
  ctx.strokeStyle = '#d9c9a3'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ax + 8, ay - 82);
  ctx.quadraticCurveTo(ax + 84, ay - 138, tip.x, tip.y); ctx.stroke();
  ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.arc(ax + 36, ay - 100, 9, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd97a'; ctx.beginPath(); ctx.arc(ax + 36, ay - 100, 4, 0, 6.29); ctx.fill();
}
function drawLineAndBobber() {
  const tip = rodTip();
  let end = null;
  if (G.mode === 'flying' && G.bobber) end = { x: G.bobber.x, y: G.bobber.y };
  else if ((G.mode === 'waiting' || G.mode === 'bite') && G.bobber) end = { x: G.bobber.tx, y: WATER_Y + 6 + Math.sin(G.time * 3) * 3 };
  else if (G.mode === 'reeling' && G.hookFish) end = { x: G.hookFish.x - 38, y: G.hookFish.y - 2 }; // fish faces the dock; line meets its mouth
  else if (G.mode === 'idle' || G.mode === 'charging' || G.mode === 'title') {
    end = { x: tip.x + 6, y: tip.y + 58 + Math.sin(G.time * 2) * 4 };
  }
  if (!end) return;
  const sag = G.mode === 'reeling' ? 6 + (1 - G.tension) * 40 : 46;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo((tip.x + end.x) / 2, Math.max(tip.y, end.y) + sag, end.x, end.y);
  ctx.stroke();
  if (G.mode === 'reeling') {
    ctx.strokeStyle = 'rgba(255,217,122,0.5)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + end.x) / 2, Math.max(tip.y, end.y) + sag, end.x, end.y);
    ctx.stroke();
  }
  // Bobber / lure
  if (G.mode !== 'reeling') {
    ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(end.x, end.y, 9, Math.PI, 6.29); ctx.fill();
    ctx.fillStyle = '#fff8e0'; ctx.beginPath(); ctx.arc(end.x, end.y, 9, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = '#7a1f2b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(end.x, end.y, 9, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#ffd97a'; ctx.fillRect(end.x - 2, end.y - 18, 4, 10);
  }
  if (G.mode === 'bite') {
    const s = 1 + Math.sin(G.time * 18) * 0.14;
    ctx.save(); ctx.translate(end.x, end.y - 58); ctx.scale(s, s);
    ctx.fillStyle = '#ffd97a'; ctx.beginPath(); ctx.arc(0, 0, 25, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#93392c'; ctx.lineWidth = 3.5; ctx.stroke();
    text('!', 0, 2, 36, '#93392c', 'center');
    ctx.restore();
  }
}
function drawEffects() {
  for (const r of G.ripples) {
    ctx.strokeStyle = `rgba(230,250,255,${clamp(r.a, 0, 1)})`; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r * 1.7, r.r * 0.42, 0, 0, 6.29); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(235,250,255,0.92)';
  for (const p of G.splashes) { ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 6.29); ctx.fill(); }
}

function drawHUD() {
  panel(18, 16, 560, 64);
  text(`Coins ${G.coins}`, 42, 48, 28, '#ffd97a');
  text(`Caught: ${G.catches}`, 205, 48, 27);
  text(`Score: ${G.score}`, 395, 48, 27, '#a8e6ff');
  panel(812, 16, 450, 64);
  const mins = Math.floor(G.dayLeft / 60), secs = Math.floor(G.dayLeft % 60);
  text(`Day ${G.day} · ${mins}:${String(secs).padStart(2, '0')}`, 838, 48, 26);
  text(`Goal 300 · Today ${G.dayValue}`, 1046, 48, 23, G.dayValue >= 300 ? '#9be15d' : '#f5e9cf');
  // Day progress bar
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(838, 66, 398, 7, 4); ctx.fill();
  ctx.fillStyle = '#ffd97a'; roundRect(838, 66, 398 * clamp(G.dayValue / 300, 0, 1), 7, 4); ctx.fill();
  text(`${SPOTS[G.spot].name}  ·  [1/2/3] spot  ·  [L] log & shop  ·  [H] help  ·  [M] ${audio.muted ? 'unmute' : 'mute'}`, 24, 102, 18, 'rgba(245,233,207,0.92)', 'left', false);
  if (G.msgT > 0 && G.msg) {
    ctx.font = '700 24px Georgia, serif';
    const w = ctx.measureText(G.msg).width + 44;
    panel(W / 2 - w / 2, 116, w, 46, 'rgba(40,26,14,0.88)');
    text(G.msg, W / 2, 140, 24, '#ffe9a8', 'center');
  }
  if (G.mode === 'charging') {
    panel(430, 612, 420, 74);
    text('CAST POWER — release to throw!', W / 2, 634, 21, '#ffe9a8', 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(460, 652, 360, 18, 9); ctx.fill();
    const g = ctx.createLinearGradient(460, 0, 820, 0);
    g.addColorStop(0, '#7fb069'); g.addColorStop(0.65, '#ffd97a'); g.addColorStop(1, '#e63946');
    ctx.fillStyle = g; roundRect(460, 652, 360 * G.power, 18, 9); ctx.fill();
  }
  if (G.mode === 'reeling' && G.hookFish) {
    panel(360, 596, 560, 100);
    text(`REEL! Hold to pull · release to ease — ${G.hookFish.sp.name} (${G.hookFish.kg.toFixed(1)} kg)`, W / 2, 620, 21, '#ffe9a8', 'center');
    // Tension bar with safe green zone widened by line level
    const zoneHalf = 0.16 + G.levels.line * 0.035;
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; roundRect(400, 640, 480, 20, 10); ctx.fill();
    ctx.fillStyle = '#e63946'; roundRect(400 + 480 * 0.86, 640, 480 * 0.14, 20, 10); ctx.fill();
    ctx.fillStyle = '#7fb069';
    roundRect(400 + 480 * (0.5 - zoneHalf), 640, 480 * zoneHalf * 2, 20, 8); ctx.fill();
    const tx = 400 + 480 * clamp(G.tension, 0, 1);
    ctx.fillStyle = '#fff'; ctx.beginPath();
    ctx.moveTo(tx, 632); ctx.lineTo(tx - 9, 618); ctx.lineTo(tx + 9, 618); ctx.closePath(); ctx.fill();
    ctx.fillRect(tx - 2.5, 638, 5, 24);
    text('TENSION', 400, 678, 15, '#d8c9a3', 'left', false);
    text(`distance ${Math.round(G.reelDist * 42)} m`, 880, 678, 16, '#a8e6ff', 'right');
  }
  if (G.mode === 'idle' && !G.overlay) {
    panel(452, 636, 376, 52, 'rgba(16,28,48,0.78)');
    text('Hold SPACE / mouse — charge your cast', W / 2, 663, 21, '#ffe9a8', 'center');
  }
}
function drawCatchPopup() {
  if (!G.popup || G.popupT <= 0) return;
  const p = G.popup;
  const pop = 1 + clamp(G.popupT - 3.1, 0, 0.3) * 0.35;
  ctx.save(); ctx.translate(W / 2, 300); ctx.scale(pop, pop); ctx.translate(-W / 2, -300);
  panel(390, 168, 500, 264, 'rgba(24,36,58,0.94)');
  text(`CATCH #${p.count} — COUNTED!`, W / 2, 202, 27, '#9be15d', 'center');
  drawFish(W / 2, 282, p.sp, 1.55, 1, G.time * 7);
  text(`${p.sp.name} · ${p.kg.toFixed(1)} kg`, W / 2, 348, 33, '#ffe9a8', 'center');
  text(`Sold for ${p.value} coins · Day total ${G.dayValue} / 300 · Caught so far: ${G.catches}`, W / 2, 386, 20, '#a8e6ff', 'center');
  text(p.sp.blurb, W / 2, 414, 18, '#d8c9a3', 'center', false);
  ctx.restore();
}
function drawShop() {
  ctx.fillStyle = 'rgba(6,12,24,0.62)'; ctx.fillRect(0, 0, W, H);
  panel(120, 74, 1040, 572, 'rgba(20,32,52,0.97)');
  text('Catch Log & Tackle Shop', W / 2, 116, 36, '#ffe9a8', 'center');
  text(`Today the lake paid you ${G.dayValue} coins · ${G.catches} fish counted · best ${G.bestKg.toFixed(1)} kg · purse ${G.coins} coins`, W / 2, 154, 21, '#a8e6ff', 'center');
  // Left: log
  text('— TODAY’S CATCHES —', 360, 196, 20, '#ffd97a', 'center');
  if (G.log.length === 0) text('No fish yet. The lake is waiting…', 360, 240, 20, '#d8c9a3', 'center', false);
  G.log.slice(0, 7).forEach((e, i) => {
    const y = 232 + i * 44;
    drawFish(212, y, e.sp, 0.52, 1, G.time * 5 + i);
    text(`${e.name}`, 262, y - 8, 20);
    text(`${e.kg.toFixed(1)} kg · +${e.value} coins`, 262, y + 15, 17, '#a8e6ff', 'left', false);
  });
  const seen = SPECIES.filter(s => G.records[s.id]).length;
  text(`Species found: ${seen} / ${SPECIES.length}`, 360, 566, 19, '#9be15d', 'center');
  SPECIES.forEach((s, i) => {
    const x = 196 + i * 46;
    drawFish(x, 606, s, 0.4, 1, G.time * 4 + i, G.records[s.id] ? 1 : 0.22);
  });
  // Right: shop
  text('— TACKLE SHOP (keys 4–7 / click) —', 880, 196, 20, '#ffd97a', 'center');
  UPGRADES.forEach((u, i) => {
    const y = 226 + i * 84, lvl = G.levels[u.id];
    const cost = lvl >= 5 ? null : u.base + lvl * 45;
    panel(648, y, 464, 72, G.coins >= (cost ?? 1e9) ? 'rgba(46,70,52,0.92)' : 'rgba(52,44,40,0.92)');
    text(`${i + 4}. ${u.name}  Lv ${lvl}/5`, 672, y + 24, 22);
    text(u.desc, 672, y + 50, 17, '#d8c9a3', 'left', false);
    text(cost === null ? 'MAX' : `${cost} c`, 1088, y + 36, 24, cost !== null && G.coins >= cost ? '#9be15d' : '#e8a0a0', 'right');
    for (let d = 0; d < 5; d++) {
      ctx.fillStyle = d < lvl ? '#ffd97a' : 'rgba(255,255,255,0.2)';
      ctx.beginPath(); ctx.arc(980 + d * 18, y + 52, 6, 0, 6.29); ctx.fill();
    }
  });
  text('Press L or Esc to return to the dock', W / 2, 622, 19, '#d8c9a3', 'center', false);
}
function drawTitle() {
  ctx.fillStyle = 'rgba(8,14,28,0.34)'; ctx.fillRect(0, 0, W, H);
  text('LANTERN LAKE', W / 2, 150, 84, '#ffe9a8', 'center');
  text('—  F I R S T   C A S T  —', W / 2, 212, 34, '#a8e6ff', 'center');
  panel(340, 252, 600, 196, 'rgba(16,28,48,0.88)');
  text('Dawn on a lake that lights its own lamps.', W / 2, 292, 23, '#f5e9cf', 'center', false);
  text('Charge a cast · strike on the ! · hold & release', W / 2, 332, 22, '#ffe9a8', 'center');
  text('to keep tension in the green and land your fish.', W / 2, 364, 22, '#ffe9a8', 'center');
  text('Every catch is counted, weighed, logged & sold.', W / 2, 402, 20, '#a8e6ff', 'center', false);
  const pulse = 1 + Math.sin(G.time * 3.4) * 0.035;
  ctx.save(); ctx.translate(W / 2, 512); ctx.scale(pulse, pulse);
  panel(-190, -34, 380, 68, 'rgba(147,57,44,0.95)');
  text('▶  CLICK OR PRESS SPACE', 0, 2, 27, '#fff3d6', 'center');
  ctx.restore();
  text('Goal: sell 300 coins of fish before the day ends · 3 spots · 8 species · tackle shop', W / 2, 586, 19, '#d8c9a3', 'center', false);
}
function drawSummary() {
  ctx.fillStyle = 'rgba(6,12,24,0.6)'; ctx.fillRect(0, 0, W, H);
  panel(300, 120, 680, 440, 'rgba(20,32,52,0.97)');
  const won = G.dayValue >= 300;
  text(won ? 'A GOLDEN DAY!' : 'Dusk settles on the lake', W / 2, 176, 40, '#ffe9a8', 'center');
  text(won ? 'You beat the 300-coin goal. The lanterns approve.' : 'The goal slipped away — tomorrow the fish are hungrier.', W / 2, 222, 20, '#a8e6ff', 'center', false);
  drawFish(W / 2, 292, G.log[0]?.sp || SPECIES[2], 1.3, 1, G.time * 6);
  text(`Fish counted today: ${G.catches} total · Day value: ${G.dayValue} coins`, W / 2, 362, 24, '#f5e9cf', 'center');
  text(`Best fish: ${G.bestKg.toFixed(1)} kg · Score: ${G.score} · Purse: ${G.coins} 🪙`, W / 2, 402, 22, '#ffd97a', 'center');
  G.log.slice(0, 3).forEach((e, i) => {
    text(`${i + 1}. ${e.name} — ${e.kg.toFixed(1)} kg (+${e.value} 🪙)`, W / 2, 444 + i * 32, 20, '#d8c9a3', 'center', false);
  });
  panel(470, 486, 340, 56, 'rgba(147,57,44,0.95)');
  text(`▶  START DAY ${G.day + 1}`, W / 2, 515, 25, '#fff3d6', 'center');
}
function drawHelp() {
  ctx.fillStyle = 'rgba(6,12,24,0.62)'; ctx.fillRect(0, 0, W, H);
  panel(300, 110, 680, 470, 'rgba(20,32,52,0.97)');
  text('How to fish Lantern Lake', W / 2, 158, 34, '#ffe9a8', 'center');
  const lines = [
    'HOLD Space / mouse — charge cast power, RELEASE to throw.',
    'Watch the bobber. When ! flashes, TAP Space / click to strike!',
    'REELING: hold to pull the fish in, release to ease tension.',
    'Keep the needle in the GREEN. Red = snapped line!',
    'Catches are counted, weighed, logged and sold for coins.',
    'L — catch log & tackle shop (upgrade rod, line, lure, bait).',
    '1 / 2 / 3 — move between Lantern Dock, Reed Hollow, Ember Cove.',
    'P pause · M mute · H help. Sell 300 coins of fish each day!',
  ];
  lines.forEach((l, i) => text(l, W / 2, 214 + i * 40, 20, '#f5e9cf', 'center', false));
  text('Press H or Esc to close', W / 2, 548, 18, '#d8c9a3', 'center', false);
}
function drawRain() {
  // Reed Hollow drizzles: rain streaks + extra surface rings, fish bite faster there.
  if (G.spot !== 1) return;
  ctx.strokeStyle = 'rgba(200,230,255,0.5)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  for (let i = 0; i < 110; i++) {
    const x = ((i * 173 + G.time * 260) % (W + 80)) - 40;
    const y = ((i * 97 + G.time * 620) % (WATER_Y + 30));
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 17); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(220,245,255,0.4)';
  for (let i = 0; i < 14; i++) {
    const x = (i * 211 + Math.floor(G.time * 2) * 67) % W;
    const r = 4 + ((G.time * 22 + i * 9) % 16);
    ctx.beginPath(); ctx.ellipse(x, WATER_Y + 10 + (i % 4) * 12, r * 1.8, r * 0.45, 0, 0, 6.29); ctx.stroke();
  }
}
function draw() {
  drawSky();
  drawWater();
  drawRain();
  for (const s of swimmers) {
    drawFish(s.x, s.y + Math.sin(s.ph * 0.7) * 5, s.sp, s.size, s.dir, s.ph, 0.92);
  }
  if (G.mode === 'reeling' && G.hookFish) {
    drawFish(G.hookFish.x, G.hookFish.y, G.hookFish.sp, 0.85 + G.hookFish.kg * 0.05, -1, G.time * 11);
  }
  drawDockAndAngler();
  drawLineAndBobber();
  drawEffects();
  if (G.mode === 'title') { drawTitle(); return; }
  drawHUD();
  drawCatchPopup();
  if (G.overlay === 'shop') drawShop();
  else if (G.overlay === 'help') drawHelp();
  else if (G.overlay === 'pause') {
    ctx.fillStyle = 'rgba(6,12,24,0.55)'; ctx.fillRect(0, 0, W, H);
    text('⏸ PAUSED — press P to resume', W / 2, H / 2, 40, '#ffe9a8', 'center');
  }
  if (G.mode === 'summary') drawSummary();
}

// ---------------- input ----------------
function pressDown() {
  audio.wake();
  if (G.overlay) return;
  if (G.mode === 'title') { startDay(); return; }
  if (G.mode === 'summary') { G.day += 1; G.catches = 0; G.log = []; startDay(); return; }
  G.holding = true;
  if (G.mode === 'idle') beginCharge();
  else if (G.mode === 'bite') strike();
}
function pressUp() {
  G.holding = false;
  if (G.mode === 'charging') releaseCast();
}
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'enter') { e.preventDefault(); pressDown(); }
  else if (k === 'l') { audio.wake(); G.overlay = G.overlay === 'shop' ? null : 'shop'; }
  else if (k === 'h') G.overlay = G.overlay === 'help' ? null : 'help';
  else if (k === 'p') G.overlay = G.overlay === 'pause' ? null : 'pause';
  else if (k === 'm') { audio.muted = !audio.muted; say(audio.muted ? 'Sound off' : 'Sound on'); }
  else if (k === 'escape') G.overlay = null;
  else if (['1', '2', '3'].includes(k) && !G.overlay && G.mode !== 'title') {
    G.spot = Number(k) - 1; spawnSwimmers();
    say(`Moved to ${SPOTS[G.spot].name}`);
  } else if (['4', '5', '6', '7'].includes(k) && G.overlay === 'shop') {
    buyUpgrade(UPGRADES[Number(k) - 4]);
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') pressUp();
});
canvas.addEventListener('mousedown', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width), y = (e.clientY - r.top) * (H / r.height);
  if (G.overlay === 'shop') {
    UPGRADES.forEach((u, i) => {
      const uy = 226 + i * 84;
      if (x >= 648 && x <= 1112 && y >= uy && y <= uy + 72) buyUpgrade(u);
    });
    return;
  }
  pressDown();
});
window.addEventListener('mouseup', pressUp);
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  G.mouseX = (e.clientX - r.left) * (W / r.width);
  G.mouseY = (e.clientY - r.top) * (H / r.height);
});

// ---------------- screenshot / demo states (real renders, seeded) ----------------
function seedDemoCatch(spIdx, kg, count) {
  const sp = SPECIES[spIdx];
  const value = fishValue(sp, kg);
  G.log.unshift({ name: sp.name, kg, value, sp });
  G.records[sp.id] = Math.max(G.records[sp.id] || 0, kg);
  return { sp, kg, value, count };
}
if (shot === 'title') {
  G.mode = 'title';
} else if (shot === 'cover' || shot === 'catch' || shot === 'shop') {
  G.mode = 'idle'; G.coins = 186; G.catches = 7; G.score = 412; G.dayValue = 237; G.bestKg = 4.2; G.dayLeft = 96;
  seedDemoCatch(1, 1.1, 3); seedDemoCatch(2, 2.0, 5); seedDemoCatch(4, 3.4, 7);
  G.catches = 7;
  if (shot === 'cover') {
    // Mid-reel: fish on the line, tension needle in the green.
    const sp = SPECIES[4];
    G.mode = 'reeling'; G.tension = 0.52; G.reelDist = 0.55; G.holding = true;
    G.bobber = { tx: 1010, ty: WATER_Y + 4 };
    G.hookFish = { sp, kg: 3.4, value: fishValue(sp, 3.4), x: 800, y: WATER_Y + 92, ph: 1 };
    say('Hooked! Hold & release to keep tension in the green!', 9);
    for (let i = 0; i < 5; i++) addRipple(800 + (i - 2) * 26, WATER_Y + 8, i === 2);
    addSplash(800, WATER_Y + 2, 18);
  } else if (shot === 'catch') {
    G.popup = seedDemoCatch(6, 2.6, 8); G.popupT = 9; G.mode = 'caught';
    G.catches = 8; G.dayValue = 237 + G.popup.value; G.coins = 186 + G.popup.value; G.score = 412 + G.popup.value;
    addSplash(ANGLER_X + 150, WATER_Y + 4, 20);
  } else {
    G.overlay = 'shop';
    seedDemoCatch(0, 0.4, 1); seedDemoCatch(3, 4.2, 6); seedDemoCatch(5, 5.8, 7);
    G.levels = { rod: 2, line: 1, lure: 1, bait: 2 };
  }
}

// Test hooks (used by headless play-test; harmless in normal play).
window.__lake = { G, pressDown, pressUp, buyUpgrade, UPGRADES, SPECIES };

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (shot) G.time += dt; // seeded screenshot states stay exactly as posed
  else if (G.overlay !== 'pause') update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
