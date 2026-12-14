'use strict';
/* Guardado en el celular (IndexedDB) + sincronización con Supabase cuando hay señal. */
const SB_URL = 'https://qsijvmbhblestmrjhznw.supabase.co';
const SB_KEY = 'sb_publishable_3Iyro2OVmwFbLeYkqvlnNA_6a5-v4Po';
let meta = { token: '', email: '', seq: 0, shadow: {}, pending: {}, last: 0 };
let syncState = 'off'; // off | ok | sync | err
const SYNC_ON = true;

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
async function callRpc(fn, body) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  let j = null; try { j = await r.json(); } catch (_) { /* sin cuerpo */ }
  if (!r.ok) { const e = new Error((j && j.message) || 'HTTP ' + r.status); e.code = (j && j.message) || ''; throw e; }
  return j;
}
const rpc = changes => callRpc('brian_sync_u', { p_token: meta.token, p_changes: changes, p_since: meta.seq });
async function sync(manual) {
  if (!SYNC_ON) return;
  if (!meta.token) { syncState = 'off'; return; }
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
    if (e.code === 'sesion_invalida') { meta.token = ''; syncState = 'off'; flush(); setTimeout(() => go('auth'), 0); toast('Tu sesión venció. Ingresá de nuevo.'); }
    else { syncState = 'err'; if (manual) toast('No se pudo sincronizar. Reintento solo.'); }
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
  if (!meta.token) return '☁️ Sin cuenta';
  const n = pendingCount();
  if (syncState === 'sync') return '🔄 Sincronizando…';
  if (syncState === 'err' || !navigator.onLine) return `📴 Sin conexión · ${n} cambio${n === 1 ? '' : 's'} por subir`;
  return n ? `⏳ ${n} cambio${n === 1 ? '' : 's'} por subir` : `✅ Sincronizado ${meta.last ? ago(meta.last) : ''}`;
}
function syncBadge() { return SYNC_ON ? `<div class="sub syncb" id="syncb" data-a="syncAhora">${badgeHtml()}</div>` : ''; }
function updateBadge() { const el = document.getElementById('syncb'); if (el) el.innerHTML = badgeHtml(); }
function syncCard() {
  return `<div class="card"><div class="sub">Cuenta</div><b style="font-size:1.1rem;word-break:break-all">${esc(meta.email || '')}</b><p>${badgeHtml()}</p>
    <div class="row"><button class="btn" data-a="syncAhora">Sincronizar ahora</button><button class="btn ghost" data-a="salir">Cerrar sesión</button></div>
    <div class="row"><button class="btn ghost sm" data-a="cambiarClave">Cambiar contraseña</button></div>
    <p class="sub">Tus datos se guardan primero en este celular y se suben solos cuando hay internet.</p></div>`;
}

