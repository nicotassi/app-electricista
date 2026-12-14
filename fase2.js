'use strict';
/* Fase 2: agenda y trabajos en obra (checklists, fotos, firma). */
const TIPOS_GRUPOS = [
  ['❄️ Aire acondicionado', ['Instalación de aire', 'Service / mantenimiento de aire', 'Reparación de aire']],
  ['⚡ Electricidad', ['Instalación eléctrica', 'Reparación / falla eléctrica', 'Tablero y térmicas', 'Iluminación y tomas', 'Puesta a tierra / diferencial']],
  ['Otros', ['Visita técnica / presupuesto', 'Otro']]
];
const TIPOS_T = TIPOS_GRUPOS.reduce((a, g) => a.concat(g[1]), []);
const esAire = tp => /aire|^Instalación$|^Mantenimiento$/.test(tp || '');
const esElec = tp => /eléctric|Tablero|Iluminación|tierra/.test(tp || '');
const esInstal = tp => /^Instalación/.test(tp || '');
const HERR_AIRE = ['Taladro percutor y mechas', 'Amoladora', 'Abocardador y dobladora de caño', 'Bomba de vacío', 'Manómetros / manifold', 'Balanza de gas', 'Nivel y metro', 'Pinza amperométrica / tester', 'Escalera', 'Soportes, tacos y tornillos', 'Caño de cobre, aislación y cinta', 'Cable, térmica y accesorios', 'Desagüe y canaleta'];
const HERR_AIRE_SERV = ['Manómetros / manifold', 'Balanza de gas', 'Bomba de vacío', 'Pinza amperométrica / tester', 'Productos de limpieza y bomba de agua', 'Escalera', 'Cinta, precintos y repuestos', 'Linterna'];
const HERR_ELEC = ['Tester / multímetro', 'Pinza amperométrica', 'Detector de tensión', 'Destornilladores aislados', 'Alicates y pelacables', 'Taladro y mechas', 'Guía pasacables', 'Escalera', 'Cinta aisladora y precintos', 'Cable (secciones necesarias)', 'Térmicas, diferencial y accesorios', 'Caños, cajas y conectores', 'Telurímetro (si hay puesta a tierra)', 'Linterna / frontal', 'Guantes y calzado aislante'];
const CHK_INST = ['Ubicación de unidades definida con el cliente', 'Perforación y paso de cañerías', 'Soportes firmes y nivelados', 'Abocardado y ajuste de uniones', 'Prueba de hermeticidad', 'Vacío realizado', 'Gas liberado', 'Conexión eléctrica y protección', 'Desagüe con pendiente probado', 'Prueba de funcionamiento (frío/calor, ruidos, corriente)', 'Explicación de uso al cliente', 'Zona limpia'];
const CHK_AIRE_SERV = ['Limpieza de filtros y unidad interior', 'Limpieza de unidad exterior', 'Control de presión de gas', 'Revisión de desagüe', 'Control eléctrico (corriente y conexiones)', 'Prueba de funcionamiento', 'Cliente informado'];
const CHK_ELEC_INST = ['Corte de energía y señalización', 'Verificar ausencia de tensión', 'Recorrido de cables y cañerías definido con el cliente', 'Cableado con la sección correcta', 'Conexiones firmes y prolijas', 'Térmica y diferencial instalados y probados', 'Puesta a tierra conectada y medida', 'Medición de aislación / continuidad', 'Tablero rotulado', 'Prueba de funcionamiento', 'Explicación al cliente', 'Zona limpia'];
const CHK_ELEC_OTRO = ['Diagnóstico (medición y causa de la falla)', 'Corte de energía y verificación de ausencia de tensión', 'Reparación / reemplazo realizado', 'Prueba de funcionamiento y protecciones', 'Zona limpia y cliente informado'];
const CHK_OTRO = ['Diagnóstico realizado', 'Trabajo realizado', 'Prueba de funcionamiento', 'Zona limpia y cliente informado'];
function listasT(tp) {
  if (esElec(tp)) return [HERR_ELEC, esInstal(tp) || /Tablero|Iluminación|tierra/.test(tp) ? CHK_ELEC_INST : CHK_ELEC_OTRO];
  if (esAire(tp)) return [/Service|^Mantenimiento$/.test(tp) ? HERR_AIRE_SERV : HERR_AIRE, esInstal(tp) ? CHK_INST : /Service|^Mantenimiento$/.test(tp) ? CHK_AIRE_SERV : CHK_OTRO];
  return [['Herramientas básicas', 'Escalera', 'Tester / pinza amperométrica', 'Materiales para el trabajo'], CHK_OTRO];
}
const abiertos = new Set();
document.addEventListener('toggle', e => { const d = e.target; if (d && d.classList && d.classList.contains('acc')) { if (d.open) abiertos.add(d.dataset.k); else abiertos.delete(d.dataset.k); } }, true);
let agVista = 'lista', calMes = '', calDia = '';
const mkChk = a => a.map(t => ({ t, ok: false }));
const first = c => (c ? c.nombre.split(' ')[0] : '');
const tcls = e => ({ pendiente: 'enviado', 'en curso': 'vencido', terminado: 'aceptado', cancelado: 'rechazado' }[e] || '');
const fLarga = f => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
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
function vCalendario() {
  const hoy = today();
  if (!calMes) calMes = hoy.slice(0, 7);
  if (!calDia) calDia = hoy;
  const y = +calMes.slice(0, 4), m = +calMes.slice(5, 7);
  const dias = new Date(y, m, 0).getDate(), off = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const por = {};
  db.trabajos.forEach(t => { if (t.estado !== 'cancelado' && t.fecha && t.fecha.slice(0, 7) === calMes) (por[t.fecha] = por[t.fecha] || []).push(t); });
  let celdas = '';
  for (let i = 0; i < off; i++) celdas += '<div></div>';
  for (let d = 1; d <= dias; d++) {
    const f = calMes + '-' + ('0' + d).slice(-2), l = por[f] || [];
    celdas += `<button class="cal-d ${f === hoy ? 'hoy' : ''} ${f === calDia ? 'sel' : ''}" data-a="calDia" data-id="${f}">${d}${l.length ? `<i class="${l.some(t => ['pendiente', 'en curso'].indexOf(t.estado) >= 0) ? '' : 'ok'}">${l.length}</i>` : ''}</button>`;
  }
  const mes = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const delDia = db.trabajos.filter(t => t.fecha === calDia && t.estado !== 'cancelado').sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
  return `<div class="cal-nav"><button class="btn ghost sm" data-a="calMes" data-id="-1" aria-label="Mes anterior">‹</button><b>${esc(mes.charAt(0).toUpperCase() + mes.slice(1))}</b><button class="btn ghost sm" data-a="calMes" data-id="1" aria-label="Mes siguiente">›</button></div>
  <div class="cal"><div class="cal-w">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div><div class="cal-g">${celdas}</div></div>
  <div class="row"><button class="btn ghost sm" data-a="calHoy">Ir a hoy</button><button class="btn sm" data-a="nuevoTrabajoDia" data-id="${calDia}">+ Trabajo este día</button></div>
  <h2>${esc(fLarga(calDia))}</h2>
  ${delDia.map(filaTrabajo).join('') || '<div class="empty">No hay trabajos este día.</div>'}`;
}
function vAgenda() {
  const hoy = today();
  const vistas = `<div class="chips"><button class="chip ${agVista === 'lista' ? 'on' : ''}" data-a="agVista" data-id="lista">☰ Lista</button><button class="chip ${agVista === 'cal' ? 'on' : ''}" data-a="agVista" data-id="cal">📅 Calendario</button></div>`;
  if (agVista === 'cal') return `<h1>Agenda</h1>${vistas}${vCalendario()}`;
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
  return `<h1>Agenda</h1>${vistas}
  <div class="row"><button class="btn" data-a="nuevoTrabajo">+ Nuevo trabajo</button><button class="btn ghost" data-a="recorrido">🗺️ Recorrido de hoy</button></div>
  <div class="row"><button class="btn ghost sm" data-a="lluvia">☔ Reprogramar por lluvia</button></div>
  <div class="chips"><button class="chip ${!verHechos ? 'on' : ''}" data-a="verHechos" data-id="0">Próximos</button><button class="chip ${verHechos ? 'on' : ''}" data-a="verHechos" data-id="1">Terminados / cancelados</button></div>
  ${html || '<div class="empty">No hay trabajos acá.</div>'}`;
}
function formTrabajo(t = {}) {
  const c = cliente(t.clienteId);
  return selCliente(t.clienteId) + `<label>Tipo</label><select name="tipo">${t.tipo && TIPOS_T.indexOf(t.tipo) < 0 ? `<option selected>${esc(t.tipo)}</option>` : ''}${TIPOS_GRUPOS.map(g => `<optgroup label="${g[0]}">${opt(g[1], t.tipo)}</optgroup>`).join('')}</select>` +
    fld('Qué hay que hacer', 'titulo', t.titulo) + `<div class="grid"><div>${fld('Fecha', 'fecha', t.fecha || today(), 'date', 'required')}</div><div>${fld('Hora', 'hora', t.hora || '', 'time')}</div></div>` +
    fld('Dirección (si es distinta a la del cliente)', 'dir', t.dir || (c && c.dir) || '') + fld('Notas', 'notas', t.notas, 'textarea');
}
function openTrabajo(pref = {}) {
  if (!db.clientes.length) return toast('Primero cargá un cliente');
  modal('Nuevo trabajo', formTrabajo(pref), f => {
    const t = {
      id: uid(), presId: pref.presId || '', ...f, estado: 'pendiente',
      checkHerr: mkChk(listasT(f.tipo)[0]), checkInst: mkChk(listasT(f.tipo)[1]), firma: ''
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
  const chk = (key, title) => {
    const l = t[key], k = id + key;
    return `<details class="acc" data-k="${k}" ${abiertos.has(k) ? 'open' : ''}><summary><span>${title}</span><b class="cnt">${l.filter(x => x.ok).length}/${l.length}</b></summary><div class="card">${l.map((x, i) => `<div class="chk"><label><input type="checkbox" data-a="chk" data-id="${id}" data-l="${key}" data-i="${i}" ${x.ok ? 'checked' : ''}>${esc(x.t)}</label><button data-a="chkDel" data-id="${id}" data-l="${key}" data-i="${i}" aria-label="Quitar">✕</button></div>`).join('')}
    <div class="row"><button class="btn ghost sm" data-a="chkAdd" data-id="${id}" data-l="${key}">+ Agregar ítem</button></div></div></details>`;
  };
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
  ${chk('checkHerr', '🧰 Herramientas y materiales')}${chk('checkInst', esInstal(t.tipo) ? '✅ Instalación y prueba' : '✅ Checklist del trabajo')}
  ${galeria('antes', '📷 Fotos antes')}${galeria('despues', '📷 Fotos después')}
  <h2>✍️ Conformidad del cliente</h2>
  <div class="card">${t.firma ? `<img src="${t.firma}" alt="Firma" style="max-width:100%;background:#fff;border-radius:8px"><div class="sub">Firmado el ${fdate(t.firmaFecha)}</div><div class="row"><button class="btn ghost sm" data-a="borrarFirma" data-id="${id}">Borrar firma</button></div>` : `<div class="sub">Sin firma todavía.</div><div class="row"><button class="btn" data-a="firma" data-id="${id}">Pedir firma</button></div>`}</div>
  ${esInstal(t.tipo) ? `<div class="row"><button class="btn ghost" data-a="equipoInst" data-id="${id}">➕ Registrar ${esElec(t.tipo) ? 'instalación' : 'equipo instalado'} en el cliente</button></div>` : ''}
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
  const ini = (e) => { draw = true; const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); g.lineTo(x + .1, y + .1); g.stroke(); dirty = true; };
  const mov = (e) => { if (!draw) return; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); };
  const fin = () => { draw = false; };
  if (window.PointerEvent) {
    cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (_) { /* nada */ } ini(e); });
    cv.addEventListener('pointermove', mov);
    ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, fin));
  } else { // iPhone con iOS viejo: eventos táctiles
    const t = ev => ev.touches[0] || ev.changedTouches[0];
    cv.addEventListener('touchstart', ev => { ev.preventDefault(); ini(t(ev)); }, { passive: false });
    cv.addEventListener('touchmove', ev => { ev.preventDefault(); mov(t(ev)); }, { passive: false });
    cv.addEventListener('touchend', fin);
  }
  m.querySelector('#fclr').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); dirty = false; };
  m.querySelector('#fok').onclick = () => {
    if (!dirty) return toast('Falta la firma');
    t.firma = cv.toDataURL('image/png'); t.firmaFecha = today(); save(); m.remove(); render(); toast('Firma guardada ✔');
  };
}

