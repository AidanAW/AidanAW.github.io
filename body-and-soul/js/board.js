// The board on one phone: the house, who can see what, the playing pieces and how they move.
// Board.show(view, G, extra) draws a moment. Board.play(frame) acts out one thing the rules say happened.
(function (root) {
const R = root.Rules, { k, unk, same } = R, NS = 'http://www.w3.org/2000/svg', INK = '#0c0811', HUE = { body: '#ffc677', soul: '#9ff0e4' };
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)'), nap = ms => (B.fast ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
const slug = n => n.toLowerCase().replace(' ', '-'), mid = p => [p[0] * 100 + 50, p[1] * 100 + 50];
let G = null, view = 'body', extra = {}, cam = null, mapOn = false, cc = null, gliding = false, W = null, was = { view: null, set: new Set() }, tok = {}, moving = new Set(), built = '', shot = null;

/* ---------- The house picture: one in colour, one grey for places you only remember ---------- */
const pics = {}, load = n => (pics[n] ??= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete pics[n]; no(new Error('Missing picture ' + n)); }; i.src = 'img/' + n; }));
let drawing = null, turnOf = Promise.resolve();      // one picture at a time, and only for the newest house
function house(g) { if (built === g.h) return Promise.resolve(); if (drawing && drawing.h === g.h) return drawing.p; const job = { h: g.h }; drawing = job; job.p = turnOf.then(() => (drawing === job ? paintHouse(g, job) : null)).finally(() => { if (drawing === job) drawing = null; }); turnOf = job.p.catch(() => {}); return job.p; }
async function paintHouse(g, job) {
  B.drawn++; const Z = 360, T = Object.values(g.T), tomb = R.tomb(g), way = tomb.k.slice(-1), den = R.den2(g), dw = den && den.k.slice(-1), names = T.map(t => (t === tomb ? 'tomb-' + way : t === den ? 'den-' + dw : t.n === 'Basement' ? 'stairs-' + dw : t.n === 'Crypt' ? 'crypt-' + way : t.n ? 'room-' + slug(t.n) : 'way-' + t.ex) + '.jpg');
  await Promise.all([...names, ...'NESW'.split('').map(d => 'gap-' + d + '.webp')].map(load)); try { await document.fonts.load('38px Jolly'); } catch {}
  const c = document.createElement('canvas'); c.width = g.size[0] * Z; c.height = g.size[1] * Z; const x = c.getContext('2d', { willReadFrequently: true });
  for (const [i, t] of T.entries()) { const X = t.c * Z, Y = t.r * Z; x.drawImage(await load(names[i]), X, Y, Z, Z); if (t.n) for (const d of t.ex) x.drawImage(await load('gap-' + d + '.webp'), X, Y, Z, Z); }
  for (const t of T) if (t.n && (t.n !== 'Crypt' || (t === tomb) === (way === 'N')) && (t.n !== 'Basement' || (t === den) === (dw === 'N'))) { x.save(); x.translate((t.c + .5) * Z, t.r * Z + (t.ex.includes('N') ? 74 : 33)); x.rotate(((t.c * 7 + t.r * 3) % 5 - 2) * .02); x.font = '44px Jolly, Georgia, serif'; const w = x.measureText(t.n).width / 2 + 20;
    x.beginPath(); [[-w, -22], [w - 3, -25], [w + 11, -2], [w, 21], [-w + 3, 24], [-w - 9, 2]].forEach(p => x.lineTo(...p)); x.closePath(); x.fillStyle = '#c49a5e'; x.strokeStyle = INK; x.lineWidth = 5; x.lineJoin = 'round'; x.fill(); x.stroke(); x.fillStyle = '#1d0f0a'; x.textAlign = 'center'; x.fillText(t.n, 0, 13); x.restore(); }
  const save = () => new Promise(r => c.toBlob(b => r(URL.createObjectURL(b)), 'image/jpeg', .86)), colour = await save(), px = x.getImageData(0, 0, c.width, c.height), d = px.data;
  for (let i = 0; i < d.length; i += 4) { const v = .17 * d[i] + .3 * d[i + 1] + .1 * d[i + 2]; d[i] = v + 11; d[i + 1] = v + 10; d[i + 2] = v * 1.08 + 19; } x.putImageData(px, 0, 0); const grey = await save(); c.width = c.height = 0; if (drawing !== job || !$('iG')) { URL.revokeObjectURL(colour); URL.revokeObjectURL(grey); return; }
  for (const id of ['iG', 'iP', 'iM']) { const e = $(id), old = e.getAttribute('href'); e.setAttribute('width', g.size[0] * 300); e.setAttribute('height', g.size[1] * 300); e.setAttribute('href', id === 'iG' ? grey : colour); if (old && id !== 'iP') URL.revokeObjectURL(old); }
  built = g.h;
}

