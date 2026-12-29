// Haunted-house sounds, all made on the spot: wood, breath, slime, iron and bells, in a room with an echo.
// Nothing here is a plain steady tone. Struck things are several clashing notes that die away at different speeds.
(function (root) {
let ac = null, dry, wet;
const R = (a, b) => a + (b - a) * Math.random();
function build(c) {
  dry = c.createGain(); const soft = c.createWaveShaper(); soft.curve = Float32Array.from({ length: 1025 }, (_, i) => .92 * Math.tanh((i / 512 - 1) * 1.15)); dry.gain.value = .9; dry.connect(soft).connect(c.destination);     // rounds off anything too loud
  const n = Math.floor(c.sampleRate * 1.7), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let low = 0; for (let i = 0; i < n; i++) { const u = i / n; low += (Math.random() * 2 - 1 - low) * (.5 - .42 * u); d[i] = low * Math.pow(1 - u, 3.2); } }
  const v = c.createConvolver(), g = c.createGain(); v.buffer = b; g.gain.value = .5; wet = c.createGain(); wet.connect(v).connect(g).connect(dry);
}
function out(node, echo) { node.connect(dry); if (echo) { const s = ac.createGain(); s.gain.value = echo; node.connect(s).connect(wet); } }
function env(g, t, ms, vol, rise = .003) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + ms / 1000); }
const hiss = {}; function noise() { const k = ac.sampleRate; if (hiss[k] && hiss.ac === ac) return hiss[k]; const b = ac.createBuffer(1, k * 2, k), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; hiss.ac = ac; return (hiss[k] = b); }
// filtered noise, sliding from one pitch to another
function air(at, from, to, ms, vol, o = {}) {
  const t = ac.currentTime + Math.max(0, at) / 1000, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise(); s.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1.1;
  f.frequency.setValueAtTime(from, t); if (o.via) f.frequency.exponentialRampToValueAtTime(o.via, t + ms / 2200); f.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
  env(g, t, ms, vol, o.rise ?? ms / 2600); s.connect(f).connect(g); out(g, o.echo); s.start(t, Math.random()); s.stop(t + ms / 1000 + .02);
}
// a low thump that sags in pitch
function thud(at, f0, f1, ms, vol, echo) { const t = ac.currentTime + Math.max(0, at) / 1000, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + ms / 1000); env(g, t, ms, vol); o.connect(g); out(g, echo); o.start(t); o.stop(t + ms / 1000 + .02); }
// something struck: [ratio, loudness, how long it rings]
const WOOD = [[1, 1, 1], [2.57, .5, .55], [4.2, .28, .35], [6.1, .14, .22]], IRON = [[1, 1, 1], [1.48, .7, .8], [2.31, .5, .7], [3.17, .35, .5], [4.6, .2, .3]], BELL = [[.5, .6, 1.3], [1, 1, 1], [1.19, .6, .8], [1.5, .35, .6], [2, .5, .55], [2.74, .2, .35], [3.76, .1, .2]], CHINA = [[1, 1, 1], [1.83, .6, .7], [2.9, .3, .4]];
function strike(at, kind, f, ms, vol, echo, click = .5) {
  const t = ac.currentTime + Math.max(0, at) / 1000, m = ac.createGain(); out(m, echo);
  for (const [r, v, d] of kind) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f * r * R(.992, 1.008), t); if (kind === WOOD) o.frequency.exponentialRampToValueAtTime(f * r * .9, t + ms / 1000); env(g, t, ms * d, vol * v * .5, .002); o.connect(g).connect(m); o.start(t); o.stop(t + ms * d / 1000 + .02); }
  if (click) air(at, f * 5, f * 2.5, 22, vol * click, { rise: .001 });
}
// an old hinge: wood catching and slipping, faster then slower
function creak(at, ms, vol) {
  const t = ac.currentTime + Math.max(0, at) / 1000, n = Math.floor(ac.sampleRate * ms / 1000), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let i = 0;
  while (i < n) { const u = i / n, rate = 24 + 62 * Math.sin(Math.PI * Math.min(1, u * 1.15)) + R(-5, 5), a = R(.5, 1) * Math.sin(Math.PI * u) ** .6; for (let j = 0; j < 40 && i + j < n; j++) d[i + j] += a * (Math.random() * 1.2 - .3) * (1 - j / 40); i += Math.floor(ac.sampleRate / Math.max(14, rate)); }
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol; for (const [f, q, v] of [[310, 7, 1], [690, 9, .8], [1240, 9, .35]]) { const p = ac.createBiquadFilter(), h = ac.createGain(); p.type = 'bandpass'; p.frequency.setValueAtTime(f, t); p.frequency.linearRampToValueAtTime(f * 1.25, t + ms / 1000); p.Q.value = q; h.gain.value = v * 3.2; s.connect(p).connect(h).connect(g); } out(g, .5); s.start(t);
}
const crackle = (at, ms, vol) => { for (let q = 0; q < ms; q += R(25, 90)) air(at + q, R(900, 2600), R(500, 1200), R(8, 26), vol * R(.3, 1), { rise: .001, q: 2 }); };
const flare = (at, vol) => { air(at, 1900, 2700, 120, vol * .9, { q: .8, rise: .01 }); air(at + 90, 260, 620, 420, vol * 1.5, { type: 'lowpass', rise: .06, echo: .3 }); crackle(at + 140, 480, vol * .7); };
const SOUNDS = {
  body(i) { thud(0, 150 + (i % 2) * 14, 62, 95, .3); air(0, 900, 300, 45, .16); if (Math.random() < .12) creak(20, 170, .16); },
  soul(i) { air(0, 420 + (i % 2) * 90, 820 + (i % 2) * 90, 230, .24); },
  ghost() { air(0, 150, 95, 320, .4); thud(0, 62, 44, 300, .2); },
  slime() { air(0, 260, 340, 130, .5, { via: 900, q: 5, rise: .02 }); thud(20, 95, 175, 90, .22); air(120, 380, 210, 170, .42, { via: 760, q: 6, rise: .02 }); thud(150, 130, 70, 110, .2); },
  matches() { for (let i = 0; i < 6; i++) { const t = i * 48 + R(-10, 10); strike(t, WOOD, R(520, 760), 38, .11, .1, .6); air(t, 2400, 1500, 24, .1, { rise: .001 }); } },
  rattle() { let t = 0; for (let i = 0; i < 13; i++) { strike(t, WOOD, R(110, 330), R(60, 130), R(.2, .5), .35, .6); if (i % 4 === 2) strike(t + 12, CHINA, R(900, 1350), 90, .07, .4, .2); t += R(38, 105); } thud(0, 70, 46, 700, .3, .2); creak(140, 420, .2); },
  throw() { flare(0, .3); air(120, 500, 260, 340, .16, { echo: .2 }); },
  burn() { flare(0, .26); },
  exorcise() { flare(0, .42); air(60, 180, 900, 700, .34, { type: 'lowpass', echo: .5 }); strike(180, BELL, 110, 2200, .3, .5, .2); },
  door() { creak(0, 620, .5); strike(560, WOOD, 96, 170, .5, .5); thud(560, 90, 50, 190, .3, .3); },
  die(i) { strike(0, WOOD, R(300, 430), 55, .24, .25, .8); },
  roll() { strike(0, WOOD, 170, 120, .45, .4, .7); },
  caught() { air(0, 300, 1500, 300, .3, { rise: .27, echo: .6 }); thud(290, 105, 30, 900, .7, .5); strike(290, IRON, 58, 1500, .35, .6, .6); air(300, 1100, 120, 900, .4, { rise: .01, echo: .6 }); },
  wake() { air(0, 140, 700, 620, .3, { rise: .55, echo: .6 }); creak(420, 480, .3); thud(620, 70, 40, 700, .4, .4); },
  stir() { thud(0, 58, 38, 1100, .4, .5); creak(250, 800, .28); },
  fling() { air(0, 260, 380, 620, .34, { via: 1500, echo: .5 }); thud(480, 110, 60, 160, .3); },
  pick() { air(0, 700, 420, 110, .16); strike(60, WOOD, 210, 90, .22, .2, .4); },
  drop() { strike(0, WOOD, 130, 150, .4, .3); thud(0, 100, 55, 140, .25); },
  lift() { air(0, 330, 1050, 420, .32, { echo: .5 }); air(110, 480, 1400, 380, .1, { echo: .6 }); },
  lay() { air(0, 1000, 320, 420, .32, { echo: .5 }); },
  iron() { strike(0, IRON, 190, 260, .22, .3, .5); crackle(80, 260, .16); },
  use() { strike(0, WOOD, 190, 110, .25, .3); air(80, 300, 760, 420, .16, { echo: .5 }); },
  step() { strike(0, BELL, 262, 900, .12, .5, 0); },
  ritual() { strike(0, BELL, 196, 2400, .3, .55, .15); strike(520, BELL, 147, 2800, .28, .55, .15); air(0, 200, 900, 1300, .16, { echo: .6 }); },
  heart(i) { thud(0, 74, 40, 150, .75, .2); thud(170, 62, 36, 190, .55, .2); air(0, 120, 70 + i * 6, 260, .12, { type: 'lowpass' }); },
  dread() { air(0, 90, 520, 1500, .34, { rise: 1.2, echo: .7 }); strike(0, IRON, 49, 2200, .3, .7, 0); creak(300, 900, .22); },
  sting() { air(0, 1900, 260, 420, .42, { rise: .008, echo: .6 }); strike(0, IRON, 92, 900, .4, .7, .8); thud(0, 120, 36, 500, .6, .4); },
  scream() { air(0, 700, 1500, 900, .55, { via: 2300, q: 3.5, rise: .05, echo: .7 }); air(40, 1100, 900, 800, .3, { via: 2900, q: 5, rise: .08, echo: .7 }); strike(0, WOOD, 120, 200, .4, .4); },
  snuff() { air(0, 1300, 180, 520, .3, { rise: .03, echo: .5 }); thud(60, 60, 30, 1400, .6, .6); },
  peal() { [0, 90, 900, 990].forEach((t, i) => strike(t, BELL, i % 2 ? 262 : 196, 2600, .3, .6, .15)); },
  golem(i) { thud(0, 84 - (i % 2) * 8, 40, 330, .6, .25); strike(20, WOOD, 88, 160, .22, .2, .3); air(60, 420, 180, 200, .12); },
  paws() { thud(0, 130, 60, 80, .32); thud(70, 120, 55, 80, .28); },
  roar() { air(0, 120, 90, 900, .7, { via: 340, q: 2.5, rise: .08, echo: .5 }); thud(0, 88, 40, 800, .5, .4); creak(60, 520, .35); },
  turn() { strike(0, WOOD, 150, 170, .3, .4, .4); strike(130, WOOD, 118, 200, .24, .4, .3); },
  note(i) { strike(0, BELL, [294, 349, 440, 392, 349, 330, 392, 349, 294, 220][i % 10], 1100, .22, .5, .12); },
  won() { [196, 247, 294, 392].forEach((f, i) => strike(i * 340, BELL, f, 2600, .2, .6, .1)); air(0, 220, 1100, 2200, .14, { echo: .6 }); },
  lost() { [131, 124, 98].forEach((f, i) => strike(i * 700, BELL, f, 3000, .32, .6, .2)); thud(1400, 60, 28, 1600, .5, .5); },
};
let rest;      // the sound system sleeps when nothing has played for a while, or it keeps the phone warm
function play(name, i = 0) { if (!api.on || !SOUNDS[name]) return; try { if (!ac) { ac = new (root.AudioContext || root.webkitAudioContext)(); build(ac); } if (ac.state === 'suspended') ac.resume(); SOUNDS[name](i); clearTimeout(rest); rest = setTimeout(() => { if (ac.state === 'running') ac.suspend().catch(() => {}); }, 7000); } catch (e) { console.warn(e); } }
// for tests: the sound as numbers
async function render(name, secs = 3) { const keep = [ac, dry, wet]; ac = new OfflineAudioContext(1, 44100 * secs, 44100); build(ac); SOUNDS[name](0); const c = ac;[ac, dry, wet] = keep; return (await c.startRendering()).getChannelData(0); }
const api = { on: true, play, render, names: Object.keys(SOUNDS) }; root.Sound = api;
})(window);
