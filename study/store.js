// Data access. Uses the private backend when configured, otherwise this browser.
(function () {
  const cfg = window.STUDY_CONFIG || {};
  const live = !!(cfg.backendUrl && cfg.publicKey);
  const mem = {};
  const box = (kind) => ({
    get(k) { try { return window[kind].getItem('study.' + k); } catch { return mem[kind + k] ?? null; } },
    set(k, v) { try { window[kind].setItem('study.' + k, v); } catch { mem[kind + k] = v; } },
    del(k) { try { window[kind].removeItem('study.' + k); } catch { delete mem[kind + k]; } },
  });
  const disk = box('localStorage');
  const tab = box('sessionStorage');
  const readJson = (k, d) => { try { return JSON.parse(disk.get(k)) ?? d; } catch { return d; } };
  const samples = window.SAMPLE_TESTS || [];
  const summary = (t) => ({
    id: t.id, exam: t.exam, kind: t.kind, title: t.title, note: t.note,
    ...(t.modules ? { modules: Object.keys(t.modules) } : { items: t.sections.reduce((s, x) => s + x.items.length, 0) }),
  });

  class StoreError extends Error {
    constructor(code, extra) { super(code); this.code = code; Object.assign(this, extra); }
  }

  // Recordings wait in this browser until the backend has them.
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('study', 1); r.onupgradeneeded = () => r.result.createObjectStore('rec'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const recMem = new Map();
  const onDb = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('rec', mode), q = f(t.objectStore('rec')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  const rec = {
    async put(k, blob) { recMem.set(k, blob); try { await onDb('readwrite', (s) => s.put(blob, k)); } catch { /* memory only */ } },
    async get(k) { if (recMem.has(k)) return recMem.get(k); try { return (await onDb('readonly', (s) => s.get(k))) || null; } catch { return null; } },
    async del(k) { recMem.delete(k); try { await onDb('readwrite', (s) => s.delete(k)); } catch { /* memory only */ } },
    async keys() { try { return [...new Set([...recMem.keys(), ...(await onDb('readonly', (s) => s.getAllKeys()))])]; } catch { return [...recMem.keys()]; } },
  };
  const toText = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  const toBlob = (text, type) => new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))], { type });

  async function rpc(name, args) {
    let res;
    try {
      res = await fetch(`${cfg.backendUrl.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: cfg.publicKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {}),
      });
    } catch { throw new StoreError('offline'); }
    if (!res.ok) throw new StoreError('server');
    const out = await res.json();
    if (out && out.ok === false) throw new StoreError(out.error, { wait: out.wait, left: out.left });
    return out;
  }
  const token = () => tab.get('token') || '';
  const authed = (name, args) => rpc(name, Object.assign({ p_token: token() }, args));

  const remote = {
    async status() { return (await rpc('portal_status')).ready; },
    async setup(pin, name, key) {
      const r = await rpc('portal_setup', { p_key: key, p_pin: pin, p_name: name });
      disk.set('device', r.device); tab.set('token', r.token); return r;
    },
    async login(pin) {
      const r = await rpc('portal_login', { p_pin: pin, p_device: disk.get('device') || '' });
      disk.set('device', r.device); tab.set('token', r.token); return r;
    },
    async resume() { return token() ? authed('portal_whoami') : null; },
    async logout() { try { await authed('portal_logout'); } finally { tab.del('token'); } },
    async changePin(oldPin, pin) { return authed('portal_change_pin', { p_old: oldPin, p_new: pin }); },
    async tests() { return (await authed('portal_tests')).tests; },
    async test(id) { return (await authed('portal_test', { p_id: id })).test; },
    async importTest(t) { return authed('portal_import_test', { p_test: t, p_summary: summary(t) }); },
    async attempts() { return (await authed('portal_attempts')).attempts; },
    async attempt(id) { return (await authed('portal_attempt', { p_id: id })).attempt; },
    async saveAttempt(a) { return authed('portal_save_attempt', { p_attempt: a }); },
  };

  const local = {
    async status() { return !!disk.get('pin'); },
    async setup(pin, name) { disk.set('pin', pin); disk.set('name', name); tab.set('token', 'local'); return { name }; },
    async login(pin) {
      if (pin !== disk.get('pin')) throw new StoreError('wrong_pin');
      tab.set('token', 'local'); return { name: disk.get('name') };
    },
    async resume() { return token() && disk.get('pin') ? { name: disk.get('name') } : null; },
    async logout() { tab.del('token'); },
    async changePin(oldPin, pin) {
      if (oldPin !== disk.get('pin')) throw new StoreError('wrong_pin');
      disk.set('pin', pin);
    },
    async tests() { return []; },
    async test() { throw new StoreError('not_found'); },
    async importTest() { throw new StoreError('needs_backend'); },
    async attempts() { return Object.values(readJson('attempts', {})); },
    async attempt(id) { return readJson('attempts', {})[id]; },
    async saveAttempt(a) { const all = readJson('attempts', {}); all[a.id] = a; disk.set('attempts', JSON.stringify(all)); },
  };

  const base = live ? remote : local;
  const unsavedIds = () => readJson('unsavedIds', []);
  const keep = (a, text) => {
    disk.set('unsaved.' + a.id, text);
    if (!unsavedIds().includes(a.id)) disk.set('unsavedIds', JSON.stringify([...unsavedIds(), a.id]));
  };
  const forget = (id) => {
    disk.del('unsaved.' + id);
    disk.set('unsavedIds', JSON.stringify(unsavedIds().filter((x) => x !== id)));
  };
  window.Store = Object.assign({}, base, {
    live,
    async tests() { return (await base.tests()).concat(samples.map(summary)); },
    async test(id) { return samples.find((t) => t.id === id) || base.test(id); },
    // A copy stays in this browser until the backend confirms the save.
    async saveAttempt(a) {
      const text = JSON.stringify(a);
      if (live) keep(a, text);
      await base.saveAttempt(a);
      if (live && disk.get('unsaved.' + a.id) === text) forget(a.id); // a newer copy may be waiting
    },
    async saveRecording(attempt, key, blob) {
      const k = `${attempt}/${key}`;
      await rec.put(k, blob);
      if (!live) return;
      await authed('portal_save_recording', { p_attempt: attempt, p_key: key, p_type: blob.type, p_data: await toText(blob) });
      await rec.del(k);
    },
    async recording(attempt, key) {
      const kept = await rec.get(`${attempt}/${key}`);
      if (kept || !live) return kept;
      const r = await authed('portal_recording', { p_attempt: attempt, p_key: key });
      return r.data ? toBlob(r.data, r.type) : null;
    },
    // Attempts the backend never received are listed too, and sent again.
    async attempts() {
      const list = await base.attempts();
      if (!live) return list;
      for (const id of unsavedIds()) {
        const kept = readJson('unsaved.' + id, null), i = list.findIndex((a) => a.id === id);
        if (!kept || (i >= 0 && list[i].updatedAt >= kept.updatedAt)) { forget(id); continue; }
        if (i >= 0) list[i] = kept; else list.push(kept);
        try { await this.saveAttempt(kept); } catch { /* still kept here for next time */ }
      }
      for (const k of await rec.keys()) {
        const [id, key] = k.split('/');
        try { await this.saveRecording(id, key, await rec.get(k)); } catch { /* still kept here for next time */ }
      }
      return list;
    },
    async attempt(id) {
      const kept = live ? readJson('unsaved.' + id, null) : null;
      const saved = await base.attempt(id);
      return kept && (!saved || kept.updatedAt > saved.updatedAt) ? kept : saved;
    },
  });
})();
