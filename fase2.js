'use strict';
/* Fase 2: agenda, trabajos en obra, cobros y caja, sincronización (acciones). */
const TIPOS_T = ['Instalación', 'Visita técnica', 'Reparación', 'Mantenimiento'];
const CHK_HERR = ['Taladro percutor y mechas', 'Amoladora', 'Abocardador y dobladora de caño', 'Bomba de vacío', 'Manómetros / manifold', 'Balanza de gas', 'Nivel y metro', 'Pinza amperométrica / tester', 'Escalera', 'Soportes, tacos y tornillos', 'Caño de cobre, aislación y cinta', 'Cable, térmica y accesorios', 'Desagüe y canaleta'];
const CHK_INST = ['Ubicación de unidades definida con el cliente', 'Perforación y paso de cañerías', 'Soportes firmes y nivelados', 'Abocardado y ajuste de uniones', 'Prueba de hermeticidad', 'Vacío realizado', 'Gas liberado', 'Conexión eléctrica y protección', 'Desagüe con pendiente probado', 'Prueba de funcionamiento (frío/calor, ruidos, corriente)', 'Explicación de uso al cliente', 'Zona limpia'];
const CHK_OTRO = ['Diagnóstico realizado', 'Trabajo realizado', 'Prueba de funcionamiento', 'Zona limpia y cliente informado'];
const mkChk = a => a.map(t => ({ t, ok: false }));
const MET = ['Efectivo', 'Transferencia', 'Mercado Pago', 'Otro'];
const CONC = ['Seña', 'Saldo', 'Cuota', 'Pago'];
const GCAT = ['Combustible', 'Materiales', 'Ayudante', 'Herramientas', 'Otros'];
const first = c => (c ? c.nombre.split(' ')[0] : '');
const tcls = e => ({ pendiente: 'enviado', 'en curso': 'vencido', terminado: 'aceptado', cancelado: 'rechazado' }[e] || '');
const fLarga = f => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const sumM = l => l.reduce((a, x) => a + num(x.monto), 0);
const opt = (arr, sel) => arr.map(o => `<option ${o === sel ? 'selected' : ''}>${o}</option>`).join('');
const closeModals = () => document.querySelectorAll('.modal').forEach(m => m.remove());
function sheet(html) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet">${html}<div class="row"><button class="btn ghost" data-close>Cerrar</button></div></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-close]').onclick = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  return m;
}
const selCliente = (sel, name = 'clienteId', req = true) => `<label>Cliente</label><select name="${name}" ${req ? 'required' : ''}><option value="">— elegir —</option>${db.clientes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>`;
const wa = (c, t) => waLink(c && c.tel, t);