/* ---------- Setting up ---------- */
const HTML = `<svg id="svg" role="img" aria-label="The board. Tap a square to plan a move." xmlns="${NS}"><defs><radialGradient id="warm"><stop offset="0" stop-color="#ffc864" stop-opacity=".62"/><stop offset=".6" stop-color="#ff9d3a" stop-opacity=".36"/><stop offset="1" stop-color="#ff7a2a" stop-opacity=".2"/></radialGradient><clipPath id="cK"></clipPath><clipPath id="cM"></clipPath><clipPath id="cP"></clipPath></defs>
<rect x="-1500" y="-1500" width="5000" height="5000" fill="#08060f"/><image id="iG" clip-path="url(#cK)"/><g opacity=".5"><image id="iP" clip-path="url(#cP)"/></g><g clip-path="url(#cM)"><image id="iM"/><rect id="tint" width="1800" height="1800" fill="#4a6cb0" opacity="0"/></g>
<path id="eP" fill="none" stroke-width="3.5" stroke-dasharray="2 11" stroke-linecap="round" opacity=".75"/><path id="eM" fill="none" stroke-width="4" stroke-dasharray="2 11" stroke-linecap="round"/><g id="things"></g><g id="plan"></g><g id="tokens"></g><g id="fx"></g></svg>
<div id="odds" class="dice" role="img"></div><div id="gloom"></div><div id="call" hidden></div><div id="die" hidden></div><div id="tools"><button type="button" id="jot">Note</button><button type="button" id="centre" hidden>Back to me</button><button type="button" id="map" aria-pressed="false">Map</button></div>`;
function mount(el, onTap, onNote) {
  el.innerHTML = HTML; tok = {}; built = ''; drawing = null; cam = null; mapOn = false; cc = null; W = null; shot = null; was = { view: null, set: new Set() }; moving.clear();
  $('tokens').innerHTML = '<path id="th" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="2 12" opacity=".9"/>';
  for (const n of ['child', 'soul', 'ghost', 'golem', 'beast', 'body']) { const g = document.createElementNS(NS, 'g'); g.dataset.t = n; g.innerHTML = `<ellipse rx="30" ry="9" cy="6" fill="#000" opacity=".45"/><g>${n === 'child' ? '<image href="img/i-shadow.webp" x="-42" y="-76" width="84" height="84"/>' : `<image href="img/${n}.webp" x="-140" y="-230" width="280" height="300"/>`}<g></g></g>`; $('tokens').append(g); tok[n] = { g, sh: g.firstChild, art: g.lastChild, load: g.lastChild.lastChild, x: 0, y: 0, lift: 0, sx: 1, sy: 1, rot: 0, op: 1 }; }
  $('map').onclick = () => { mapOn = !mapOn; cam = null; draw(); }; $('centre').onclick = () => { cam = null; draw(); }; $('jot').onclick = onNote;
  const s = $('svg'); let drag = null;
  s.onpointerdown = e => { const v = camera(); drag = { x: e.clientX, y: e.clientY, c: [v[0] + v[2] / 2, v[1] + v[3] / 2], s: v[2] / s.clientWidth, moved: false }; s.setPointerCapture(e.pointerId); };
  s.onpointermove = e => { if (!drag || mapOn) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.moved && Math.hypot(dx, dy) < 9) return; drag.moved = true; cam = [Math.max(0, Math.min(G.size[0] * 300, drag.c[0] - dx * drag.s)), Math.max(0, Math.min(G.size[1] * 300, drag.c[1] - dy * drag.s))]; s.setAttribute('viewBox', camera().join(' ')); $('centre').hidden = false; };
  s.onpointercancel = () => { drag = null; };
  s.onpointerup = e => { const d = drag; drag = null; if (!d || d.moved || !G) return; const b = s.getBoundingClientRect(), v = camera(), X = v[0] + (e.clientX - b.left) * v[2] / b.width, Y = v[1] + (e.clientY - b.top) * v[3] / b.height; mapOn = false; onTap([Math.floor(X / 100), Math.floor(Y / 100)], R.doors(G).find(q => Math.abs(q.x - X) < 50 && Math.abs(q.y - Y) < 60)); draw(); };
}