/* ---------- ingreso / cuenta ---------- */
let authMode = 'login', authErr = '', authBusy = false, authEmail = '';
const AUTH_MSG = {
  email_invalido: 'Ese email no parece válido.', clave_corta: 'La contraseña debe tener al menos 8 caracteres.',
  email_en_uso: 'Ya existe una cuenta con ese email. Probá ingresar.', credenciales: 'Email o contraseña incorrectos.',
  demasiados_intentos: 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.'
};
EXTRA.auth = function vAuth() {
  const reg = authMode === 'registro';
  return `<div class="auth-wrap">
    <img class="auth-logo" src="logo.png" alt="">
    ${installCard(true)}
    <h1>${esc(db.config.negocio)}</h1><div class="sub">${esc(db.config.sub)}</div>
    <div class="seg"><button data-a="authModo" data-id="login" class="${!reg ? 'on' : ''}">Ingresar</button><button data-a="authModo" data-id="registro" class="${reg ? 'on' : ''}">Crear cuenta</button></div>
    <form id="authf" autocomplete="on">
      ${authErr ? `<div class="err">${esc(authErr)}</div>` : ''}
      <label>Email</label><input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" required value="${esc(authEmail)}">
      <label>${reg ? 'Elegí una contraseña (mínimo 8 caracteres)' : 'Contraseña'}</label><input name="password" id="pw" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" minlength="${reg ? 8 : 1}" required>
      ${reg ? `<label>Repetí la contraseña</label><input name="password2" id="pw2" type="password" autocomplete="new-password" required>` : ''}
      <label class="showpw"><input type="checkbox" id="showpw"> Mostrar contraseña</label>
      <div class="row"><button class="btn" ${authBusy ? 'disabled' : ''}>${authBusy ? 'Un momento…' : reg ? 'Crear cuenta' : 'Ingresar'}</button></div>
    </form>
    <p class="sub">Necesitás internet solo para crear la cuenta o ingresar. Después la app funciona sin señal y sincroniza sola.</p>
    ${fsCard()}
  </div>`;
};
async function authSubmit(form) {
  const f = formObj(form), reg = authMode === 'registro';
  authEmail = (f.email || '').trim(); authErr = '';
  if (reg && f.password !== f.password2) { authErr = 'Las contraseñas no coinciden.'; return render(); }
  if (!navigator.onLine) { authErr = 'Sin internet. Conectate para crear la cuenta o ingresar.'; return render(); }
  authBusy = true; render();
  try {
    const r = await callRpc(reg ? 'brian_register' : 'brian_login', { p_email: authEmail, p_password: f.password });
    if (r.error) throw Object.assign(new Error(r.error), { code: r.error });
    const email = r.email;
    if (meta.email && meta.email !== email) { // otra cuenta: no mezclar datos
      db = normalize(null); meta.shadow = {}; meta.pending = {}; meta.seq = 0; meta.last = 0;
    } else if (meta.email !== email) { meta.seq = 0; } // datos locales previos a las cuentas: se suman a esta cuenta
    meta.token = r.token; meta.email = email; authBusy = false; authErr = '';
    collect(); await flush(); go('inicio'); toast(reg ? 'Cuenta creada ✔' : 'Bienvenido ✔'); sync(true);
  } catch (e) {
    authBusy = false;
    authErr = AUTH_MSG[e.code] || (e instanceof TypeError ? 'No pude conectar. Revisá tu internet.' : 'No se pudo completar. Probá de nuevo.');
    render();
  }
}
document.addEventListener('submit', e => { if (e.target.id === 'authf') { e.preventDefault(); authSubmit(e.target); } });
document.addEventListener('change', e => {
  if (e.target.id === 'showpw') ['pw', 'pw2'].forEach(i => { const el = document.getElementById(i); if (el) el.type = e.target.checked ? 'text' : 'password'; });
});
async function salir() {
  if (pendingCount() && navigator.onLine) await sync();
  if (pendingCount() && !confirm(`Hay ${pendingCount()} cambios que todavía no se subieron y se perderían. ¿Cerrar sesión igual?`)) return;
  if (!confirm('¿Cerrar sesión? Los datos de este celular se borran (quedan guardados en tu cuenta).')) return;
  try { if (meta.token) await callRpc('brian_logout', { p_token: meta.token }); } catch (_) { /* sin conexión: la sesión vence sola */ }
  db = normalize(null); meta = { token: '', email: '', seq: 0, shadow: {}, pending: {}, last: 0 };
  try { localStorage.removeItem(KEY); } catch (_) { /* nada */ }
  await flush(); authMode = 'login'; authErr = ''; go('auth');
}
Object.assign(B, {
  actualizar: () => {
    toast('Actualizando…');
    const fin = () => location.reload();
    const tareas = [];
    if (window.caches) tareas.push(caches.keys().then(k => Promise.all(k.map(x => caches.delete(x)))));
    if (navigator.serviceWorker) tareas.push(navigator.serviceWorker.getRegistrations().then(r => Promise.all(r.map(x => x.unregister()))));
    Promise.all(tareas).then(fin, fin);
  },
  instOcultar: () => { try { localStorage.setItem('brian_inst_off', '1'); } catch (_) { /* nada */ } render(); },
  copiarLink: () => { const u = location.href.split('#')[0]; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Link copiado ✔'), () => toast(u)); },
  instAndroid: async () => { if (!promptAndroid) return; promptAndroid.prompt(); try { await promptAndroid.userChoice; } catch (_) { /* nada */ } promptAndroid = null; render(); },
  cambiarClave: () => modal('Cambiar contraseña',
    fld('Contraseña actual', 'old', '', 'password', 'required autocomplete="current-password"') +
    fld('Contraseña nueva (mínimo 8 caracteres)', 'nueva', '', 'password', 'required minlength="8" autocomplete="new-password"') +
    fld('Repetí la contraseña nueva', 'nueva2', '', 'password', 'required autocomplete="new-password"'), f => {
      if (f.nueva !== f.nueva2) { toast('Las contraseñas nuevas no coinciden'); return false; }
      if (!navigator.onLine) { toast('Necesitás internet para cambiarla'); return false; }
      callRpc('brian_change_password', { p_token: meta.token, p_old: f.old, p_new: f.nueva }).then(r => {
        if (r.error) toast(r.error === 'credenciales' ? 'La contraseña actual no es correcta' : AUTH_MSG[r.error] || 'No se pudo cambiar');
        else { closeModals(); toast('Contraseña cambiada ✔'); }
      }).catch(() => toast('No se pudo cambiar. Probá de nuevo.'));
      return false;
    }, 'Cambiar'),
  authModo: (el, id) => { authMode = id; authErr = ''; render(); },
  syncAhora: () => sync(true),
  salir
});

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
  if (!meta.token) { view = 'auth'; }
  render();
  window.__brianOk = true;
  if (typeof handleHash === 'function') { if (meta.token) handleHash(); addEventListener('hashchange', () => { if (meta.token) handleHash(); }); }
  if (meta.token) schedSync(500);
  if (SYNC_ON) {
    setInterval(() => { if (meta.token) sync(); else updateBadge(); }, 60000);
    addEventListener('online', () => schedSync(500));
    addEventListener('offline', updateBadge);
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const had = !!navigator.serviceWorker.controller; let rl = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !rl) { rl = true; if (!document.querySelector('.sheet,.modal')) location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(r => { try { r.update(); } catch (_) { /* nada */ } }).catch(() => {});
  }
}
boot();