/* ---------- AGENDA ---------- */
let verHechos = false;
function filaTrabajo(t) {
  const c = cliente(t.clienteId);
  return `<div class="card item" data-a="abrirTrabajo" data-id="${t.id}"><div><b>${t.hora ? esc(t.hora) + ' · ' : ''}${esc(c ? c.nombre : 'Sin cliente')}</b><span class="sub">${esc(t.tipo)}${t.titulo ? ' · ' + esc(t.titulo) : ''}${t.fecha !== today() ? ' · ' + fdate(t.fecha) : ''}</span></div><span class="badge ${tcls(t.estado)}">${esc(t.estado)}</span></div>`;
}
function vAgenda() {
  const hoy = today();
  let l = db.trabajos.filter(t => verHechos ? ['terminado', 'cancelado'].includes(t.estado) : ['pendiente', 'en curso'].includes(t.estado));
  l.sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')) * (verHechos ? -1 : 1));
  let html = '', last = '';
  l.forEach(t => {
    const g = verHechos ? t.fecha : (t.fecha < hoy ? 'atrasados' : t.fecha);
    if (g !== last) {
      last = g;
      html += `<h2>${g === 'atrasados' ? '⚠️ Atrasados' : g === hoy ? 'Hoy' : g === addDays(hoy, 1) ? 'Mañana' : esc(fLarga(g))}</h2>`;
    }
    html += filaTrabajo(t);
  });
  return `<h1>Agenda</h1>
  <div class="row"><button class="btn" data-a="nuevoTrabajo">+ Nuevo trabajo</button><button class="btn ghost" data-a="recorrido">🗺️ Recorrido de hoy</button></div>
  <div class="row"><button class="btn ghost sm" data-a="lluvia">☔ Reprogramar por lluvia</button></div>
  <div class="chips"><button class="chip ${!verHechos ? 'on' : ''}" data-a="verHechos" data-id="0">Próximos</button><button class="chip ${verHechos ? 'on' : ''}" data-a="verHechos" data-id="1">Terminados / cancelados</button></div>
  ${html || '<div class="empty">No hay trabajos acá.</div>'}`;
}
function formTrabajo(t = {}) {
  const c = cliente(t.clienteId);
  return selCliente(t.clienteId) + `<label>Tipo</label><select name="tipo">${opt(TIPOS_T, t.tipo)}</select>` +
    fld('Qué hay que hacer', 'titulo', t.titulo) + `<div class="grid"><div>${fld('Fecha', 'fecha', t.fecha || today(), 'date', 'required')}</div><div>${fld('Hora', 'hora', t.hora || '', 'time')}</div></div>` +
    fld('Dirección (si es distinta a la del cliente)', 'dir', t.dir || (c && c.dir) || '') + fld('Notas', 'notas', t.notas, 'textarea');
}
function openTrabajo(pref = {}) {
  if (!db.clientes.length) return toast('Primero cargá un cliente');
  modal('Nuevo trabajo', formTrabajo(pref), f => {
    const t = {
      id: uid(), presId: pref.presId || '', ...f, estado: 'pendiente',
      checkHerr: mkChk(CHK_HERR), checkInst: mkChk(f.tipo === 'Instalación' ? CHK_INST : CHK_OTRO), firma: ''
    };
    db.trabajos.push(t); save(); go('trabajo', t.id);
  });
}
function vTrabajo() {
  const t = db.trabajos.find(x => x.id === param); if (!t) return vAgenda();
  const c = cliente(t.clienteId), id = t.id;
  const fotos = sec => db.fotos.filter(f => f.trabajoId === id && f.sec === sec);
  const dir = t.dir || (c && c.dir) || '';
  const hora = t.hora ? ` a las ${t.hora} hs` : '';
  const cobs = db.cobros.filter(x => x.trabajoId === id || (t.presId && x.presId === t.presId));
  const chk = (key, title) => `<h2>${title}</h2><div class="card">${t[key].map((x, i) => `<div class="chk"><label><input type="checkbox" data-a="chk" data-id="${id}" data-l="${key}" data-i="${i}" ${x.ok ? 'checked' : ''}>${esc(x.t)}</label><button data-a="chkDel" data-id="${id}" data-l="${key}" data-i="${i}" aria-label="Quitar">✕</button></div>`).join('')}
    <div class="row"><button class="btn ghost sm" data-a="chkAdd" data-id="${id}" data-l="${key}">+ Agregar ítem</button></div></div>`;
  const galeria = (sec, title) => `<h2>${title}</h2><div class="fotos">${fotos(sec).map(f => `<img src="${f.src}" alt="" data-a="verFoto" data-id="${f.id}">`).join('')}</div>
    <label class="btn ghost sm" style="display:inline-block;margin:0">📷 Agregar foto<input type="file" accept="image/*" multiple hidden data-foto="${sec}" data-t="${id}"></label>`;
  return `<button class="back" data-go="agenda">‹ Agenda</button>
  <h1>${esc(t.titulo || t.tipo)}</h1>
  <div class="card"><div class="item" style="cursor:default"><div><b>${esc(c ? c.nombre : 'Sin cliente')}</b><span class="sub">${esc(t.tipo)} · ${esc(fLarga(t.fecha))}${hora}</span></div><span class="badge ${tcls(t.estado)}">${esc(t.estado)}</span></div>
    ${dir ? `<div>📍 ${esc(dir)}</div>` : ''}${t.notas ? `<div class="sub" style="margin-top:6px">📝 ${esc(t.notas)}</div>` : ''}</div>
  <div class="row">
    <a class="btn ok sm" target="_blank" rel="noopener" href="${wa(c, `Hola ${first(c)}! Te confirmo ${t.tipo.toLowerCase()} para el ${fLarga(t.fecha)}${hora}${dir ? ' en ' + dir : ''}. Cualquier cambio avisame 🙂`)}">✅ Confirmar</a>
    <a class="btn ok sm" target="_blank" rel="noopener" href="${wa(c, `Hola ${first(c)}! Ya salí para tu domicilio, en unos minutos estoy llegando 🚐`)}">🚐 Estoy en camino</a>
    ${dir ? `<a class="btn sm ghost" target="_blank" rel="noopener" href="${mapLink(dir)}">Mapa</a>` : ''}${c && c.tel ? `<a class="btn sm ghost" href="tel:${esc(c.tel)}">Llamar</a>` : ''}
  </div>
  <div class="row">
    ${t.estado === 'pendiente' ? `<button class="btn" data-a="estadoT" data-id="${id}" data-e="en curso">▶ Empezar</button>` : ''}
    ${['pendiente', 'en curso'].includes(t.estado) ? `<button class="btn ok" data-a="estadoT" data-id="${id}" data-e="terminado">✔ Terminado</button>` : `<button class="btn ghost" data-a="estadoT" data-id="${id}" data-e="pendiente">Reabrir</button>`}
  </div>
  <div class="row"><button class="btn ghost sm" data-a="repro" data-id="${id}">🔁 Reprogramar</button><button class="btn ghost sm" data-a="editTrabajo" data-id="${id}">Editar</button>${['pendiente', 'en curso'].includes(t.estado) ? `<button class="btn ghost sm" data-a="estadoT" data-id="${id}" data-e="cancelado">Cancelar</button>` : ''}</div>
  ${chk('checkHerr', '🧰 Herramientas y materiales')}${chk('checkInst', t.tipo === 'Instalación' ? '✅ Instalación y prueba' : '✅ Checklist del trabajo')}
  ${galeria('antes', '📷 Fotos antes')}${galeria('despues', '📷 Fotos después')}
  <h2>✍️ Conformidad del cliente</h2>
  <div class="card">${t.firma ? `<img src="${t.firma}" alt="Firma" style="max-width:100%;background:#fff;border-radius:8px"><div class="sub">Firmado el ${fdate(t.firmaFecha)}</div><div class="row"><button class="btn ghost sm" data-a="borrarFirma" data-id="${id}">Borrar firma</button></div>` : `<div class="sub">Sin firma todavía.</div><div class="row"><button class="btn" data-a="firma" data-id="${id}">Pedir firma</button></div>`}</div>
  ${t.tipo === 'Instalación' ? `<div class="row"><button class="btn ghost" data-a="equipoInst" data-id="${id}">➕ Registrar equipo instalado en el cliente</button></div>` : ''}
  <h2>💵 Cobros</h2>
  ${cobs.map(x => `<div class="card item" data-a="abrirMov" data-k="c" data-id="${x.id}"><div><b>${esc(x.concepto)} · ${fdate(x.fecha)}</b><span class="sub">${esc(x.metodo)}</span></div><b class="pos">${money(x.monto)}</b></div>`).join('') || '<div class="sub">Sin cobros registrados.</div>'}
  <div class="row"><button class="btn ghost" data-a="cobroTrabajo" data-id="${id}">+ Registrar cobro</button></div>
  <div class="row"><button class="btn bad sm" data-a="delTrabajo" data-id="${id}">Eliminar trabajo</button></div>`;
}
function comprimir(file, max = 800, q = 0.6) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    img.src = url;
  });
}
function abrirFirma(t) {
  const m = sheet(`<h3>Firma de conformidad</h3><div class="sub" style="margin-bottom:8px">Pasale el celular al cliente: «Conforme con el trabajo realizado».</div><canvas class="firma" id="fc"></canvas><div class="row"><button class="btn ghost" id="fclr">Borrar</button><button class="btn ok" id="fok">Guardar firma</button></div>`);
  const cv = m.querySelector('#fc'), r = cv.getBoundingClientRect();
  cv.width = Math.round(r.width * 2); cv.height = 360;
  const g = cv.getContext('2d'); g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#000';
  let draw = false, dirty = false;
  const pos = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; };
  cv.addEventListener('pointerdown', e => { draw = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); g.lineTo(x + .1, y + .1); g.stroke(); dirty = true; });
  cv.addEventListener('pointermove', e => { if (!draw) return; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); });
  ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { draw = false; }));
  m.querySelector('#fclr').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); dirty = false; };
  m.querySelector('#fok').onclick = () => {
    if (!dirty) return toast('Falta la firma');
    t.firma = cv.toDataURL('image/png'); t.firmaFecha = today(); save(); m.remove(); render(); toast('Firma guardada ✔');
  };
}