/* ---------- Drawing ---------- */
const pic = (n, p, o = 1) => `<image href="img/${n}.webp" x="${p[0] * 100 - 90}" y="${p[1] * 100 - 150}" width="280" height="300" opacity="${o}"/>`;
const icon = (n, p, o = 1, s = 84) => `<image href="img/i-${n}.webp" x="${p[0] * 100 + 50 - s / 2}" y="${p[1] * 100 + 50 - s / 2}" width="${s}" height="${s}" opacity="${o}"/>`;
const rects = set => [...set].map(s => { const [x, y] = unk(s); return `<rect x="${x * 100}" y="${y * 100}" width="100" height="100"/>`; }).join('');
const edge = set => { let d = ''; for (const s of set) { const [x, y] = unk(s), X = x * 100, Y = y * 100; if (!set.has(k([x, y - 1]))) d += `M${X} ${Y}h100`; if (!set.has(k([x, y + 1]))) d += `M${X} ${Y + 100}h100`; if (!set.has(k([x - 1, y]))) d += `M${X} ${Y}v100`; if (!set.has(k([x + 1, y]))) d += `M${X + 100} ${Y}v100`; } return d; };
const NEAR9 = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => [a, b])), nearly = (set, p) => NEAR9.some(([a, b]) => set.has(k([p[0] + a, p[1] + b])));
function camera() {
  const b = $('board').getBoundingClientRect(), a = (b.height || 1) / (b.width || 1);
  if (mapOn) { const t = G.known.map(i => G.T[i]), x0 = Math.min(...t.map(q => q.c)) * 300 - 60, x1 = Math.max(...t.map(q => q.c)) * 300 + 360, y0 = Math.min(...t.map(q => q.r)) * 300 - 60, y1 = Math.max(...t.map(q => q.r)) * 300 + 360, w = Math.max(x1 - x0, (y1 - y0) / a); return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - w * a / 2, w, w * a]; }
  if (shot) return [shot[0] - shot[2] / 2, shot[1] - shot[2] * a / 2, shot[2], shot[2] * a];
  const w = Math.max(1060, 860 / a), c = cam || cc || [G[view][0] * 100 + 50, G[view][1] * 100 + 20]; return [c[0] - w / 2, c[1] - w * a / 2, w, w * a];
}
function show(v, g, x = {}) { view = v; G = g; extra = x; draw(); }
function draw() {
  if (!G || !tok.body) return; const fast = B.fast || calm.matches, me = view, pal = me === 'body' ? 'soul' : 'body';
  if (was.view !== me || fast) cc = [G[me][0] * 100 + 50, G[me][1] * 100 + 20];
  const mine = R.sight(G, me), theirs = R.sight(G, pal); $('svg').setAttribute('viewBox', camera().join(' '));
  $('cK').innerHTML = G.known.map(i => `<rect x="${G.T[i].c * 300}" y="${G.T[i].r * 300}" width="300" height="300"/>`).join(''); $('cM').innerHTML = rects(mine); $('cP').innerHTML = rects(theirs); $('tint').setAttribute('opacity', me === 'soul' ? .13 : 0);
  $('eM').setAttribute('d', edge(mine)); $('eM').setAttribute('stroke', HUE[me]); $('eP').setAttribute('d', edge(theirs)); $('eP').setAttribute('stroke', HUE[pal]);
  if (was.view === me && !mapOn) { const n = [...mine].filter(q => !was.set.has(q)); if (n.length && n.length < 60) fx(n.map(q => { const [x, y] = unk(q); return `<rect class="veil" x="${x * 100}" y="${y * 100}" width="100" height="100"/>`; }).join(''), 420); } was = { view: me, set: mine };
  let late = '', t = ''; for (const d of R.doors(G)) t += `<image href="img/door.webp" x="${d.x - 42}" y="${d.y - 52}" width="84" height="105"/>`;
  // a lit candle warms its whole room
  for (const p of G.glow) { const q = R.tileAt(G, p), [x, y] = mid(p); if (q) t += `<rect class="warm" x="${q.c * 300 + 4}" y="${q.r * 300 + 4}" width="292" height="292" rx="20" fill="url(#warm)"/>`; t += pic('glow', p, .95) + `<image class="flick" style="transform-origin:${x}px ${y + 20}px" href="img/i-candle.webp" x="${x - 48}" y="${y - 62}" width="96" height="96"/>`; }
  for (const id of G.cursed) if (G.known.includes(id)) { const q = G.T[id], c = mid(R.sq(q, 4)); if (me === 'body' && R.hazy(G, id)) t += `<image class="haze" href="img/haze.webp" x="${q.c * 300}" y="${q.r * 300}" width="300" height="300"/>`; if (me === 'soul' && G.woken.includes(id) && G.live.includes(id) && G.summon && R.seesLive(G, id)) t += `<image class="forming" href="img/swirl.webp" x="${c[0] - 100}" y="${c[1] - 100}" width="200" height="200"/>`; }
  for (const s in G.scorch) if (G.scorch[s] > G.turn && R.tileAt(G, unk(s))) { const [x, y] = mid(unk(s)); t += `<image href="img/scorch.webp" x="${x - 60}" y="${y - 60}" width="120" height="120"/><text x="${x}" y="${y + 9}" text-anchor="middle" font-family="Averia" font-weight="700" font-size="26" fill="#c9b9a0">${G.scorch[s] - G.turn}</text>`; }
  const kit = G.T[R.find(G, 'Kitchen')]; if (G.known.includes(kit.c + ',' + kit.r)) { const [x, y] = mid(R.sq(kit, 0)); t += `<g transform="translate(${x + 4} ${y - 30})"><circle r="27" fill="#eadfc4" stroke="${INK}" stroke-width="5"/><image href="img/i-match.webp" x="-23" y="-23" width="46" height="46"/></g>`; }
  if (me === 'body') for (const r of R.live(G)) if (r.id === 'whispers') for (const p of r.d.at) if (r.d.seen.some(q => same(p, q))) t += icon('whisper', p, nearly(mine, p) ? 1 : .5);
  // what this game's rituals add to the house
  const tick = p => { const [x, y] = mid(p); return `<g transform="translate(${x + 32} ${y - 30})"><circle r="19" fill="#5fae6f" stroke="${INK}" stroke-width="4"/><path d="M-9 0L-2 8L10 -8" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>`; };
  const mould = (p, o, more = '') => { const [x, y] = mid(p); return `<image class="mould ${more}" href="img/mould.webp" x="-54" y="-54" width="108" height="108" opacity="${o}" transform="translate(${x} ${y}) rotate(${(p[0] * 5 + p[1] * 3) % 4 * 90})"/>`; };
  if (G.rot) { for (const p of G.rot.at) if (R.tileAt(G, p)) t += mould(p, mine.has(k(p)) || nearly(mine, p) ? 1 : .55);
    if (me === 'body') for (const p of G.rot.next) if (R.tileAt(G, p) && nearly(mine, p)) { const [x, y] = mid(p); t += mould(p, .4) + `<rect class="creep" x="${x - 45}" y="${y - 45}" width="90" height="90" rx="18" fill="none" stroke="#b9d36a" stroke-width="6" stroke-dasharray="13 11"/>`; } }
  for (const r of G.rituals) if (!r.done) {
    if (r.id === 'rot' && me === 'body' && G.rot && r.d.met && R.tileAt(G, G.rot.heart)) { const [x, y] = mid(G.rot.heart); t += `<g class="beat" style="transform-origin:${x}px ${y}px">${icon('heart', G.rot.heart, 1, 92)}</g>`; }
    if (r.id === 'halls') r.d.at.forEach((p, i) => { if (R.tileAt(G, p)) t += r.d.lit[i] ? pic('glow', p, .5) + icon('torch', p, 1, 92) : icon('torch-out', p, .95, 88); });
    if (r.id === 'bells') for (const n of [r.d.a, r.d.b]) { const p = r.d.at[n], now = (r.s === 0) === (n === r.d.a) ? 'body' : 'soul'; if (R.tileAt(G, p)) { const [x, y] = mid(p); t += `<circle cx="${x}" cy="${y}" r="45" fill="${HUE[now]}33" stroke="${HUE[now]}" stroke-width="6"/>` + icon('bell', p, 1, 74) + (r.d.rung === now ? tick(p) : ''); } }
    if (r.id === 'procession') r.d.at.forEach((p, i) => { if (R.tileAt(G, p)) { const [x, y] = mid(p); t += icon('portrait', p, r.s > i ? .6 : 1, 84) + `<g transform="translate(${x - 30} ${y + 28})"><circle r="20" fill="#ffe3a8" stroke="${INK}" stroke-width="4"/><text y="10" text-anchor="middle" font-family="Averia,Georgia,serif" font-weight="700" font-size="29" fill="#1d0f0a">${i + 1}</text></g>` + (r.s > i ? tick(p) : ''); } });
  }
  for (const r of G.rituals) if (r.id === 'penta' && r.d.lit.length) { const q = G.T[R.find(G, 'Ritual room')]; if (G.known.includes(q.c + ',' + q.r)) { if (r.s && (!r.done || G.bound)) { const c = mid(R.sq(q, 4)); t += `<circle class="hark" cx="${c[0]}" cy="${c[1]}" r="46" fill="#ff9d3a33" stroke="#ffc864" stroke-width="7" stroke-dasharray="16 10"/>`; } for (const n of r.d.lit) { const p = R.sq(q, n), [x, y] = mid(p); t += pic('glow', p, .6) + `<image class="flick" style="transform-origin:${x}px ${y + 20}px" href="img/i-candle.webp" x="${x - 38}" y="${y - 52}" width="76" height="76"/>`; } } }
  if (G.last && G.last.id === 'trips') { const q = R.tomb(G), [x, y] = mid(R.sq(q, 4)), both = G.last.d.laid.length === 2; if (G.last.d.laid.includes('bones')) t += `<image href="img/i-bones.webp" x="${x - 34}" y="${y - 26}" width="68" height="68"/>`; if (both) t += `<image class="flick" style="transform-origin:${x}px ${y + 40}px" href="img/i-blaze.webp" x="${x - 85}" y="${y - 118}" width="170" height="170"/>`; else if (G.last.d.laid.includes('flame')) t += `<image class="flick" style="transform-origin:${x}px ${y + 10}px" href="img/i-flame.webp" x="${x - 40}" y="${y - 74}" width="80" height="80"/>`; }
  // the beast's chains, and which way the golem's going
  const cage = G.rituals.find(r => r.id === 'beast'), den = cage && R.den2(G); if (den && G.known.includes(den.c + ',' + den.r)) { const c = mid(R.sq(den, 4)); R.rings(G).forEach((p, i) => { const [x, y] = mid(p), cut = cage.d.burnt.includes(i); if (!cut) t += `<path d="M${x} ${y}L${c[0]} ${c[1]}" stroke="${INK}" stroke-width="17" fill="none"/><path d="M${x} ${y}L${c[0]} ${c[1]}" stroke="#a7a2b8" stroke-width="9" stroke-dasharray="15 8" fill="none"/><circle cx="${x}" cy="${y}" r="19" fill="#0c0811aa" stroke="${INK}" stroke-width="15"/><circle cx="${x}" cy="${y}" r="19" fill="none" stroke="#c9c4d8" stroke-width="7"/>`; else t += icon('chain-cut', p, .9, 66); }); }
  if (G.golem && !G.golem.stone) { let q = G.golem.at; R.golemNext(G).forEach((p, i) => { if (R.tileAt(G, p)) { const [x, y] = mid(p), a = Math.atan2(p[1] - q[1], p[0] - q[0]) * 180 / Math.PI; t += `<g transform="translate(${x} ${y}) rotate(${a})" opacity="${i ? .75 : .95}"><path d="M-22 -26L22 0L-22 26L-8 0Z" fill="#dba078" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/></g>`; } q = p; }); }
  if (G.inside) { const [x, y] = mid(G.inside); t += `<rect class="inhab" x="${x - 47}" y="${y - 47}" width="94" height="94" rx="16" fill="#5fdccb55" stroke="#9ff0e4" stroke-width="6"/>`; }
  for (const id in G.items) if (id !== 'shadow' && R.ITEMS[id].realm === me && R.tileAt(G, G.items[id])) { const on = mine.has(k(G.items[id])); if (on || G.met.includes(id)) t += icon(id, G.items[id], on ? 1 : .45); }
  const badge = (p, n) => { const [x, y] = mid(p); return `<g transform="translate(${x + 34} ${y - 34})"><circle r="21" fill="#eadfc4" stroke="${INK}" stroke-width="4"/><text y="10" text-anchor="middle" font-family="Averia" font-weight="700" font-size="29" fill="${INK}">${n}</text></g>`; };
  if (G.lure) t += pic('rattle', G.lure.on, .95) + badge(G.lure.on, G.lure.turns); if (G.fire) t += pic('fire', G.fire.at, 1) + badge(G.fire.at, G.fire.turns);
  for (const w of ['body', 'soul']) if (G.marks[w]) { const [x, y] = mid(G.marks[w]); t += `<g class="mark" transform="translate(${x} ${y})"><path d="M-40 -22V-40H-22M22 -40H40V-22M40 22V40H22M-22 40H-40V22" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/><path d="M-40 -22V-40H-22M22 -40H40V-22M40 22V40H22M-22 40H-40V22" fill="none" stroke="${HUE[w]}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g>`; }
  // where a noise draws the ghost: the floor beside it. The soul also sees the way it will go, and how far the noise and the body are from it.
  const H = extra.heed, spotAt = H ? H.at : G.lure && G.lure.at; if (spotAt) { const [x, y] = mid(spotAt); t += `<g class="hark" fill="none" stroke="#ffd76a"><circle cx="${x}" cy="${y}" r="24" stroke-width="7"/><circle cx="${x}" cy="${y}" r="40" stroke-width="4" opacity=".7"/></g>`; }
  if (H && me === 'soul') { const hue = H.why === 'lure' ? '#ffd76a' : '#ff6b6b', pts = [H.from, ...H.path].map(mid), n = pts.length, tag = (p, v, c) => { const [x, y] = mid(p); return `<g transform="translate(${x + 46} ${y - 62})"><circle r="23" fill="${c}" stroke="${INK}" stroke-width="5"/><text y="10" text-anchor="middle" font-family="Averia" font-weight="700" font-size="29" fill="${INK}">${v}</text></g>`; };
    if (n > 1) { const [a, b] = [pts[n - 2], pts[n - 1]], r = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, d = pts.map(p => p.join(' ')).join('L'); t += `<path d="M${d}" fill="none" stroke="${INK}" stroke-width="17" stroke-linejoin="round" stroke-linecap="round" opacity=".7"/><path class="heading" d="M${d}" fill="none" stroke="${hue}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="16 15"/><path d="M-16 -20L18 0L-16 20Z" transform="translate(${b[0]} ${b[1]}) rotate(${r})" fill="${hue}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`; }
    late = (H.d < 99 ? tag(H.at, H.d, '#ffd76a') : '') + (H.pd < 99 ? tag(H.prey, H.pd, '#ff8f8f') : ''); }
  $('things').innerHTML = t;
  let a = ''; if (extra.mode === 'throw') for (const s of R.throwable(G)) { const [x, y] = unk(s); a += `<rect x="${x * 100 + 12}" y="${y * 100 + 12}" width="76" height="76" rx="12" fill="#ff9d3a33" stroke="#ffb45a" stroke-width="4"/>`; }
  const P = extra.plan || W;
  if (P && P.path && P.path.length) { const o = P.from || 0, c = HUE[P.who], last = P.path.length - 1, pts = [G[P.who], ...P.path].map(p => mid(p).join(' ')).join('L');
    a += `<g opacity="${P.who === me ? 1 : .75}"><path d="M${pts}" fill="none" stroke="${INK}" stroke-width="16" stroke-linejoin="round" stroke-linecap="round" opacity=".6"/><path d="M${pts}" fill="none" stroke="${c}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="1 17"/>` + P.path.map((p, i) => { const [x, y] = mid(p), e = i === last; return `<circle cx="${x}" cy="${y}" r="${e ? 27 : 17}" fill="${P.bad ? '#a3152e' : c}" stroke="${INK}" stroke-width="4"/><text x="${x}" y="${y + (e ? 13 : 8)}" text-anchor="middle" font-family="Averia" font-weight="700" font-size="${e ? 36 : 23}" fill="${P.bad ? '#fff' : INK}">${i + 1 + o}</text>`; }).join('') + '</g>'; }
  if (P && P.spot) { const [x, y] = mid(P.spot); a += `<circle cx="${x}" cy="${y}" r="42" fill="none" stroke="${HUE[P.who]}" stroke-width="7" stroke-dasharray="12 9"/>`; } $('plan').innerHTML = a + late;
  const col = same(G.body, G.soul) ? .24 : 0;
  if (!moving.has('body')) pose('body', { x: G.body[0] - col, y: G.body[1], lift: 0, rot: 0 }); if (!moving.has('soul')) pose('soul', { x: G.soul[0] + col, y: G.soul[1], lift: 0, rot: 0, sx: 1, sy: 1, op: R.inWall(G) || G.inside ? .7 : 1 });
  const h = G.hold[me]; for (const n of ['body', 'soul']) tok[n].load.innerHTML = n === me && h ? `<image href="img/i-${h}.webp" x="14" y="-52" width="58" height="58"/>` : '';
  const g = extra.bare || (me === 'soul' ? R.spotted(G) : R.mirrored(G)), at = g ? G.ghost : me === 'soul' ? G.seen : null; if (!moving.has('ghost')) { if (at) pose('ghost', { x: at[0], y: at[1], lift: 0, rot: 0, sx: 1, sy: 1 }); pose('ghost', { op: !at ? 0 : g ? 1 : .32 }); }
  const kid = G.items.shadow; if (!moving.has('child')) { const on = me === 'soul' && kid && R.tileAt(G, kid), sure = on && mine.has(k(kid)); if (on) pose('child', { x: kid[0], y: kid[1], lift: 0, rot: 0, sx: 1, sy: 1 }); pose('child', { op: !on ? 0 : sure ? 1 : G.met.includes('shadow') ? .45 : 0 }); }
  if (!moving.has('golem')) { const g = G.golem, on = g && R.tileAt(G, g.at); if (on) { pose('golem', { x: g.at[0], y: g.at[1], lift: 0, rot: 0, sx: 1, sy: 1 }); const im = tok.golem.art.firstChild, src = `img/golem${g.stone ? '-stone' : ''}.webp`; if (im.getAttribute('href') !== src) im.setAttribute('href', src); } pose('golem', { op: on ? 1 : 0 }); }
  if (!moving.has('beast')) { const on = den && !cage.done && !cage.s && G.known.includes(den.c + ',' + den.r); if (on) { const p = R.sq(den, 4); pose('beast', { x: p[0], y: p[1], lift: 0, rot: 0, sx: 1.15, sy: 1.15 }); } pose('beast', { op: on ? 1 : 0 }); }
  ['child', 'body', 'soul', 'ghost', 'golem', 'beast'].sort((p, q) => tok[p].y - tok[q].y).forEach(n => $('tokens').append(tok[n].g)); follow();
  $('centre').hidden = !cam || mapOn; $('map').textContent = mapOn ? 'Close map' : 'Map'; $('map').setAttribute('aria-pressed', mapOn);
}

