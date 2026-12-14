'use strict';
/* App Brian Byrne - Fase 1. Datos guardados en el celular (localStorage). */
const KEY = 'brian_app_v1';
const DEF = {
  clientes: [], presupuestos: [], precios: [], trabajos: [], cobros: [], gastos: [], fotos: [], stock: [], biblioteca: [],
  config: {
    negocio: 'Brian Byrne', sub: 'Electricidad y aire acondicionado', tel: '', logo: '', alias: '', dolar: '', kwh: '', garantiaMeses: 12, resena: '',
    validez: 7, mantMeses: 12,
    condiciones: 'Precios sujetos a variación pasada la fecha de validez. Seña del 50% para reservar fecha. Garantía de instalación según corresponda.'
  }
};
const KINDS = ['clientes', 'presupuestos', 'precios', 'trabajos', 'cobros', 'gastos', 'fotos', 'stock', 'biblioteca'];
const EXTRA = {}; // vistas extra (fase3.js)
const clone = o => JSON.parse(JSON.stringify(o));
const formObj = form => { const o = {}; new FormData(form).forEach((v, k) => { o[k] = v; }); return o; };
let db = clone(DEF); // se carga al iniciar (ver sync.js)
function normalize(d) {
  const o = { ...clone(DEF), ...(d || {}), config: { ...DEF.config, ...((d && d.config) || {}) } };
  KINDS.forEach(k => { if (!Array.isArray(o[k])) o[k] = []; });
  return o;
}
function save() { collect(); persist(); schedSync(); }

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const money = n => '$ ' + (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => iso(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const addMonths = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setMonth(d.getMonth() + n); return iso(d); };
const diffDays = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const fdate = s => s ? s.split('-').reverse().join('/') : '';
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
const cliente = id => db.clientes.find(c => c.id === id);
const total = p => p.items.reduce((a, i) => i.opc ? a : a + num(i.cant) * num(i.precio), 0);
const pvp = x => num(x.usd) > 0 && num(db.config.dolar) > 0 ? Math.round(num(x.usd) * num(db.config.dolar)) : num(x.precio);
const estadoReal = p => (p.estado === 'enviado' && today() > addDays(p.fecha, num(p.validez))) ? 'vencido' : p.estado;
const ESTADOS = ['borrador', 'enviado', 'aceptado', 'rechazado'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2400);
}
function waLink(tel, texto) {
  let d = String(tel || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d && !d.startsWith('54')) d = '54' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}
const mapLink = dir => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(dir);
function fld(label, name, val = '', type = 'text', attrs = '') {
  if (type === 'textarea') return `<label>${label}</label><textarea name="${name}" ${attrs}>${esc(val)}</textarea>`;
  return `<label>${label}</label><input name="${name}" type="${type}" value="${esc(val)}" ${attrs}>`;
}
function modal(title, body, onSubmit, okText = 'Guardar') {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<form class="sheet"><h3>${esc(title)}</h3>${body}<div class="row"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">${okText}</button></div></form>`;
  document.body.appendChild(m);
  m.querySelector('[data-close]').onclick = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  m.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const f = formObj(e.target);
    if (onSubmit(f) !== false) m.remove();
  };
  const first = m.querySelector('input,select,textarea'); if (first && !first.type.match(/date/)) first.focus();
}

/* ---------- navegación ---------- */
let view = 'inicio', param = null, draft = null, filtro = 'todos', busca = '';
function go(v, p) {
  if (!meta.token && v !== 'auth') v = 'auth'; view = v; param = p || null; busca = ''; render(); window.scrollTo(0, 0); }
function render() {
  const fn = { inicio: vInicio, clientes: vClientes, cliente: vCliente, presupuestos: vPresupuestos, editor: vEditor, precios: vPrecios, ajustes: vAjustes, agenda: vAgenda, trabajo: vTrabajo, mas: vMas }[view] || EXTRA[view] || vInicio;
  document.body.classList.toggle('auth', view === 'auth');
  $('#app').innerHTML = fn();
  const nav = { cliente: 'clientes', editor: 'presupuestos', trabajo: 'agenda', precios: 'mas', ajustes: 'mas' }[view] || (EXTRA[view] ? 'mas' : view);
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.go === nav));
}