/* ---------- CAJA ---------- */
let cajaMes = today().slice(0, 7);
function vCaja() {
  const cob = db.cobros.filter(c => c.fecha.slice(0, 7) === cajaMes), gas = db.gastos.filter(g => g.fecha.slice(0, 7) === cajaMes);
  const ing = sumM(cob), egr = sumM(gas), gan = ing - egr;
  const mov = [...cob.map(x => ({ ...x, k: 'c' })), ...gas.map(x => ({ ...x, k: 'g' }))].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const deudas = porCobrar().sort((a, b) => a.fecha.localeCompare(b.fecha));
  const porCat = GCAT.map(k => [k, sumM(gas.filter(g => g.categoria === k))]).filter(x => x[1] > 0);
  return `<h1>Cobros y caja</h1>
  <div class="row" style="align-items:center"><button class="btn ghost sm" data-a="mesAnt" style="flex:none">‹</button><b style="text-align:center;text-transform:capitalize">${esc(new Date(cajaMes + '-15T12:00:00').toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }))}</b><button class="btn ghost sm" data-a="mesSig" style="flex:none">›</button></div>
  <div class="grid">
    <div class="stat"><small>Cobrado</small><strong class="pos">${money(ing)}</strong></div>
    <div class="stat"><small>Gastos</small><strong class="neg">${money(egr)}</strong></div>
  </div>
  <div class="stat" style="margin-top:10px"><small>Ganancia real del mes</small><strong class="${gan >= 0 ? 'pos' : 'neg'}">${money(gan)}</strong>${porCat.length ? `<small>${porCat.map(x => x[0] + ' ' + money(x[1])).join(' · ')}</small>` : ''}</div>
  <div class="row"><button class="btn" data-a="nuevoCobro">+ Cobro</button><button class="btn ghost" data-a="nuevoGasto">+ Gasto</button></div>
  <h2>Por cobrar · ${money(deudas.reduce((a, p) => a + saldo(p), 0))}</h2>
  ${deudas.map(p => { const c = cliente(p.clienteId); return `<div class="card"><div class="item" style="cursor:default"><div><b>#${p.num} · ${esc(c ? c.nombre : '')}</b><span class="sub">Total ${money(total(p))} · pagado ${money(pagado(p))}</span></div><b class="neg">${money(saldo(p))}</b></div>
    <div class="row"><button class="btn sm" data-a="cobrarPres" data-id="${p.id}">Cobrar</button><button class="btn ghost sm" data-a="recordarDeuda" data-id="${p.id}">Recordar por WhatsApp</button></div></div>`; }).join('') || '<div class="empty">No hay deudas pendientes 🎉</div>'}
  <h2>Movimientos</h2>
  ${mov.map(x => x.k === 'c' ? `<div class="card item" data-a="abrirMov" data-k="c" data-id="${x.id}"><div><b>💵 ${esc((cliente(x.clienteId) || {}).nombre || '')}</b><span class="sub">${esc(x.concepto)} · ${esc(x.metodo)} · ${fdate(x.fecha)}</span></div><b class="pos">+${money(x.monto)}</b></div>`
    : `<div class="card item" data-a="abrirMov" data-k="g" data-id="${x.id}"><div><b>🧾 ${esc(x.categoria)}</b><span class="sub">${esc(x.nota || '')} ${fdate(x.fecha)}</span></div><b class="neg">−${money(x.monto)}</b></div>`).join('') || '<div class="empty">Sin movimientos este mes.</div>'}`;
}
function formCobro(x = {}) {
  const ps = porCobrar(); if (x.presId && !ps.find(p => p.id === x.presId)) { const p = db.presupuestos.find(y => y.id === x.presId); if (p) ps.push(p); }
  return `<label>Presupuesto aceptado (opcional)</label><select name="presId" id="cpres"><option value="">— ninguno —</option>${ps.map(p => `<option value="${p.id}" data-s="${saldo(p)}" data-c="${p.clienteId}" ${p.id === x.presId ? 'selected' : ''}>#${p.num} · ${esc((cliente(p.clienteId) || {}).nombre || '')} · saldo ${money(saldo(p))}</option>`).join('')}</select>` +
    selCliente(x.clienteId, 'clienteId', false) + `<label>Concepto</label><select name="concepto">${opt(CONC, x.concepto)}</select>` +
    fld('Monto', 'monto', x.monto ?? '', 'text', 'inputmode="decimal" required id="cmonto"') +
    `<label>Método</label><select name="metodo">${opt(MET, x.metodo)}</select>` + fld('Fecha', 'fecha', x.fecha || today(), 'date', 'required') + fld('Nota', 'nota', x.nota);
}
function openCobro(pref = {}, ex = null) {
  const x = ex || pref;
  modal(ex ? 'Editar cobro' : 'Registrar cobro', formCobro(x) + (ex ? `<label><input type="checkbox" name="borrar" style="width:auto"> Eliminar este cobro</label>` : ''), f => {
    if (f.borrar) { db.cobros = db.cobros.filter(c => c.id !== ex.id); save(); render(); return; }
    const p = f.presId ? db.presupuestos.find(y => y.id === f.presId) : null;
    const clienteId = p ? p.clienteId : f.clienteId;
    if (!clienteId) { toast('Elegí un cliente o un presupuesto'); return false; }
    if (num(f.monto) <= 0) { toast('Poné el monto'); return false; }
    const rec = { clienteId, presId: p ? p.id : '', trabajoId: (ex && ex.trabajoId) || pref.trabajoId || '', concepto: f.concepto, monto: num(f.monto), metodo: f.metodo, fecha: f.fecha, nota: f.nota };
    let c;
    if (ex) { Object.assign(ex, rec); c = ex; } else { c = { id: uid(), num: db.cobros.reduce((a, y) => Math.max(a, y.num || 0), 0) + 1, ...rec }; db.cobros.push(c); }
    save(); render(); setTimeout(() => showCobro(c.id), 50);
  });
  const sel = document.getElementById('cpres'), mo = document.getElementById('cmonto');
  if (sel) sel.onchange = () => { const o = sel.selectedOptions[0]; if (o && o.dataset.s) { mo.value = Math.round(o.dataset.s * 100) / 100; const cs = document.querySelector('.modal select[name=clienteId]'); if (cs) cs.value = o.dataset.c; } };
}
function textoRecibo(c) {
  const cl = cliente(c.clienteId), p = db.presupuestos.find(x => x.id === c.presId), k = db.config;
  return `*Recibo N° ${c.num || ''}* · ${k.negocio}\nFecha: ${fdate(c.fecha)}\nRecibí de ${cl ? cl.nombre : ''} la suma de *${money(c.monto)}* en concepto de ${c.concepto.toLowerCase()}${p ? ' (presupuesto N° ' + p.num + ')' : ''}.\nForma de pago: ${c.metodo}.` +
    (p ? `\n\nTotal del trabajo: ${money(total(p))}\nPagado hasta hoy: ${money(pagado(p))}\nSaldo: ${money(Math.max(0, saldo(p)))}` : '') + `\n\n¡Muchas gracias! 🙌`;
}
function showCobro(id) {
  const c = db.cobros.find(x => x.id === id); if (!c) return;
  const cl = cliente(c.clienteId);
  sheet(`<h3>Cobro registrado</h3><div class="card"><b>${money(c.monto)}</b> · ${esc(c.concepto)}<div class="sub">${esc(cl ? cl.nombre : '')} · ${esc(c.metodo)} · ${fdate(c.fecha)}</div></div>
    <div class="row"><a class="btn ok" target="_blank" rel="noopener" href="${wa(cl, textoRecibo(c))}">📲 Enviar recibo</a><button class="btn ghost" data-a="editCobro" data-id="${c.id}">Editar</button></div>`);
}
function formGasto(x = {}) {
  return fld('Fecha', 'fecha', x.fecha || today(), 'date', 'required') + `<label>Categoría</label><select name="categoria">${opt(GCAT, x.categoria)}</select>` +
    fld('Monto', 'monto', x.monto ?? '', 'text', 'inputmode="decimal" required') + fld('Nota (opcional)', 'nota', x.nota);
}
function openGasto(ex = null) {
  modal(ex ? 'Editar gasto' : 'Nuevo gasto', formGasto(ex || {}) + (ex ? `<label><input type="checkbox" name="borrar" style="width:auto"> Eliminar este gasto</label>` : ''), f => {
    if (f.borrar) { db.gastos = db.gastos.filter(g => g.id !== ex.id); save(); render(); return; }
    if (num(f.monto) <= 0) { toast('Poné el monto'); return false; }
    const rec = { fecha: f.fecha, categoria: f.categoria, monto: num(f.monto), nota: f.nota };
    if (ex) Object.assign(ex, rec); else db.gastos.push({ id: uid(), ...rec });
    save(); render();
  });
}