// flickering candles, pulsing rings and so on: one small step at a time, and only while there are any to see
let step = 0; setInterval(() => { const s = $('svg'); if (!s || document.hidden || calm.matches || document.querySelector('dialog[open]') || !s.querySelector('.warm,.flick,.hark,.heading,.forming,.beat,.creep,.inhab')) return; s.style.setProperty('--n', ++step); if (step % 2) s.classList.toggle('beat2'); }, 240);

/* ---------- Movement ---------- */
function pose(n, o) {
  const t = Object.assign(tok[n], o); t.g.setAttribute('transform', `translate(${t.x * 100 + 50} ${t.y * 100 + 80})`); t.g.setAttribute('opacity', t.op); t.art.setAttribute('transform', `translate(0 ${-t.lift}) rotate(${t.rot}) scale(${t.sx} ${t.sy})`); t.sh.setAttribute('transform', `scale(${1 - Math.min(.5, t.lift / 150)})`);
  const a = tok.body, b = tok.soul, X = a.x * 100 + 50, Y = a.y * 100 + 60 - a.lift, U = b.x * 100 + 50, V = b.y * 100 + 60 - b.lift; $('th').setAttribute('d', `M${X} ${Y}Q${(X + U) / 2} ${(Y + V) / 2 + 34} ${U} ${V}`);
}
const tween = (ms, fn) => (B.fast || calm.matches || document.hidden ? (fn(1), Promise.resolve()) : new Promise(done => { let t0; const f = t => { t0 ??= t; const u = Math.min(1, (t - t0) / ms); fn(u); u < 1 && !document.hidden ? requestAnimationFrame(f) : (u < 1 && fn(1), done()); }; requestAnimationFrame(f); setTimeout(() => { if (document.hidden) { fn(1); done(); } }, ms + 200); }));
const ease = u => (u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2), STYLE = { body: { ms: 215, lift: 44 }, soul: { ms: 195, lift: 16 }, ghost: { ms: 250, lift: 12 }, child: { ms: 230, lift: 26 }, golem: { ms: 430, lift: 9 }, beast: { ms: 95, lift: 30 } };
async function hop(n, to, i = 0, slow = 1) {
  const t = tok[n], x0 = t.x, y0 = t.y, st = STYLE[n], side = Math.sign(to[0] - x0) || (i % 2 ? 1 : -1); moving.add(n); follow();
  await tween(st.ms * slow, u => { const h = Math.sin(Math.PI * u), e = ease(u), c = 1 - Math.min(1, u * 4), q = n === 'body' ? { sx: 1 + .16 * c - .07 * h, sy: 1 - .18 * c + .1 * h, rot: side * 8 * h } : n === 'soul' ? { sx: 1 - .06 * h, sy: 1 + .08 * h, rot: side * 11 * h } : { sx: 1 + .05 * h, sy: 1 + .06 * h, rot: side * 13 * h }; pose(n, { x: x0 + (to[0] - x0) * e, y: y0 + (to[1] - y0) * e, lift: st.lift * h, ...q }); });
  moving.delete(n); if (!B.fast) { if (n !== 'child') { puff(to, n); Sound.play(n, i); } } if (n === 'body') tween(130, u => { if (!moving.has(n)) pose(n, { sx: 1 + .13 * (1 - u), sy: 1 - .15 * (1 - u), rot: 0 }); });
}
const fx = (html, ms) => { if (B.fast || calm.matches) return; const g = document.createElementNS(NS, 'g'); g.innerHTML = html; $('fx').append(g); setTimeout(() => g.remove(), ms); };
const puff = (p, n) => { const [x, y] = mid(p), c = { body: '#e8d2ac', soul: '#9ff0e4', ghost: '#b9b0ff', golem: '#dba078', beast: '#8a7f9c' }[n]; fx(n === 'body' ? [-1, 1].map(d => [0, 1].map(j => `<circle class="dust" style="--dx:${d * (26 + j * 16)}px;--dy:${-6 - j * 9}px" cx="${x + d * 14}" cy="${y + 38}" r="${9 - j * 3}" fill="${c}"/>`).join('')).join('') : `<ellipse class="ring" cx="${x}" cy="${y + 36}" rx="30" ry="11" fill="none" stroke="${c}" stroke-width="5"/>`, 500); };
const floatUp = (p, t, c) => { const [x, y] = mid(p); fx(`<text class="rise" x="${x}" y="${y - 70}" text-anchor="middle" font-family="Jolly" font-size="58" fill="${c}" stroke="${INK}" stroke-width="9" paint-order="stroke">${t}</text>`, 1100); };
const boom = (p, c) => { const [x, y] = mid(p); fx([0, 1, 2].map(i => `<circle class="boom" style="animation-delay:${i * .14}s" cx="${x}" cy="${y}" r="150" fill="none" stroke="${c}" stroke-width="7"/>`).join(''), 1100); };
// the view glides after whoever is moving on this phone
function follow() { if (gliding || cam || mapOn || shot || B.fast || calm.matches) return; gliding = true; const f = () => { if (!tok[view] || !$('svg')) { gliding = false; return; } const t = tok[view], g = [t.x * 100 + 50, t.y * 100 + 20]; if (!cc) cc = g; const dx = g[0] - cc[0], dy = g[1] - cc[1]; cc = [cc[0] + dx * .11, cc[1] + dy * .11]; if (!cam && !mapOn) $('svg').setAttribute('viewBox', camera().join(' ')); if (cam || mapOn || shot || (Math.hypot(dx, dy) < 1 && !moving.size)) { gliding = false; return; } requestAnimationFrame(f); }; requestAnimationFrame(f); }