/* ---------- acciones ---------- */
const B = {
  agVista: (el, id) => { agVista = id; render(); },
  calDia: (el, id) => { calDia = id; render(); },
  calHoy: () => { calMes = today().slice(0, 7); calDia = today(); render(); },
  calMes: (el, id) => { let y = +calMes.slice(0, 4), m = +calMes.slice(5, 7) + (+id); if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } calMes = y + '-' + ('0' + m).slice(-2); render(); },
  nuevoTrabajoDia: (el, id) => openTrabajo({ fecha: id }),
  nuevoTrabajo: (el, id) => openTrabajo({ clienteId: id || '' }),
  trabajoDePres: (el, id) => {
    const p = db.presupuestos.find(x => x.id === id), it = p.items[0];
    const d = it ? it.desc : '', ins = /instal/i.test(d);
    const tipo = /aire|split|frigor|inverter|climat/i.test(d) ? (ins ? 'Instalación de aire' : /service|mantenim|limpie/i.test(d) ? 'Service / mantenimiento de aire' : 'Reparación de aire')
      : /el[eé]ctric|tablero|t[eé]rmic|cable|toma|luz|ilumin|diferencial|tierra/i.test(d) ? (ins ? 'Instalación eléctrica' : 'Reparación / falla eléctrica') : 'Visita técnica / presupuesto';
    openTrabajo({ clienteId: p.clienteId, presId: p.id, titulo: d, tipo });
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
  chk: (el, id) => { const t = db.trabajos.find(x => x.id === id); t[el.dataset.l][+el.dataset.i].ok = el.checked; save(); const d = el.closest('details'); if (d) d.querySelector('.cnt').textContent = d.querySelectorAll('input:checked').length + '/' + d.querySelectorAll('input[type=checkbox]').length; },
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
    modal('Equipo / instalación', formEquipo({ fecha: t.fecha, tipo: esElec(t.tipo) ? 'Instalación eléctrica' : 'Aire acondicionado' }), f => { (c.equipos = c.equipos || []).push({ id: uid(), ...f }); save(); toast('Equipo agregado a ' + c.nombre); });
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