/* ---------- MÁS ---------- */
function vMas() {
  return `<h1>Más</h1>
  <div class="card item" data-go="precios"><div><b>💲 Precios y materiales</b><span class="sub">Lista de precios, costos y actualización por %</span></div><span>›</span></div>
  <div class="card item" data-go="ajustes"><div><b>⚙️ Ajustes</b><span class="sub">Datos del negocio, logo, sincronización y backup</span></div><span>›</span></div>
  ${syncBadge()}<p class="sub">Próximamente: garantías, avisos de mantenimiento por WhatsApp, stock, calculadoras y números del negocio.</p>`;
}

/* ---------- acciones ---------- */
const B = {
  syncAhora: () => { if (!meta.key) return go('ajustes'); sync(true); },
  syncActivar: () => {
    meta.key = genKey(); meta.seq = 0; flush(); sync(true);
    const m = sheet(`<h3>Tu clave de sincronización</h3><p class="sub">Guardala bien (copiala y mandátela por WhatsApp a vos mismo). La necesitás para usar la app en otro celular o si perdés este. Quien tenga la clave puede ver tus datos.</p>
      <input readonly id="kv" value="${meta.key}" onclick="this.select()"><div class="row"><button class="btn" id="kcp">Copiar clave</button></div>`);
    m.querySelector('#kcp').onclick = () => { const v = m.querySelector('#kv'); v.select(); (navigator.clipboard ? navigator.clipboard.writeText(v.value) : Promise.reject()).then(() => toast('Copiada ✔'), () => { document.execCommand && document.execCommand('copy'); toast('Copiada'); }); };
    render();
  },
  syncClave: () => modal('Usar clave existente', fld('Pegá la clave', 'k', '', 'text', 'required autocapitalize="off" autocomplete="off"'), f => {
    const k = f.k.trim();
    if (k.length < 32) { toast('Esa clave no es válida'); return false; }
    meta.key = k; meta.seq = 0; flush(); render(); sync(true);
  }, 'Conectar'),
  syncVer: () => sheet(`<h3>Tu clave</h3><input readonly value="${esc(meta.key)}" onclick="this.select()"><p class="sub">Para usar la app en otro celular: Ajustes → Sincronización → «Ya tengo una clave».</p>`),
  syncOff: () => { if (confirm('¿Desactivar la sincronización en este celular? Tus datos se mantienen acá y en la nube.')) { meta.key = ''; syncState = 'off'; flush(); render(); } },
  nuevoTrabajo: (el, id) => openTrabajo({ clienteId: id || '' }),
  trabajoDePres: (el, id) => {
    const p = db.presupuestos.find(x => x.id === id), it = p.items[0];
    openTrabajo({ clienteId: p.clienteId, presId: p.id, titulo: it ? it.desc : '', tipo: it && /instal/i.test(it.desc) ? 'Instalación' : 'Visita técnica' });
  },
  abrirTrabajo: (el, id) => go('trabajo', id),
  verHechos: (el, id) => { verHechos = id === '1'; render(); },
  recorrido: () => {
    const d = today(), dirs = db.trabajos.filter(t => t.fecha === d && ['pendiente', 'en curso'].includes(t.estado)).sort((a, b) => (a.hora || '').localeCompare(b.hora || ''))
      .map(t => t.dir || (cliente(t.clienteId) || {}).dir).filter(Boolean);
    if (!dirs.length) return toast('No hay direcciones cargadas para hoy');
    window.open('https://www.google.com/maps/dir/' + dirs.map(encodeURIComponent).join('/'), '_blank');
  },
  lluvia: () => modal('Reprogramar por lluvia', fld('Fecha afectada', 'de', today(), 'date', 'required') + fld('Pasar a', 'a', addDays(today(), 1), 'date', 'required'), f => {
    const l = db.trabajos.filter(t => t.fecha === f.de && ['pendiente', 'en curso'].includes(t.estado));
    if (!l.length) { toast('No hay trabajos ese día'); return false; }
    l.forEach(t => { t.fecha = f.a; if (t.estado === 'en curso') t.estado = 'pendiente'; });
    save(); render();
    setTimeout(() => sheet(`<h3>${l.length} trabajo${l.length > 1 ? 's' : ''} movido${l.length > 1 ? 's' : ''} al ${fdate(f.a)}</h3><p class="sub">Avisales a los clientes:</p>` + l.map(t => {
      const c = cliente(t.clienteId);
      return `<div class="card item" style="cursor:default"><b>${esc(c ? c.nombre : '')}</b><a class="btn ok sm" target="_blank" rel="noopener" href="${wa(c, `Hola ${first(c)}! Por el mal tiempo tengo que reprogramar el trabajo del ${fdate(f.de)} para el ${fLarga(f.a)}${t.hora ? ' a las ' + t.hora + ' hs' : ''}. ¿Te viene bien? Disculpá las molestias 🙏`)}">Avisar</a></div>`;
    }).join('')), 50);
  }, 'Mover'),
  chk: (el, id) => { const t = db.trabajos.find(x => x.id === id); t[el.dataset.l][+el.dataset.i].ok = el.checked; save(); },
  chkDel: (el, id) => { const t = db.trabajos.find(x => x.id === id); t[el.dataset.l].splice(+el.dataset.i, 1); save(); render(); },
  chkAdd: (el, id) => { const t = db.trabajos.find(x => x.id === id), l = el.dataset.l; modal('Agregar ítem', fld('Ítem', 't', '', 'text', 'required'), f => { t[l].push({ t: f.t, ok: false }); save(); render(); }, 'Agregar'); },
  estadoT: (el, id) => {
    const t = db.trabajos.find(x => x.id === id), e = el.dataset.e;
    if (e === 'cancelado' && !confirm('¿Cancelar este trabajo?')) return;
    t.estado = e; save(); render();
    if (e === 'terminado') toast(t.firma ? 'Trabajo terminado ✔' : 'Terminado ✔ · ¿Pedís la firma del cliente?');
  },
  repro: (el, id) => {
    const t = db.trabajos.find(x => x.id === id), c = cliente(t.clienteId);
    modal('Reprogramar', fld('Nueva fecha', 'fecha', t.fecha, 'date', 'required') + fld('Hora', 'hora', t.hora || '', 'time') + `<label><input type="checkbox" name="avisar" checked style="width:auto"> Avisar al cliente por WhatsApp</label>`, f => {
      t.fecha = f.fecha; t.hora = f.hora; t.estado = 'pendiente'; save(); render();
      if (f.avisar) window.open(wa(c, `Hola ${first(c)}! Te aviso que reprogramé el trabajo para el ${fLarga(f.fecha)}${f.hora ? ' a las ' + f.hora + ' hs' : ''}. Cualquier cosa avisame 🙂`), '_blank');
    }, 'Reprogramar');
  },
  editTrabajo: (el, id) => {
    const t = db.trabajos.find(x => x.id === id);
    modal('Editar trabajo', formTrabajo(t), f => { Object.assign(t, f); save(); render(); });
  },
  delTrabajo: (el, id) => {
    if (!confirm('¿Eliminar este trabajo y sus fotos?')) return;
    db.trabajos = db.trabajos.filter(t => t.id !== id); db.fotos = db.fotos.filter(f => f.trabajoId !== id); save(); go('agenda');
  },
  verFoto: (el, id) => {
    const f = db.fotos.find(x => x.id === id); if (!f) return;
    sheet(`<img class="big" src="${f.src}" alt=""><div class="row"><button class="btn bad sm" data-a="delFoto" data-id="${id}">Eliminar foto</button></div>`);
  },
  delFoto: (el, id) => { db.fotos = db.fotos.filter(f => f.id !== id); save(); closeModals(); render(); },
  firma: (el, id) => abrirFirma(db.trabajos.find(x => x.id === id)),
  borrarFirma: (el, id) => { const t = db.trabajos.find(x => x.id === id); t.firma = ''; save(); render(); },
  equipoInst: (el, id) => {
    const t = db.trabajos.find(x => x.id === id), c = cliente(t.clienteId); if (!c) return;
    modal('Equipo instalado', formEquipo({ fecha: t.fecha }), f => { (c.equipos = c.equipos || []).push({ id: uid(), ...f }); save(); toast('Equipo agregado a ' + c.nombre); });
  },
  cobrarPres: (el, id) => { const p = db.presupuestos.find(x => x.id === id); openCobro({ presId: id, clienteId: p.clienteId, monto: Math.max(0, Math.round(saldo(p) * 100) / 100), concepto: pagado(p) > 0 ? 'Saldo' : 'Seña' }); },
  cobroTrabajo: (el, id) => { const t = db.trabajos.find(x => x.id === id); openCobro({ clienteId: t.clienteId, presId: t.presId || '', trabajoId: id }); },
  nuevoCobro: () => { if (!db.clientes.length) return toast('Primero cargá un cliente'); openCobro({}); },
  editCobro: (el, id) => { closeModals(); openCobro({}, db.cobros.find(x => x.id === id)); },
  nuevoGasto: () => openGasto(),
  abrirMov: (el, id) => { if (el.dataset.k === 'c') showCobro(id); else openGasto(db.gastos.find(g => g.id === id)); },
  mesAnt: () => { cajaMes = addMonths(cajaMes + '-01', -1).slice(0, 7); render(); },
  mesSig: () => { cajaMes = addMonths(cajaMes + '-01', 1).slice(0, 7); render(); },
  recordarDeuda: (el, id) => {
    const p = db.presupuestos.find(x => x.id === id), c = cliente(p.clienteId), k = db.config;
    window.open(wa(c, `Hola ${first(c)}! Te escribo para recordarte el saldo pendiente de *${money(saldo(p))}* del trabajo (presupuesto N° ${p.num}).${k.alias ? `\nPodés transferir a: ${k.alias}` : ''}\nCualquier duda avisame. ¡Gracias! 🙂`), '_blank');
  }
};
document.addEventListener('change', async e => {
  const t = e.target;
  if (!t.dataset || !t.dataset.foto) return;
  const files = [...t.files]; t.value = '';
  let n = 0;
  for (const f of files) {
    try { db.fotos.push({ id: uid(), trabajoId: t.dataset.t, sec: t.dataset.foto, src: await comprimir(f) }); n++; } catch (_) { toast('No pude leer una de las fotos'); }
  }
  if (n) { save(); render(); toast(n + ' foto' + (n > 1 ? 's' : '') + ' agregada' + (n > 1 ? 's' : '')); }
});