/* ---------- INICIO ---------- */
function vInicio() {
  const hoy = today();
  const abiertos = db.presupuestos.filter(p => estadoReal(p) === 'enviado');
  const trabHoy = db.trabajos.filter(t => t.fecha === hoy && ['pendiente', 'en curso'].includes(t.estado)).sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
  const semana = db.trabajos.filter(t => t.fecha > hoy && t.fecha <= addDays(hoy, 7) && t.estado === 'pendiente').sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  const seguir = db.presupuestos.filter(p => p.estado === 'enviado').map(p => ({ p, dias: diffDays(p.fechaEnvio || p.fecha, hoy) }))
    .filter(x => x.dias >= 3 || estadoReal(x.p) === 'vencido').sort((a, b) => b.dias - a.dias);
  const mant = [];
  db.clientes.forEach(c => (c.equipos || []).forEach(e => {
    if (!e.fecha) return;
    const prox = addMonths(e.ultMant || e.fecha, db.config.mantMeses);
    if (diffDays(hoy, prox) <= 60) mant.push({ c, e, prox, dias: diffDays(hoy, prox) });
  }));
  mant.sort((a, b) => a.dias - b.dias);
  const vacio = !db.clientes.length && !db.presupuestos.length;
  const prox = trabHoy[0], pc = prox && cliente(prox.clienteId);
  const fecha = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `${installCard()}<img class="hdr-logo" src="logo.png" alt=""><div class="eyebrow">${esc(fecha)}</div>
  <h1>Hola, ${esc(miNombre())}</h1>
  <div class="hero" data-go="agenda">
    <div class="k">Trabajos de hoy</div><div class="bignum">${trabHoy.length}</div>
    <div class="hsub">${prox ? `Próximo: ${prox.hora ? esc(prox.hora) + ' hs · ' : ''}${esc(pc ? pc.nombre : '')}` : 'No tenés trabajos agendados para hoy'}</div>
  </div>
  <div class="grid3">
    <div class="stat" data-go="agenda"><strong>${semana.length}</strong><small>esta semana</small></div>
    <div class="stat" data-go="presupuestos"><strong>${abiertos.length}</strong><small>presup. sin respuesta</small></div>
    <div class="stat"><strong>${mant.length}</strong><small>mantenimientos</small></div>
  </div>
  <div class="row"><button class="btn" data-a="nuevoPres">+ Presupuesto</button><button class="btn ghost" data-a="nuevoTrabajo">+ Trabajo</button><button class="btn ghost" data-a="nuevoCliente">+ Cliente</button></div>
  ${vacio ? `<div class="empty">Empezá cargando tu primer cliente y armando un presupuesto.<br>Después cargá tu lista de precios en <b>Más → Precios</b> para presupuestar en segundos.</div>` : ''}
  ${trabHoy.length ? `<h2>Hoy</h2>` + trabHoy.map(filaTrabajo).join('') : ''}
  ${semana.length ? `<h2>Esta semana</h2>` + semana.map(filaTrabajo).join('') : ''}
  ${seguir.length ? `<h2>Hacer seguimiento</h2>` + seguir.map(({ p, dias }) => {
    const c = cliente(p.clienteId);
    return `<div class="card item" data-a="abrirPres" data-id="${p.id}"><div><b>#${p.num} · ${esc(c ? c.nombre : 'Sin cliente')}</b><span class="sub">${money(total(p))} · enviado hace ${dias} día${dias === 1 ? '' : 's'}</span></div><span class="badge ${estadoReal(p)}">${estadoReal(p)}</span></div>`;
  }).join('') : ''}
  ${mant.length ? `<h2>Mantenimientos</h2>` + mant.map(({ c, e, prox, dias }) =>
    `<div class="card item" data-a="abrirCliente" data-id="${c.id}"><div><b>${esc(c.nombre)}</b><span class="sub">${esc(e.marca)} ${esc(e.modelo)} · ${dias < 0 ? 'atrasado ' + (-dias) + ' días' : 'en ' + dias + ' días'} (${fdate(prox)})</span></div>${c.tel ? `<a class="btn ok sm" target="_blank" rel="noopener" onclick="event.stopPropagation()" href="${waLink(c.tel, 'Hola ' + c.nombre.split(' ')[0] + '! Ya toca el mantenimiento de tu aire acondicionado (' + e.marca + ' ' + e.modelo + '): limpieza, control de gas y desagüe. ¿Te reservo un turno? — ' + db.config.negocio)}">Avisar</a>` : '<span>›</span>'}</div>`).join('') : ''}`;
}

/* ---------- CLIENTES ---------- */
function vClientes() {
  const q = busca.toLowerCase();
  const lista = db.clientes.filter(c => !q || (c.nombre + ' ' + c.tel + ' ' + c.dir).toLowerCase().includes(q))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `<h1>Clientes</h1>
  <input id="busca" placeholder="Buscar por nombre, teléfono o dirección" value="${esc(busca)}">
  <div class="row"><button class="btn" data-a="nuevoCliente">+ Nuevo cliente</button></div>
  <div id="lista">${listaClientes(lista)}</div>`;
}
function listaClientes(lista) {
  if (!lista.length) return `<div class="empty">No hay clientes${busca ? ' que coincidan' : ' cargados todavía'}.</div>`;
  return lista.map(c => `<div class="card item" data-a="abrirCliente" data-id="${c.id}"><div><b>${esc(c.nombre)}</b><span class="sub">${esc(c.tel)} ${c.dir ? '· ' + esc(c.dir) : ''}</span></div><span>›</span></div>`).join('');
}
function formCliente(c = {}) {
  const orig = ['', 'Recomendación', 'WhatsApp', 'Instagram/Facebook', 'Cartel/Volante', 'Cliente anterior', 'Otro'];
  return fld('Nombre y apellido *', 'nombre', c.nombre, 'text', 'required') + fld('Teléfono / WhatsApp (con código de área)', 'tel', c.tel, 'tel', 'inputmode="tel"') +
    fld('Dirección', 'dir', c.dir) + fld('Notas (acceso, altura, horarios...)', 'notas', c.notas, 'textarea') +
    `<label>¿Cómo llegó?</label><select name="origen">${orig.map(o => `<option ${o === c.origen ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
}
function vCliente() {
  const c = cliente(param); if (!c) return vClientes();
  const pres = db.presupuestos.filter(p => p.clienteId === c.id).sort((a, b) => b.num - a.num);
  const eqs = c.equipos || [];
  return `<button class="back" data-go="clientes">‹ Clientes</button>
  <h1>${esc(c.nombre)}</h1>
  <div class="card">
    ${c.tel ? `<div>📞 <a href="tel:${esc(c.tel)}">${esc(c.tel)}</a></div>` : ''}
    ${c.dir ? `<div>📍 ${esc(c.dir)}</div>` : ''}
    ${c.notas ? `<div class="sub" style="margin-top:6px">📝 ${esc(c.notas)}</div>` : ''}
    ${c.origen ? `<div class="sub">Llegó por: ${esc(c.origen)}</div>` : ''}
  </div>
  <div class="row">
    ${c.tel ? `<a class="btn ok sm" target="_blank" rel="noopener" href="${waLink(c.tel, 'Hola ' + c.nombre.split(' ')[0] + '!')}">WhatsApp</a><a class="btn sm" href="tel:${esc(c.tel)}">Llamar</a>` : ''}
    ${c.dir ? `<a class="btn sm ghost" target="_blank" rel="noopener" href="${mapLink(c.dir)}">Mapa</a>` : ''}
    <button class="btn sm ghost" data-a="editCliente" data-id="${c.id}">Editar</button>
  </div>
  <h2>Equipos e instalaciones</h2>
  ${eqs.map(e => {
    const prox = e.fecha ? addMonths(e.ultMant || e.fecha, db.config.mantMeses) : '';
    return `<div class="card"><b>${esc((e.marca + ' ' + e.modelo).trim() || e.tipo || 'Equipo')}</b>${e.tipo ? ` <span class="sub">${esc(e.tipo)}</span>` : ''} ${e.frig ? `· ${esc(e.frig)} frigorías` : ''}
    <div class="sub">${e.serie ? 'N° serie: ' + esc(e.serie) + ' · ' : ''}${e.fecha ? 'Instalado: ' + fdate(e.fecha) : ''}${prox ? ' · Próx. mantenimiento: ' + fdate(prox) : ''}</div>
    ${e.notas ? `<div class="sub">${esc(e.notas)}</div>` : ''}
    <div class="row"><button class="btn sm ghost" data-a="editEquipo" data-id="${c.id}" data-eq="${e.id}">Editar</button>
    ${e.fecha ? `<button class="btn sm ghost" data-a="mantHecho" data-id="${c.id}" data-eq="${e.id}">Mantenimiento hecho hoy</button>` : ''}
    <button class="btn sm ghost" data-a="garantia" data-id="${c.id}" data-eq="${e.id}">📜 Garantía</button><button class="btn sm ghost" data-a="qrEquipo" data-id="${c.id}" data-eq="${e.id}">▦ QR</button></div></div>`;
  }).join('') || '<div class="empty">Sin equipos ni instalaciones cargadas.</div>'}
  <button class="btn ghost" data-a="nuevoEquipo" data-id="${c.id}">+ Agregar equipo / instalación</button>
  <h2>Trabajos</h2>
  ${db.trabajos.filter(t => t.clienteId === c.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(filaTrabajo).join('') || '<div class="empty">Sin trabajos.</div>'}
  <button class="btn ghost" data-a="nuevoTrabajo" data-id="${c.id}">+ Agendar trabajo</button>
  <h2>Presupuestos</h2>
  ${pres.map(filaPres).join('') || '<div class="empty">Todavía no hay presupuestos.</div>'}
  <div class="row"><button class="btn" data-a="nuevoPres" data-id="${c.id}">+ Presupuesto para ${esc(c.nombre.split(' ')[0])}</button></div>
  <div class="row"><button class="btn bad sm" data-a="delCliente" data-id="${c.id}">Eliminar cliente</button></div>`;
}
const EQ_TIPOS = ['Aire acondicionado', 'Instalación eléctrica', 'Termotanque / calefón', 'Otro'];
function formEquipo(e = {}) {
  return `<label>Tipo</label><select name="tipo">${EQ_TIPOS.map(t => `<option ${t === (e.tipo || 'Aire acondicionado') ? 'selected' : ''}>${t}</option>`).join('')}</select>` + fld('Marca', 'marca', e.marca) + fld('Modelo', 'modelo', e.modelo) + fld('Frigorías (solo aires)', 'frig', e.frig, 'text', 'inputmode="numeric"') +
    fld('N° de serie', 'serie', e.serie) + fld('Fecha de instalación', 'fecha', e.fecha || today(), 'date') + fld('Notas', 'notas', e.notas, 'textarea');
}

/* ---------- PRESUPUESTOS ---------- */
function filaPres(p) {
  const c = cliente(p.clienteId), er = estadoReal(p);
  return `<div class="card item" data-a="abrirPres" data-id="${p.id}"><div><b>#${p.num} · ${esc(c ? c.nombre : 'Sin cliente')}</b><span class="sub">${fdate(p.fecha)} · ${money(total(p))}</span></div><span class="badge ${er}">${er}</span></div>`;
}
function vPresupuestos() {
  const lista = db.presupuestos.filter(p => filtro === 'todos' || estadoReal(p) === filtro).sort((a, b) => b.num - a.num);
  return `<h1>Presupuestos</h1>
  <div class="chips">${['todos', 'borrador', 'enviado', 'aceptado', 'rechazado', 'vencido'].map(f => `<button class="chip ${f === filtro ? 'on' : ''}" data-a="filtro" data-id="${f}">${cap(f)}</button>`).join('')}</div>
  <div class="row"><button class="btn" data-a="nuevoPres">+ Nuevo presupuesto</button></div>
  ${lista.map(filaPres).join('') || '<div class="empty">No hay presupuestos acá.</div>'}`;
}
function nuevoDraft(clienteId) {
  const n = db.presupuestos.reduce((a, p) => Math.max(a, p.num), 0) + 1;
  return { id: uid(), num: n, clienteId: clienteId || '', fecha: today(), validez: db.config.validez, estado: 'borrador', items: [], notas: db.config.condiciones, nuevo: true };
}
function vEditor() {
  const p = draft; if (!p) return vPresupuestos();
  const t = total(p);
  return `<button class="back" data-a="cerrarEditor">‹ Presupuestos</button>
  <h1>Presupuesto #${p.num}</h1>
  <div class="card">
    <label>Cliente</label>
    <select data-d="clienteId"><option value="">— elegir cliente —</option>${db.clientes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(c => `<option value="${c.id}" ${c.id === p.clienteId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>
    <button class="btn ghost sm" style="margin-top:8px" data-a="clienteRapido">+ Cliente nuevo</button>
    <div class="grid"><div><label>Fecha</label><input type="date" data-d="fecha" value="${p.fecha}"></div>
    <div><label>Validez (días)</label><input type="number" inputmode="numeric" data-d="validez" value="${esc(p.validez)}"></div></div>
    <label>Estado</label><select data-d="estado">${ESTADOS.map(s => `<option value="${s}" ${s === p.estado ? 'selected' : ''}>${cap(s)}</option>`).join('')}</select>
    ${estadoReal(p) === 'vencido' ? '<div class="sub" style="color:var(--warn)">⚠️ Este presupuesto está vencido.</div>' : ''}
  </div>
  <h2>Detalle</h2>
  <div id="items">${p.items.map((it, i) => `<div class="line">
    <input data-i="${i}" data-f="desc" placeholder="Descripción" value="${esc(it.desc)}">
    <input data-i="${i}" data-f="cant" placeholder="Cant." inputmode="decimal" value="${esc(it.cant)}" aria-label="Cantidad">
    <input data-i="${i}" data-f="precio" placeholder="Precio" inputmode="decimal" value="${esc(it.precio)}" aria-label="Precio">
    <button data-a="optItem" data-id="${i}" aria-label="Opcional" title="Marcar como opcional (el cliente elige)">${it.opc ? '★' : '☆'}</button>
    <button data-a="delItem" data-id="${i}" aria-label="Quitar">✕</button></div>`).join('') || '<div class="empty">Agregá mano de obra, materiales y adicionales.</div>'}</div>
  <div class="sub">Cantidad y precio unitario. ★ = opcional: el cliente elige y no suma al total.</div>
  <div class="row"><button class="btn ghost" data-a="addLista">+ Del listado</button><button class="btn ghost" data-a="addManual">+ Línea manual</button></div>
  <div class="total">Total: <span id="tot">${money(t)}</span></div>
  <label>Condiciones y notas</label><textarea data-d="notas">${esc(p.notas)}</textarea>
  <div class="row"><button class="btn ok" data-a="guardarPres">💾 Guardar</button><button class="btn" data-a="wspPres">📲 Enviar por WhatsApp</button></div>
  <div class="row"><button class="btn ghost" data-a="pdfPres">📄 PDF / Imprimir</button>${p.nuevo ? '' : '<button class="btn bad" data-a="delPres">Eliminar</button>'}</div>
  ${!p.nuevo && p.estado === 'aceptado' ? `<div class="card"><b>Presupuesto aceptado ✔</b><div class="row"><button class="btn" data-a="trabajoDePres" data-id="${p.id}">📅 Agendar trabajo</button></div></div>` : ''}`;
}
function refreshTotals() {
  $('#tot').textContent = money(total(draft));
}
function guardarDraft(silencioso) {
  if (!draft.clienteId) { toast('Elegí un cliente primero'); return false; }
  if (!draft.items.length) { toast('Agregá al menos un ítem'); return false; }
  const { nuevo, ...p } = draft;
  p.validez = num(p.validez) || db.config.validez;
  if (p.estado === 'aceptado' && !p.fechaAcept) p.fechaAcept = today();
  if (p.estado === 'enviado' && !p.fechaEnvio) p.fechaEnvio = today();
  const i = db.presupuestos.findIndex(x => x.id === p.id);
  if (i >= 0) db.presupuestos[i] = p; else db.presupuestos.push(p);
  draft = { ...p }; draft.items = p.items.map(x => ({ ...x }));
  save(); if (!silencioso) toast('Guardado ✔');
  return true;
}
function textoWsp(p) {
  const c = cliente(p.clienteId);
  const ln = i => `• ${i.desc}${num(i.cant) !== 1 ? ' x' + i.cant : ''}: ${money(num(i.cant) * num(i.precio))}`;
  const lineas = p.items.filter(i => !i.opc).map(ln).join('\n') + (p.items.some(i => i.opc) ? '\n\n*Opcionales (se suman si te interesan):*\n' + p.items.filter(i => i.opc).map(ln).join('\n') : '');
  return `Hola ${c ? c.nombre.split(' ')[0] : ''}! Te paso el presupuesto N° ${p.num} de ${db.config.negocio}:\n\n${lineas}\n\n*TOTAL: ${money(total(p))}*\nVálido hasta el ${fdate(addDays(p.fecha, num(p.validez)))}.\n\nCualquier duda avisame 🙂`;
}
function pdfPres(p) {
  const c = cliente(p.clienteId) || {}, k = db.config;
  $('#print').innerHTML = `<div class="head"><div><h1>${esc(k.negocio)}</h1><div>${esc(k.sub)}</div>${k.tel ? `<div>Tel: ${esc(k.tel)}</div>` : ''}</div><img src="${k.logo || 'logo.png'}" alt=""></div>
  <h2 style="margin:14px 0 2px">Presupuesto N° ${p.num}</h2>
  <div>Fecha: ${fdate(p.fecha)} · Válido hasta: ${fdate(addDays(p.fecha, num(p.validez)))}</div>
  <div style="margin-top:8px"><b>Cliente:</b> ${esc(c.nombre || '')}${c.dir ? ' · ' + esc(c.dir) : ''}${c.tel ? ' · ' + esc(c.tel) : ''}</div>
  <table><tr><th>Descripción</th><th class="r">Cant.</th><th class="r">Unitario</th><th class="r">Subtotal</th></tr>
  ${p.items.map(i => `<tr><td>${esc(i.desc)}${i.opc ? ' <i>(opcional)</i>' : ''}</td><td class="r">${esc(i.cant)}</td><td class="r">${money(i.precio)}</td><td class="r">${money(num(i.cant) * num(i.precio))}</td></tr>`).join('')}</table>
  <div class="tot">TOTAL: ${money(total(p))}</div>
  <p style="white-space:pre-wrap;font-size:12px">${esc(p.notas)}</p>`;
  const t = document.title; document.title = `Presupuesto ${p.num} - ${c.nombre || ''}`;
  setTimeout(() => { window.print(); document.title = t; }, 100);
}

/* ---------- PRECIOS ---------- */
const TIPOS = ['Mano de obra', 'Material', 'Equipo', 'Otro'];
const RUBROS = ['Aire acondicionado', 'Electricidad', 'General'];
let precioRubro = 'todos';
const preciosFiltrados = () => { const q = busca.toLowerCase(); return db.precios.filter(x => (!q || x.nombre.toLowerCase().includes(q)) && (precioRubro === 'todos' || (x.rubro || 'General') === precioRubro)).sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre)); };
function vPrecios() {
  const lista = preciosFiltrados();
  return `<h1>Precios y materiales</h1>
  <div class="chips">${['todos'].concat(RUBROS).map(r => `<button class="chip ${r === precioRubro ? 'on' : ''}" data-a="precioRubro" data-id="${r}">${r === 'todos' ? 'Todos' : r}</button>`).join('')}</div>
  <input id="busca" placeholder="Buscar en la lista" value="${esc(busca)}">
  <div class="row"><button class="btn" data-a="nuevoPrecio">+ Agregar</button><button class="btn ghost" data-a="subirPrecios">% Actualizar todos</button></div>
  <div id="lista">${listaPrecios(lista)}</div>`;
}
function listaPrecios(lista) {
  if (!lista.length) return '<div class="empty">Lista vacía. Cargá tus trabajos y materiales con su precio.</div>';
  return lista.map(x => {
    return `<div class="card item" data-a="editPrecio" data-id="${x.id}"><div><b>${esc(x.nombre)}</b><span class="sub">${esc(x.rubro || 'General')} · ${esc(x.tipo)} ${num(x.usd) > 0 ? ' · USD ' + num(x.usd) : ''}</span></div><b>${money(pvp(x))}</b></div>`;
  }).join('');
}
function formPrecio(x = {}) {
  return fld('Nombre *', 'nombre', x.nombre, 'text', 'required') +
    `<label>Rubro</label><select name="rubro">${RUBROS.map(t => `<option ${t === (x.rubro || (precioRubro !== 'todos' ? precioRubro : 'General')) ? 'selected' : ''}>${t}</option>`).join('')}</select>` +
    `<label>Tipo</label><select name="tipo">${TIPOS.map(t => `<option ${t === x.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>` +
    fld('Precio en pesos *', 'precio', (x.precio == null ? '' : x.precio), 'text', 'inputmode="decimal" required') +
    `<div class="sub" style="margin-top:8px">Opcional: si lo fijás en dólares, el precio en pesos se calcula con la cotización de Ajustes.</div>` +
    fld('Precio en USD', 'usd', (x.usd == null ? '' : x.usd), 'text', 'inputmode="decimal"');
}

/* ---------- AJUSTES ---------- */
function miNombre() {
  const n = (db.config.nombre || '').trim();
  if (n) return n.split(' ')[0];
  const em = (typeof meta !== 'undefined' && meta && meta.email) || '';
  const l = em.split('@')[0].split(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ]/)[0];
  return l ? l.charAt(0).toUpperCase() + l.slice(1).toLowerCase() : '';
}
function vAjustes() {
  const k = db.config;
  return `<h1>Ajustes</h1>
  <form id="cfg" class="card">
    ${fld('Tu nombre (para el saludo)', 'nombre', k.nombre || miNombre())}${fld('Nombre del negocio', 'negocio', k.negocio)}${fld('Rubro / subtítulo', 'sub', k.sub)}${fld('Teléfono (para el PDF)', 'tel', k.tel, 'tel')}${fld('Cotización del dólar (para precios en USD)', 'dolar', k.dolar, 'text', 'inputmode="decimal"')}${fld('Precio del kWh (para calcular consumo)', 'kwh', k.kwh, 'text', 'inputmode="decimal"')}${fld('Garantía por defecto (meses)', 'garantiaMeses', k.garantiaMeses, 'number')}${fld('Link para reseñas (Google Maps, etc.)', 'resena', k.resena)}
    ${fld('Validez por defecto de presupuestos (días)', 'validez', k.validez, 'number')}${fld('Mantenimiento cada (meses)', 'mantMeses', k.mantMeses, 'number')}
    ${fld('Condiciones por defecto', 'condiciones', k.condiciones, 'textarea')}
    <label>Logo</label>${k.logo ? `<img src="${k.logo}" style="max-height:60px;display:block;margin-bottom:6px" alt="">` : ''}<input type="file" id="logo" accept="image/*">
    <div class="row"><button class="btn">Guardar ajustes</button></div>
  </form>
  <h2>Letra</h2>
  ${fsCard()}
  <h2>Cuenta</h2>
  ${syncCard()}
  <h2>Backup</h2>
  <div class="card"><p class="sub">Tus datos están guardados en este celular. Descargá un backup seguido, sobre todo antes de cambiar de teléfono o borrar datos del navegador.</p>
  <div class="row"><button class="btn" data-a="backup">⬇️ Descargar backup</button><label class="btn ghost" style="margin:0">⬆️ Restaurar<input type="file" id="restore" accept=".json" hidden></label></div></div>`;
}

/* ---------- instalación como app ---------- */
const UA = navigator.userAgent;
const ES_IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ES_SAFARI = ES_IOS && /Safari/.test(UA) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat/.test(UA);
const ES_APP = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
let promptAndroid = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptAndroid = e; if (view === 'inicio' || view === 'auth') render(); });
const ICONO_COMPARTIR = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
function installCard(fija) {
  if (ES_APP) return '';
  if (!fija && localStorage.getItem('brian_inst_off')) return '';
  const ocultar = fija ? '' : '<div class="row"><button class="btn ghost sm" data-a="instOcultar">Ya la instalé / Ocultar</button></div>';
  if (ES_IOS && !ES_SAFARI) return `<div class="card inst"><b>📲 Para instalarla, abrí este link en Safari</b><p class="sub">Desde este navegador no se puede instalar. Copiá el link, abrí Safari y pegalo.</p><div class="row"><button class="btn" data-a="copiarLink">Copiar link</button></div>${ocultar}</div>`;
  if (ES_IOS) return `<div class="card inst"><b>📲 Instalá la app en tu iPhone</b>
    <ol class="steps"><li>Tocá el botón <b>Compartir</b> ${ICONO_COMPARTIR} <span class="sub">(abajo en el medio de Safari)</span></li>
    <li>Deslizá hacia arriba y tocá <b>«Agregar a pantalla de inicio»</b> ➕</li>
    <li>Tocá <b>«Agregar»</b> arriba a la derecha</li></ol>
    <p class="sub">Después abrila desde el ícono nuevo de tu pantalla de inicio: se abre como una app, a pantalla completa.</p>${ocultar}</div>`;
  if (promptAndroid) return `<div class="card inst"><b>📲 Instalá la app en tu celular</b><div class="row"><button class="btn" data-a="instAndroid">Instalar</button></div>${ocultar}</div>`;
  return '';
}
/* ---------- tamaño de letra ---------- */
const FS = [['Muy chica', 0.8], ['Chica', 0.9], ['Normal', 1], ['Grande', 1.15], ['Muy grande', 1.3]];
function fsActual() { const f = parseFloat(localStorage.getItem('brian_fs')); if (!(f >= 0.7 && f <= 1.6)) return 1; let b = FS[0][1]; FS.forEach(x => { if (Math.abs(x[1] - f) < Math.abs(b - f)) b = x[1]; }); return b; }
function fsCard() {
  const cur = fsActual();
  return `<div class="card"><div class="sub">Tamaño de letra</div><div class="fs-row">${FS.map(([n, v], i) => `<button class="${v === cur ? 'on' : ''}" data-a="fs" data-id="${v}" style="font-size:${(0.9 + i * 0.18).toFixed(2)}rem">A</button>`).join('')}</div><div class="sub">${esc((FS.find(x => x[1] === cur) || ['Normal'])[0])}</div></div>`;
}
/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { draft = null; return go(g.dataset.go); }
  const el = e.target.closest('[data-a]'); if (!el) return;
  const id = el.dataset.id, a = el.dataset.a;
  const A = {
    nuevoCliente: () => modal('Nuevo cliente', formCliente(), f => {
      const c = { id: uid(), ...f, equipos: [] }; db.clientes.push(c); save(); go('cliente', c.id);
    }),
    abrirCliente: () => go('cliente', id),
    editCliente: () => { const c = cliente(id); modal('Editar cliente', formCliente(c), f => { Object.assign(c, f); save(); render(); }); },
    delCliente: () => {
      if (db.presupuestos.some(p => p.clienteId === id) || db.trabajos.some(t => t.clienteId === id) || db.cobros.some(x => x.clienteId === id)) return toast('Tiene presupuestos, trabajos o cobros: borralos primero');
      if (confirm('¿Eliminar este cliente?')) { db.clientes = db.clientes.filter(c => c.id !== id); save(); go('clientes'); }
    },
    nuevoEquipo: () => { const c = cliente(id); modal('Nuevo equipo', formEquipo(), f => { (c.equipos = c.equipos || []).push({ id: uid(), ...f }); save(); render(); }); },
    editEquipo: () => {
      const c = cliente(id), eq = c.equipos.find(x => x.id === el.dataset.eq);
      modal('Editar equipo', formEquipo(eq) + `<label><input type="checkbox" name="borrar" style="width:auto"> Eliminar este equipo</label>`, f => {
        if (f.borrar) c.equipos = c.equipos.filter(x => x.id !== eq.id); else { delete f.borrar; Object.assign(eq, f); }
        save(); render();
      });
    },
    mantHecho: () => { const eq = cliente(id).equipos.find(x => x.id === el.dataset.eq); eq.ultMant = today(); save(); render(); toast('Mantenimiento registrado'); },
    nuevoPres: () => { draft = nuevoDraft(el.dataset.id || ''); go('editor'); },
    abrirPres: () => { const p = db.presupuestos.find(x => x.id === id); draft = { ...p, items: p.items.map(i => ({ ...i })) }; go('editor'); },
    filtro: () => { filtro = id; render(); },
    cerrarEditor: () => { draft = null; go('presupuestos'); },
    clienteRapido: () => modal('Cliente nuevo', fld('Nombre y apellido *', 'nombre', '', 'text', 'required') + fld('Teléfono / WhatsApp', 'tel', '', 'tel', 'inputmode="tel"') + fld('Dirección', 'dir'), f => {
      const c = { id: uid(), ...f, notas: '', origen: '', equipos: [] }; db.clientes.push(c); save(); draft.clienteId = c.id; render();
    }),
    addManual: () => { draft.items.push({ desc: '', cant: 1, precio: '', costo: 0 }); render(); const l = document.querySelectorAll('#items .line'); if (l.length) l[l.length - 1].querySelector('input').focus(); },
    addLista: () => {
      if (!db.precios.length) return toast('Primero cargá tu lista en Precios');
      modal('Agregar del listado', `<label>Ítem</label><select name="pid">${db.precios.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(x => `<option value="${x.id}">${esc(x.nombre)} — ${money(pvp(x))}</option>`).join('')}</select>` + fld('Cantidad', 'cant', 1, 'text', 'inputmode="decimal"'), f => {
        const x = db.precios.find(y => y.id === f.pid);
        draft.items.push({ desc: x.nombre, cant: num(f.cant) || 1, precio: pvp(x) }); render();
      }, 'Agregar');
    },
    optItem: () => { const it = draft.items[Number(id)]; it.opc = !it.opc; render(); },
    delItem: () => { draft.items.splice(Number(id), 1); render(); },
    guardarPres: () => { if (guardarDraft()) render(); },
    wspPres: () => {
      if (!draft.clienteId || !draft.items.length) return toast('Elegí cliente y agregá ítems');
      if (draft.estado === 'borrador') { draft.estado = 'enviado'; draft.fechaEnvio = today(); }
      if (!guardarDraft(true)) return;
      const c = cliente(draft.clienteId); render();
      window.open(waLink(c.tel, textoWsp(draft)), '_blank');
      toast('Marcado como enviado. Adjuntá el PDF si querés.');
    },
    pdfPres: () => { if (guardarDraft(true)) { render(); pdfPres(draft); } },
    delPres: () => { if (confirm('¿Eliminar este presupuesto?')) { db.presupuestos = db.presupuestos.filter(p => p.id !== draft.id); save(); draft = null; go('presupuestos'); } },
    precioRubro: () => { precioRubro = id; render(); },
    nuevoPrecio: () => modal('Nuevo ítem', formPrecio(), f => { db.precios.push({ id: uid(), nombre: f.nombre, rubro: f.rubro, tipo: f.tipo, precio: num(f.precio), usd: num(f.usd) }); save(); render(); }),
    editPrecio: () => {
      const x = db.precios.find(y => y.id === id);
      modal('Editar ítem', formPrecio(x) + `<label><input type="checkbox" name="borrar" style="width:auto"> Eliminar este ítem</label>`, f => {
        if (f.borrar) db.precios = db.precios.filter(y => y.id !== id); else Object.assign(x, { nombre: f.nombre, rubro: f.rubro, tipo: f.tipo, precio: num(f.precio), usd: num(f.usd) });
        save(); render();
      });
    },
    subirPrecios: () => {
      if (!db.precios.length) return toast('No hay precios cargados');
      modal('Actualizar precios por %', fld('Porcentaje (ej: 10 sube, -5 baja)', 'pct', '', 'text', 'inputmode="decimal" required') +
        `<label>Tipo</label><select name="tipo"><option value="">Todos</option>${TIPOS.map(t => `<option>${t}</option>`).join('')}</select>`, f => {
          const k = 1 + num(f.pct) / 100;
          if (k <= 0) { toast('Porcentaje inválido'); return false; }
          let n = 0;
          db.precios.forEach(x => { if (f.tipo && x.tipo !== f.tipo) return; x.precio = Math.round(num(x.precio) * k); if (num(x.usd)) x.usd = Math.round(num(x.usd) * k * 100) / 100; n++; });
          save(); render(); toast(`${n} precios actualizados`);
        }, 'Aplicar');
    },
    backup: () => {
      const b = new Blob([JSON.stringify(db)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `backup-brian-${today()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  };
  if (a === 'fs') { try { localStorage.setItem('brian_fs', id); } catch (_) { /* nada */ } document.documentElement.style.setProperty('--fs', id); return render(); }
  if (A[a]) A[a](); else if (B[a]) B[a](el, id);
});

// campos del presupuesto en edición
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'busca') {
    busca = t.value; const q = busca.toLowerCase();
    if (view === 'clientes') $('#lista').innerHTML = listaClientes(db.clientes.filter(c => !q || (c.nombre + ' ' + c.tel + ' ' + c.dir).toLowerCase().includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
    if (view === 'precios') $('#lista').innerHTML = listaPrecios(preciosFiltrados());
    return;
  }
  if (view !== 'editor' || !draft) return;
  if (t.dataset.i !== undefined) {
    draft.items[Number(t.dataset.i)][t.dataset.f] = t.dataset.f === 'desc' ? t.value : t.value.replace(',', '.');
    refreshTotals();
  } else if (t.dataset.d && t.tagName !== 'SELECT') draft[t.dataset.d] = t.value;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (view === 'editor' && draft && t.dataset.d && t.tagName === 'SELECT') { draft[t.dataset.d] = t.value; if (t.dataset.d === 'estado') render(); }
  if (t.id === 'logo' && t.files[0]) {
    const img = new Image(), r = new FileReader();
    r.onload = () => { img.onload = () => {
      const s = Math.min(1, 300 / img.width), c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      db.config.logo = c.toDataURL('image/png'); save(); render(); toast('Logo cargado');
    }; img.src = r.result; };
    r.readAsDataURL(t.files[0]);
  }
  if (t.id === 'restore' && t.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!Array.isArray(d.clientes) || !Array.isArray(d.presupuestos)) throw 0;
        if (!confirm('Esto reemplaza todos los datos actuales. ¿Seguir?')) return;
        db = normalize(d); save(); go('inicio'); toast('Backup restaurado ✔');
      } catch (_) { toast('Archivo de backup inválido'); }
    };
    r.readAsText(t.files[0]);
  }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'cfg') return;
  e.preventDefault();
  const f = formObj(e.target);
  Object.assign(db.config, f, { validez: num(f.validez) || 7, mantMeses: num(f.mantMeses) || 12, garantiaMeses: num(f.garantiaMeses) || 12 });
  save(); toast('Ajustes guardados ✔'); render();
});

