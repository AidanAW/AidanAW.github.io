// A stand-in for the Firebase compat SDK, for tests. Pages in one browser share the database through localStorage.
// Each saved path has its own key, so two pages saving different things at once can't overwrite each other.
(function () {
  const PRE = 'fakedb:', parts = p => String(p).split('/').filter(Boolean), clean = p => parts(p).join('/');
  const get0 = Storage.prototype.getItem;
  function readAt(path) {
    const at = clean(path); let out;
    const keys = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PRE)) keys.push(k.slice(PRE.length)); }
    const put = (o, ks, v) => { if (!ks.length) return v; if (typeof o !== 'object' || o == null) o = {}; o[ks[0]] = put(o[ks[0]], ks.slice(1), v); if (o[ks[0]] === undefined) delete o[ks[0]]; return o; };
    for (const k of keys.sort((a, b) => a.length - b.length)) {
      const raw = get0.call(localStorage, PRE + k); if (raw == null) continue; const v = JSON.parse(raw);
      if (at === k || at.startsWith(k + '/')) { let x = v; for (const q of parts(at.slice(k.length))) x = x == null ? undefined : x[q]; if (x != null) out = x; }
      else if (!at || k.startsWith(at + '/')) out = put(out, parts(k.slice(at.length)), v);
    }
    return out;
  }
  const strip = v => { if (v && typeof v === 'object') { for (const k in v) if (strip(v[k]) == null) delete v[k]; return v; } return v; };
  function save(path, v) {
    const at = clean(path), gone = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PRE + at + '/')) gone.push(k); }
    // objects are split into one key per leaf, so a later save to a child is never hidden by its parent
    const leaves = {}; (function walk(p, x) { if (x == null) return; if (typeof x === 'object') for (const k in x) walk(p + '/' + k, x[k]); else leaves[PRE + p] = JSON.stringify(x); })(at, strip(JSON.parse(JSON.stringify(v ?? null))));
    gone.concat(PRE + at).forEach(k => { if (!(k in leaves)) localStorage.removeItem(k); });
    for (const k in leaves) localStorage.setItem(k, leaves[k]);
  }
  const subs = [], snap = v => ({ val: () => (v === undefined ? null : JSON.parse(JSON.stringify(v))), exists: () => v !== undefined && v !== null });
  let queued = false;
  const notify = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; for (const s of subs.slice()) { const v = s.read(), j = JSON.stringify(v); if (j !== s.last) { s.last = j; s.cb(snap(v)); } } }, 4); };
  window.addEventListener('storage', e => { if (!e.key || e.key.startsWith(PRE)) notify(); });
  function ref(path) {
    return {
      on(ev, cb) { const read = path === '.info/connected' ? () => true : () => readAt(path), s = { cb, read, path, last: null }; s.last = JSON.stringify(read()); subs.push(s); setTimeout(() => cb(snap(read())), 5); return cb; },
      off(ev, cb) { for (let i = subs.length - 1; i >= 0; i--) if (subs[i].path === path && (!cb || subs[i].cb === cb)) subs.splice(i, 1); },
      set: v => { save(path, v); notify(); return Promise.resolve(); },
      update: o => { for (const k in o) save(path + '/' + k, o[k]); notify(); return Promise.resolve(); },
      get: () => Promise.resolve(snap(readAt(path))),
      onDisconnect: () => ({ set: () => Promise.resolve() }),
    };
  }
  window.__db = () => readAt('');
  window.firebase = {
    initializeApp() {},
    auth: () => ({ onAuthStateChanged(cb) { setTimeout(() => cb({ uid: window.__uid }), 10); }, signInAnonymously: () => Promise.resolve() }),
    database: () => ({ ref }),
  };
})();