// Close-ups: the camera leaves the player and frames a square, w units across. zoom() with no square goes back.
async function zoom(ms, p, w) {
  if (B.fast || calm.matches) return; cam = null; mapOn = false; const v = camera(), a = [v[0] + v[2] / 2, v[1] + v[3] / 2, v[2]]; let b; if (p) { const m = mid(p); b = [m[0], m[1] - 20, w]; } else { shot = null; const q = camera(); b = [q[0] + q[2] / 2, q[1] + q[3] / 2, q[2]]; }
  shot = a; await tween(ms, u => { const e = ease(u); shot = a.map((q, i) => q + (b[i] - q) * e); $('svg').setAttribute('viewBox', camera().join(' ')); }); if (!p) shot = null;
}
const gloom = v => { $('gloom').style.opacity = v; };
async function call(text, ms, cls = '') { const e = $('call'); e.textContent = text; e.className = cls; e.hidden = false; await nap(ms); e.hidden = true; }

// Acts out one frame. after() draws the moment that follows, words included.
async function play(f, i, after) {
  const g = f.G, S = Sound.play, soulish = view === 'soul', sees = q => soulish && R.sight(g, 'soul').has(k(q));
  if (f.t === 'step') { W = { who: f.who, path: [f.p, ...f.left], from: f.i }; draw();
    // about to walk into the ghost: it's there before your foot comes down
    if (f.doom) { gloom(1); S('sting'); pose('ghost', { op: 0, x: f.p[0], y: f.p[1] }); zoom(420, f.p, 620); await tween(420, u => pose('ghost', { op: u, sx: 1.25 - .25 * u, sy: 1.25 - .25 * u })); await nap(420); await hop(f.who, f.p, f.i, 2.2); W = null; return after(g, { bare: true }); }
    const kid = f.who === 'soul' && view === 'soul' && G.items.shadow, kid2 = g.items.shadow; await Promise.all([hop(f.who, f.p, f.i), kid && kid2 && !same(kid, kid2) ? hop('child', kid2, f.i) : 0]); W = f.left.length ? { who: f.who, path: f.left, from: f.i + 1 } : null; after(g);
    return; }
  W = null;
  if (f.t === 'caught') { S('caught'); after(g, { bare: true }); const b = $('board'); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); zoom(180, g[f.who], 520); await nap(g.over || g.nerve <= 0 ? 2300 : 1500); b.classList.remove('hit'); if (g.nerve <= 0) return; gloom(0); after(g); return zoom(450); }
  if (f.t === 'den') { if (g.over) return; return after(g); }
  if (f.t === 'scream') { S('scream'); after(g); boom(g.body, '#ff5a3c'); return nap(1000); }
  if (f.t === 'wake') { S('wake'); after(g); const X = f.at[0] * 100 + 50, Y = f.at[1] * 100 + 50; if (!soulish) fx([0, 1, 2, 3, 4, 5].map(i => `<image class="flee" style="--a:${i * 60}deg;animation-delay:${i * .06}s;transform-origin:${X}px ${Y}px" href="img/haze.webp" x="${X - 150}" y="${Y - 150}" width="300" height="300"/>`).join(''), 1700); if (f.up && soulish) boom(f.at, '#b9b0ff'); return call(soulish ? f.up ? 'It’s forming' : 'Something stirs' : 'The room wakes', 1500, 'ghost'); }
  if (f.t === 'peal') { S('peal'); after(g); for (const w of ['body', 'soul']) boom(g[w], HUE[w]); return call('Both bells ring', 1300); }
  if (f.t === 'golem') { const from = G.golem.at; if (!f.path.length) return after(g); if (f.turned) S('die'); let p0 = from; for (const [j, p] of f.path.entries()) { if (R.tileAt(g, p) || R.tileAt(g, p0)) { pose('golem', { op: 1, x: p0[0], y: p0[1] }); await hop('golem', p, j); } p0 = p; } return after(g); }
  // the beast is loose: everyone watches it bound to the ghost, then drive it home
  if (f.t === 'beast') { S('roar'); await call('The beast is loose!', 1300, 'ghost'); mapOn = true; $('svg').setAttribute('viewBox', camera().join(' ')); const quick = n => Math.min(1.5, 1900 / 95 / Math.max(1, n)), a = f.a, b = f.b, gh = G.ghost; moving.add('beast'); moving.add('ghost'); pose('beast', { op: 1, x: f.from[0], y: f.from[1], sx: 1.5, sy: 1.5 }); pose('ghost', { op: 1, x: gh[0], y: gh[1], sx: 1.4, sy: 1.4 });
    const run = async (n, p, m) => { const t = tok[n], x0 = t.x, y0 = t.y; await tween(95 * m, u => pose(n, { x: x0 + (p[0] - x0) * u, y: y0 + (p[1] - y0) * u, lift: 34 * Math.sin(Math.PI * u), rot: Math.sin(Math.PI * u) * 9 })); };
    if (!B.fast) { for (const [j, p] of a.slice(0, -1).entries()) { if (j % 3 === 0) S('paws'); await run('beast', p, quick(a.length)); } S('roar'); await nap(250); for (const [j, p] of b.entries()) { if (j % 3 === 0) S('paws'); await Promise.all([run('ghost', p, quick(b.length)), run('beast', j ? b[j - 1] : gh, quick(b.length))]); } S('exorcise'); await tween(400, u => { pose('beast', { op: 1 - u }); pose('ghost', { op: 1 - u }); }); }
    moving.delete('beast'); moving.delete('ghost'); mapOn = false; return after(g); }
  if (f.t === 'bound') { S('forming'); after(g); return call('Held by the pentagram', 1300, 'ghost'); }
  if (f.t === 'spat') { S('fling'); after(g); if (view === 'soul') boom(f.at, '#8fae4a'); return call('The rot spat the soul out', 1500); }
  if (f.t === 'door') { S('door'); after(g); const t = g.T[f.to]; fx(`<rect class="dark" x="${t.c * 300}" y="${t.r * 300}" width="300" height="300"/><image class="swing" href="img/door.webp" x="${f.x - 42}" y="${f.y - 52}" width="84" height="105"/>`, 750); return nap(560); }
  if (f.t === 'throw') { S('throw'); const [a, b] = mid(g.body), [x, y] = mid(f.at), im = document.createElementNS(NS, 'image'); im.setAttribute('href', 'img/fire.webp'); im.setAttribute('width', 280); im.setAttribute('height', 300); $('fx').append(im); await tween(460, u => { im.setAttribute('x', a + (x - a) * u - 140); im.setAttribute('y', b + (y - b) * u - 200 - 150 * Math.sin(Math.PI * u)); }); im.remove(); after(g); return puff(f.at, 'body'); }
  if (f.t === 'rattle') { S('rattle'); after(g); boom(f.at, '#9ff0e4'); return nap(700); }
  if (f.t === 'skim') { S('slime'); if (soulish) { const [a, b] = mid(f.at), [x, y] = mid(g.soul), im = document.createElementNS(NS, 'image'); im.setAttribute('href', 'img/blob.webp'); im.setAttribute('width', 280); im.setAttribute('height', 300); $('fx').append(im); await tween(420, u => { const e = ease(u); im.setAttribute('x', a + (x - a) * e - 140); im.setAttribute('y', b + (y - b) * e - 200 - 60 * Math.sin(Math.PI * u)); }); im.remove(); floatUp(g.soul, '+1', '#b8f58c'); } after(g); return nap(200); }
  if (f.t === 'mark') { S('die'); after(g); if (!f.off) boom(f.at, HUE[f.who]); return nap(150); }
  if (f.t === 'arrive') { const see = soulish && f.saw || f.doom; B.home(); S('wake'); await call('The ghost’s turn', 950, 'ghost'); if (f.doom) { gloom(1); S('sting'); pose('ghost', { op: 0, x: f.at[0], y: f.at[1] }); zoom(420, f.at, 620); await tween(600, u => pose('ghost', { op: u, sx: 1.3 - .3 * u, sy: 1.3 - .3 * u })); after(g, { bare: true }); return nap(500); } if (see) { boom(f.at, '#b9b0ff'); pose('ghost', { op: 0, x: f.at[0], y: f.at[1] }); await tween(500, u => pose('ghost', { op: u })); } after(g); return nap(see ? 700 : 250); }
  if (f.t === 'exorcise') { S('exorcise'); const t = g.T[f.room]; fx(`<rect class="blaze" x="${t.c * 300}" y="${t.r * 300}" width="300" height="300"/>`, 900); await nap(450); return after(g); }
  if (f.t === 'fling') { S('fling'); const n = f.who, t = tok[n], x0 = t.x, y0 = t.y; moving.add(n); follow(); await tween(560, u => { const e = ease(u), h = Math.sin(Math.PI * u); pose(n, { x: x0 + (f.to[0] - x0) * e, y: y0 + (f.to[1] - y0) * e, lift: 90 * h, rot: 360 * e, op: 1 - .5 * h }); }); moving.delete(n); pose(n, { rot: 0, op: 1 }); after(g); return puff(f.to, n); }
  if (f.t === 'roll') {
    B.home(); S('ghost'); await call(f.extra ? 'It heard that' : 'The ghost’s turn', 950, 'ghost');
    // everyone watches the die, and it looks the same whatever's coming. Nothing gives the catch away until it has landed.
    const d = $('die'), n = f.grand ? 16 : 7; d.hidden = false; d.className = 'roll'; for (let j = 0; j < n; j++) { d.textContent = R.LEVELS[g.level].die[Math.floor(Math.random() * 6)]; S('die'); await nap(80 + (f.grand ? j * 9 : 0)); } d.textContent = f.n; d.className = 'land'; await nap(f.grand ? 1300 : 700); d.hidden = true;
    after(g, { bare: f.doom }); if (f.doom) await nap(250); return;
  }
  if (f.t === 'gstep') {
    if (f.doom) {      // then it dawns on you: darker, closer and clearer with every step
      const far = f.i / Math.max(1, f.i + f.left); gloom(.25 + .75 * far); if (!f.i) S('dread'); if (tok.ghost.op < 1) pose('ghost', { op: Math.max(tok.ghost.op, .35 + .65 * far), x: G.ghost[0], y: G.ghost[1] });
      S('heart', f.i); const p = g[f.prey], q = f.p; zoom(420, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 560 + 130 * f.left); await hop('ghost', q, f.i, f.left ? 1.7 : 2.4); return after(g, { bare: true }); }
    const seen = was.view === 'soul' && G.hold.soul !== 'tune' && (R.sight(g, 'soul').has(k(G.ghost)) || sees(f.p)) || was.view === 'body' && (R.mirrored(G) || R.mirrored(g)); if (seen) { pose('ghost', { op: 1, x: G.ghost[0], y: G.ghost[1] }); await hop('ghost', f.p, f.i); } return after(g);
  }
  if (f.t === 'use' && f.k === 'light' && g.glow.length) { S('burn'); after(g); const p = g.glow[g.glow.length - 1]; boom(p, '#ffc864'); return nap(750); }
  if (f.t === 'use' || f.t === 'progress') { S(f.t === 'use' ? (/^(light|burn|end|torch|point|heart|lay|chain)$/.test(f.k) ? 'burn' : 'use') : 'step'); after(g); return nap(f.t === 'use' ? 420 : 200); }
  if (f.t === 'last') { S('dread'); gloom(1); after(g); await call('One ritual left', 1800, 'ghost'); return gloom(0); }
  if (f.t === 'ritual') { S('ritual'); after(g); return nap(900); }
  if (f.t === 'stove') { S('iron'); setTimeout(() => S('matches'), 200); after(g); floatUp(g.body, '+1', '#ffc677'); return nap(250); }
  if (f.drag) { for (const [j, p] of f.drag.entries()) await hop('soul', p, j); }
  if (f.t === 'pick' || f.t === 'drop') { S(f.who === 'body' ? f.t : f.t === 'pick' ? 'lift' : 'lay'); after(g); return nap(200); }
  if (f.t === 'stir') { S('stir'); after(g); return call('Something stirs', 1300, 'ghost'); }
  if (f.t === 'turn') { after(g); if (B.fast) return; S('turn'); return call('Turn ' + g.turn, 1000); }
  if (f.t === 'won') S('won'); after(g);
}
const B = { fast: false, settle() { mapOn = false; shot = null; W = null; if ($('gloom')) gloom(0); }, drawn: 0, mount, house, show, play, home() { cam = null; }, map(v) { mapOn = v; draw(); }, redraw: draw, at: p => { const s = $('svg'), b = s.getBoundingClientRect(), v = camera(), [x, y] = mid(p); return [b.left + (x - v[0]) * b.width / v[2], b.top + (y - v[1]) * b.height / v[3]]; } };
root.Board = B; addEventListener('resize', () => { if (G && $('svg')) draw(); });
})(window);
