// A stand-in for the Firebase compat SDK, for tests. Pages in one browser share the database through localStorage.
(function () {
  const KEY = 'fakedb', load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, parts = p => String(p).split('/').filter(Boolean), subs = [];
  const getAt = p => parts(p).reduce((a, k) => (a == null ? undefined : a[k]), load());
  const snap = v => ({ val: () => (v === undefined ? null : JSON.parse(JSON.stringify(v))), exists: () => v != null });
  function notify() { for (const s of subs.slice()) { const j = JSON.stringify(s.read()); if (j !== s.last) { s.last = j; s.cb(snap(s.read())); } } }
  function write(p, v) { const o = load(), ks = parts(p); let a = o; for (const k of ks.slice(0, -1)) a = a[k] = typeof a[k] === 'object' && a[k] ? a[k] : {}; if (v == null) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = v; localStorage.setItem(KEY, JSON.stringify(o)); setTimeout(notify, 5); return Promise.resolve(); }
  window.addEventListener('storage', e => { if (e.key === KEY) notify(); });
  const ref = path => ({
    on(ev, cb) { const read = () => (path === '.info/connected' ? true : path.startsWith('.info') ? 0 : getAt(path)), s = { cb, read, last: JSON.stringify(read()), path }; subs.push(s); setTimeout(() => cb(snap(read())), 5); return cb; },
    off(ev, cb) { for (let i = subs.length - 1; i >= 0; i--) if (subs[i].path === path && subs[i].cb === cb) subs.splice(i, 1); },
    set: v => write(path, v), get: () => Promise.resolve(snap(getAt(path))),
    transaction(fn) { let r = fn(null); r = fn(snap(getAt(path)).val()); return r === undefined ? Promise.resolve({ committed: false }) : write(path, r).then(() => ({ committed: true })); },
    onDisconnect: () => ({ set: () => Promise.resolve(), cancel: () => Promise.resolve() }),
  });
  window.firebase = { initializeApp() {}, auth: () => ({ onAuthStateChanged(cb) { setTimeout(() => cb({ uid: window.__uid }), 10); }, signInAnonymously: () => Promise.resolve() }), database: () => ({ ref }) };
})();
