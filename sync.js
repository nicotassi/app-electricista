'use strict';
/* Guardado en el celular (IndexedDB) + sincronización con Supabase cuando hay señal. */
const SB_URL = 'https://qsijvmbhblestmrjhznw.supabase.co';
const SB_KEY = 'sb_publishable_3Iyro2OVmwFbLeYkqvlnNA_6a5-v4Po';
let meta = { key: '', seq: 0, shadow: {}, pending: {}, last: 0 };
let syncState = 'off'; // off | ok | sync | err
const SYNC_ON = false; // la sincronización está apagada mientras seguimos mejorando la app

/* ---------- IndexedDB ---------- */
const idb = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('brian', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  return {
    get: k => open().then(d => new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); })),
    set: (k, v) => open().then(d => new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }))
  };
})();
let persistT = null;
function persist() {
  clearTimeout(persistT);
  persistT = setTimeout(flush, 150);
}
function flush() {
  clearTimeout(persistT);
  return Promise.all([idb.set('db', db), idb.set('meta', meta)]).catch(() => toast('⚠️ No se pudo guardar en el celular. Hacé un backup.'));
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else schedSync(300); });
addEventListener('pagehide', flush);

/* ---------- detectar cambios (por registro) ---------- */
function collect() {
  const now = Date.now(), seen = new Set();
  const consider = (kind, id, rec) => {
    const k = kind + ':' + id; seen.add(k);
    const s = JSON.stringify(rec), sh = meta.shadow[k];
    if (!sh || sh.h !== s) { meta.pending[k] = { kind, id, data: rec, u: now, deleted: false }; meta.shadow[k] = { h: s, u: now }; }
  };
  KINDS.forEach(kd => db[kd].forEach(r => consider(kd, r.id, r)));
  consider('config', 'main', db.config);
  Object.keys(meta.shadow).forEach(k => {
    if (seen.has(k) || meta.shadow[k].del) return;
    const i = k.indexOf(':');
    meta.pending[k] = { kind: k.slice(0, i), id: k.slice(i + 1), data: null, u: now, deleted: true };
    meta.shadow[k] = { h: '', u: now, del: true };
  });
}
function applyRemote(recs) {
  let changed = false;
  recs.forEach(r => {
    const k = r.kind + ':' + r.id, sh = meta.shadow[k], pend = meta.pending[k];
    if (pend && pend.u >= r.u) return;
    if (sh && sh.u >= r.u) return;
    changed = true;
    if (r.kind === 'config') {
      if (!r.deleted && r.data) db.config = { ...DEF.config, ...r.data };
    } else if (KINDS.includes(r.kind)) {
      const arr = db[r.kind], i = arr.findIndex(x => x.id === r.id);
      if (r.deleted) { if (i >= 0) arr.splice(i, 1); }
      else if (i >= 0) arr[i] = r.data; else arr.push(r.data);
    } else return;
    meta.shadow[k] = { h: r.deleted ? '' : JSON.stringify(r.kind === 'config' ? db.config : r.data), u: r.u, del: !!r.deleted };
    delete meta.pending[k];
  });
  return changed;
}

/* ---------- sincronizar ---------- */
let syncing = false, syncT = null;
function schedSync(ms = 1500) { if (!SYNC_ON) return; clearTimeout(syncT); syncT = setTimeout(sync, ms); }
async function rpc(changes) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/brian_sync', {
    method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: meta.key, p_changes: changes, p_since: meta.seq })
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function sync(manual) {
  if (!SYNC_ON) return;
  if (!meta.key) { syncState = 'off'; return; }
  if (syncing) return;
  if (!navigator.onLine) { syncState = 'err'; if (manual) toast('Sin señal: se sincroniza solo cuando vuelva'); updateBadge(); return; }
  syncing = true; syncState = 'sync'; updateBadge();
  let changed = false;
  try {
    collect();
    do {
      const batch = []; let size = 0;
      for (const k of Object.keys(meta.pending)) {
        const p = meta.pending[k], n = JSON.stringify(p).length;
        if (batch.length && size + n > 900000) break;
        batch.push(p); size += n;
      }
      const r = await rpc(batch);
      batch.forEach(p => { const k = p.kind + ':' + p.id; if (meta.pending[k] && meta.pending[k].u === p.u) delete meta.pending[k]; });
      if (applyRemote(r.records || [])) changed = true;
      meta.seq = r.seq || meta.seq;
    } while (Object.keys(meta.pending).length && syncState === 'sync');
    meta.last = Date.now(); syncState = 'ok';
    if (manual) toast('Sincronizado ✔');
  } catch (e) {
    syncState = 'err'; if (manual) toast('No se pudo sincronizar. Reintento solo.');
  } finally { syncing = false; }
  flush();
  if (changed && !document.querySelector('.modal') && !['editor'].includes(view)) render(); else updateBadge();
}
function pendingCount() { return Object.keys(meta.pending).length; }
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
}
function badgeHtml() {
  if (!meta.key) return '☁️ Sin sincronizar (activala en Más → Ajustes)';
  const n = pendingCount();
  if (syncState === 'sync') return '🔄 Sincronizando…';
  if (syncState === 'err' || !navigator.onLine) return `📴 Sin conexión · ${n} cambio${n === 1 ? '' : 's'} por subir`;
  return n ? `⏳ ${n} cambio${n === 1 ? '' : 's'} por subir` : `✅ Sincronizado ${meta.last ? ago(meta.last) : ''}`;
}
function syncBadge() { return SYNC_ON ? `<div class="sub syncb" id="syncb" data-a="syncAhora">${badgeHtml()}</div>` : ''; }
function updateBadge() { const el = document.getElementById('syncb'); if (el) el.innerHTML = badgeHtml(); }
function syncCard() {
  if (!SYNC_ON) return `<div class="card"><b>Sincronización: próximamente</b><p class="sub">Por ahora tus datos se guardan en este celular y funciona sin señal. Hacé un backup seguido.</p></div>`;
  if (!meta.key) return `<div class="card"><p class="sub">Con la sincronización tus datos quedan guardados en la nube y podés usar la app en otro celular. Sin señal sigue funcionando y sube todo cuando vuelve.</p>
    <div class="row"><button class="btn" data-a="syncActivar">☁️ Activar sincronización</button><button class="btn ghost" data-a="syncClave">Ya tengo una clave</button></div></div>`;
  return `<div class="card"><p>${badgeHtml()}</p>
    <div class="row"><button class="btn" data-a="syncAhora">Sincronizar ahora</button><button class="btn ghost" data-a="syncVer">Ver mi clave</button></div>
    <div class="row"><button class="btn bad sm" data-a="syncOff">Desactivar en este celu</button></div></div>`;
}
function genKey() {
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  return Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
}

/* ---------- inicio ---------- */
async function boot() {
  try {
    let d = await idb.get('db');
    if (!d) { try { d = JSON.parse(localStorage.getItem(KEY)); } catch (_) { d = null; } }
    db = normalize(d);
    const m = await idb.get('meta');
    if (m) meta = { key: '', seq: 0, shadow: {}, pending: {}, last: 0, ...m };
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch (e) {
    db = normalize(null); toast('No pude abrir los datos guardados');
  }
  collect(); flush();
  render();
  if (typeof handleHash === 'function') { handleHash(); addEventListener('hashchange', handleHash); }
  if (SYNC_ON && meta.key) schedSync(500);
  if (SYNC_ON) {
    setInterval(() => { if (meta.key) sync(); else updateBadge(); }, 60000);
    addEventListener('online', () => schedSync(500));
    addEventListener('offline', updateBadge);
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
