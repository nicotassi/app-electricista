'use strict';
/* Fase 3 y 4: garantías, QR, mensajes a clientes, stock, calculadoras, biblioteca y números. */

function printHtml(html, title) {
  $('#print').innerHTML = html;
  const t = document.title; document.title = title || t;
  setTimeout(() => { window.print(); document.title = t; }, 100);
}
const headPrint = () => { const k = db.config; return `<div class="head"><div><h1>${esc(k.negocio)}</h1><div>${esc(k.sub)}</div>${k.tel ? `<div>Tel: ${esc(k.tel)}</div>` : ''}</div><img src="${k.logo || 'logo.png'}" alt=""></div>`; };

/* ---------- garantía ---------- */
const GARANTIA_TXT = 'La garantía cubre defectos de instalación y de mano de obra durante el plazo indicado, contado desde la fecha de instalación. No cubre daños por mal uso, variaciones de tensión de la red, falta de mantenimiento, golpes o intervención de terceros. Para conservar la garantía se recomienda realizar el mantenimiento preventivo una vez al año. Para reclamos, comunicarse con el instalador.';
function eqDe(el) { const c = cliente(el.dataset.id); return [c, c && c.equipos.find(e => e.id === el.dataset.eq)]; }

/* ---------- mensajes ---------- */
const MSG = {
  mant: n => `Hola {nombre}! Se acerca el verano ☀️ y es un buen momento para el mantenimiento de tu aire acondicionado: limpieza, control de gas y desagüe, para que rinda mejor y gaste menos. ¿Te reservo un turno? — ${n}`,
  resena: n => `Hola {nombre}! Gracias por confiar en ${n} 🙌. Si quedaste conforme, ¿me dejás una reseña? ${db.config.resena || ''}\nY si conocés a alguien que necesite electricidad o aire acondicionado, ¡pasame su contacto! 🙏`,
  elec: n => `Hola {nombre}! Te recomiendo una revisión de tu instalación eléctrica: estado del tablero, térmicas, diferencial y puesta a tierra. Es rápido y evita problemas y riesgos. ¿Coordinamos una visita? — ${n}`,
  promoElec: n => `Hola {nombre}! Hacemos instalaciones y reparaciones eléctricas: tableros, térmicas, tomas, iluminación y más 💡. Pedime presupuesto sin compromiso. — ${n}`,
  promo: n => `Hola {nombre}! Esta temporada tenemos promoción en instalación y service de aires acondicionados 🌬️. Consultame sin compromiso. — ${n}`
};
let msgTxt = null, msgFiltro = 'todos';
function clientesMsg() {
  const hoy = today();
  return db.clientes.filter(c => {
    if (msgFiltro === 'equipos') return (c.equipos || []).length;
    if (msgFiltro === 'mant') return (c.equipos || []).some(e => e.fecha && diffDays(hoy, addMonths(e.ultMant || e.fecha, db.config.mantMeses)) <= 60);
    return true;
  }).sort((a, b) => a.nombre.localeCompare(b.nombre));
}
function listaMsg() {
  const l = clientesMsg();
  return l.map(c => `<div class="card item" style="cursor:default"><div><b>${esc(c.nombre)}</b><span class="sub">${esc(c.tel || 'sin teléfono')}</span></div>${c.tel ? `<a class="btn ok sm" target="_blank" rel="noopener" href="${waLink(c.tel, msgTxt.replace(/\{nombre\}/g, c.nombre.split(' ')[0]))}">Enviar</a>` : ''}</div>`).join('') || '<div class="empty">No hay clientes con ese filtro.</div>';
}
EXTRA.mensajes = function vMensajes() {
  if (msgTxt === null) msgTxt = MSG.mant(db.config.negocio);
  return `<button class="back" data-go="mas">‹ Más</button><h1>Mensajes a clientes</h1>
  <p class="sub">Elegí un mensaje, editalo si querés y mandáselo a cada cliente por WhatsApp. <b>{nombre}</b> se reemplaza solo.</p>
  <div class="chips"><button class="chip" data-a="msgTpl" data-id="mant">☀️ Service de aire</button><button class="chip" data-a="msgTpl" data-id="elec">⚡ Revisión eléctrica</button><button class="chip" data-a="msgTpl" data-id="resena">⭐ Reseña y recomendados</button><button class="chip" data-a="msgTpl" data-id="promo">🏷️ Promo aires</button><button class="chip" data-a="msgTpl" data-id="promoElec">🏷️ Promo electricidad</button></div>
  <textarea id="msgt" style="min-height:120px">${esc(msgTxt)}</textarea>
  <div class="chips" style="margin-top:8px">${[['todos', 'Todos'], ['equipos', 'Con equipos instalados'], ['mant', 'Con mantenimiento próximo']].map(([k, n]) => `<button class="chip ${k === msgFiltro ? 'on' : ''}" data-a="msgFiltro" data-id="${k}">${n}</button>`).join('')}</div>
  <div id="lista">${listaMsg()}</div>`;
};

/* ---------- stock y compras ---------- */
EXTRA.stock = function vStock() {
  const bajo = db.stock.filter(s => num(s.cant) < num(s.min));
  const hechos = new Set(db.trabajos.filter(t => t.estado === 'terminado' && t.presId).map(t => t.presId));
  const need = {};
  db.presupuestos.filter(p => p.estado === 'aceptado' && !hechos.has(p.id)).forEach(p => p.items.filter(i => !i.opc && i.desc).forEach(i => {
    const k = i.desc.trim().toLowerCase(); need[k] = need[k] || { n: i.desc, q: 0 }; need[k].q += num(i.cant);
  }));
  const compras = [];
  Object.entries(need).forEach(([k, v]) => {
    const s = db.stock.find(x => x.nombre.trim().toLowerCase() === k);
    if (s) { const f = v.q - num(s.cant); if (f > 0) compras.push({ n: v.n, f, u: s.unidad, motivo: `necesito ${v.q}, tengo ${num(s.cant)}` }); }
  });
  bajo.forEach(s => { if (!compras.find(c => c.n.toLowerCase() === s.nombre.toLowerCase())) compras.push({ n: s.nombre, f: num(s.min) - num(s.cant), u: s.unidad, motivo: 'bajo el mínimo' }); });
  const txt = 'Lista de compras:\n' + compras.map(c => `• ${c.n}: ${c.f} ${c.u || ''}`).join('\n');
  const noCargados = Object.values(need).filter(v => !db.stock.find(x => x.nombre.trim().toLowerCase() === v.n.trim().toLowerCase()));
  return `<button class="back" data-go="mas">‹ Más</button><h1>Stock y compras</h1>
  <div class="row"><button class="btn" data-a="nuevoStock">+ Agregar material</button></div>
  ${db.stock.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(s => `<div class="card"><div class="item" style="cursor:default"><div><b>${esc(s.nombre)}</b><span class="sub ${num(s.cant) < num(s.min) ? 'neg' : ''}">${num(s.cant) < num(s.min) ? '⚠️ bajo el mínimo (' + num(s.min) + ')' : 'mínimo ' + num(s.min)}</span></div>
    <div style="display:flex;align-items:center;gap:8px"><button class="btn ghost sm" data-a="stockAj" data-id="${s.id}" data-d="-1">−</button><b>${num(s.cant)} ${esc(s.unidad || '')}</b><button class="btn ghost sm" data-a="stockAj" data-id="${s.id}" data-d="1">+</button></div></div>
    <div class="row"><button class="btn ghost sm" data-a="editStock" data-id="${s.id}">Editar</button></div></div>`).join('') || '<div class="empty">Cargá caño, cable, gas, soportes, térmicas… y cuánto tenés.</div>'}
  <h2>Lista de compras</h2>
  ${compras.length ? compras.map(c => `<div class="card item" style="cursor:default"><div><b>${esc(c.n)}</b><span class="sub">${esc(c.motivo)}</span></div><b>${c.f} ${esc(c.u || '')}</b></div>`).join('') + `<div class="row"><a class="btn ok" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(txt)}">📲 Mandar la lista por WhatsApp</a></div>` : '<div class="empty">Nada para comprar por ahora.</div>'}
  ${noCargados.length ? `<p class="sub">Presupuestos aceptados con ítems que no están en tu stock (con el mismo nombre): ${noCargados.map(v => esc(v.n)).join(', ')}.</p>` : ''}`;
};
function formStock(s = {}) {
  return fld('Material', 'nombre', s.nombre, 'text', 'required list="pl"') + `<datalist id="pl">${db.precios.map(p => `<option value="${esc(p.nombre)}">`).join('')}</datalist>` +
    fld('Unidad (m, kg, u...)', 'unidad', s.unidad || 'u') + fld('Cantidad que tengo', 'cant', (s.cant == null ? 0 : s.cant), 'text', 'inputmode="decimal"') + fld('Avisarme si baja de', 'min', (s.min == null ? 0 : s.min), 'text', 'inputmode="decimal"');
}

/* ---------- calculadoras ---------- */
EXTRA.calc = function vCalc() {
  return `<button class="back" data-go="mas">‹ Más</button><h1>Calculadoras</h1>
  <p class="sub">⚠️ Son cálculos <b>orientativos</b>: no reemplazan tu criterio ni la norma (AEA 90364) ni el cálculo de un profesional matriculado.</p>
  <form class="card" id="cf">
    <h3>❄️ Frigorías</h3>
    ${fld('Superficie del ambiente (m²)', 'm2', '', 'text', 'inputmode="decimal"')}
    ${fld('Personas habituales', 'pers', 2, 'text', 'inputmode="numeric"')}
    <label>Sol y techo</label><select name="sol"><option value="0">Normal</option><option value="0.1">Mucho sol / ventanales</option><option value="0.15">Último piso o techo de chapa</option><option value="0.25">Ambas</option></select>
    ${fld('Equipos que dan calor (PC, TV grande, cocina)', 'eq', 0, 'text', 'inputmode="numeric"')}
    <div class="total" id="r-frig" style="text-align:left;font-size:18px">—</div>
  </form>
  <form class="card" id="cc">
    <h3>⚡ Consumo y corriente</h3>
    ${fld('Potencia eléctrica (W)', 'w', '', 'text', 'inputmode="decimal"')}
    ${fld('Horas de uso por día', 'h', 8, 'text', 'inputmode="decimal"')}${fld('Días de uso por mes', 'd', 30, 'text', 'inputmode="numeric"')}
    ${fld('Precio del kWh ($)', 'kwh', db.config.kwh, 'text', 'inputmode="decimal"')}
    <div class="total" id="r-cons" style="text-align:left;font-size:18px">—</div>
  </form>
  <form class="card" id="cp">
    <h3>🔌 Cable y protección (consulta rápida, monofásico 220 V)</h3>
    ${fld('Potencia (W)', 'w', '', 'text', 'inputmode="decimal"')}
    <label>Tipo de circuito</label><select name="t"><option value="2.5">Aire acondicionado / circuito dedicado</option><option value="2.5">Tomacorrientes</option><option value="1.5">Iluminación</option></select>
    <div class="total" id="r-prot" style="text-align:left;font-size:18px">—</div>
  </form>`;
};
const FG = [1500, 2250, 2600, 3000, 3500, 4500, 5500, 6000, 7500, 9000, 12000];
const TERM = [6, 10, 16, 20, 25, 32, 40, 50, 63];
const SECC = [[1.5, 10], [2.5, 16], [4, 25], [6, 32], [10, 50], [16, 63]];
function fv(form, n) { return num(form.elements[n].value); }
function calcular(form) {
  if (form.id === 'cf') {
    const m2 = fv(form, 'm2'); if (!m2) return $('#r-frig').textContent = '—';
    let fg = m2 * 100 * (1 + fv(form, 'sol')) + Math.max(0, fv(form, 'pers') - 2) * 100 + fv(form, 'eq') * 300;
    fg = Math.round(fg / 10) * 10;
    const com = FG.find(x => x >= fg);
    $('#r-frig').innerHTML = `≈ ${fg.toLocaleString('es-AR')} frigorías<br><span class="sub">Equipo comercial sugerido: ${com ? com.toLocaleString('es-AR') + ' fg' : 'más de ' + FG[FG.length - 1].toLocaleString('es-AR') + ' fg (consultar varios equipos)'}. Base: 100 fg/m² para altura estándar.</span>`;
  } else if (form.id === 'cc') {
    const w = fv(form, 'w'); if (!w) return $('#r-cons').textContent = '—';
    const kwh = w / 1000 * fv(form, 'h') * fv(form, 'd'), p = fv(form, 'kwh');
    $('#r-cons').innerHTML = `${kwh.toLocaleString('es-AR', { maximumFractionDigits: 1 })} kWh/mes${p ? ` · ${money(kwh * p)} /mes` : ''}<br><span class="sub">Corriente aprox.: ${(w / 220).toLocaleString('es-AR', { maximumFractionDigits: 1 })} A a 220 V (factor de potencia 1). Consumo real depende del ciclo del compresor.</span>`;
  } else if (form.id === 'cp') {
    const w = fv(form, 'w'); if (!w) return $('#r-prot').textContent = '—';
    const i = w / 220 / 0.9, min = fv(form, 't'), te = TERM.find(x => x >= i * 1.25);
    const sec = te && SECC.find(([s, mx]) => s >= min && te <= mx);
    $('#r-prot').innerHTML = te && sec
      ? `Corriente ≈ ${i.toFixed(1)} A<br>Térmica sugerida: ${te} A<br>Cable: ${sec[0]} mm² mínimo<br><span class="sub">Agregar disyuntor diferencial 30 mA y puesta a tierra. Verificar caída de tensión según la longitud, el tipo de canalización y la agrupación. Contrastar con AEA 90364.</span>`
      : `Corriente ≈ ${i.toFixed(1)} A<br><span class="sub">Fuera del rango de esta guía rápida: requiere cálculo detallado.</span>`;
  }
}
document.addEventListener('input', e => { const f = e.target.form; if (view === 'calc' && f && f.id && ['cf', 'cc', 'cp'].includes(f.id)) calcular(f); });
document.addEventListener('change', e => { const f = e.target.form; if (view === 'calc' && f && f.id && ['cf', 'cc', 'cp'].includes(f.id)) calcular(f); });
document.addEventListener('input', e => { if (e.target.id === 'msgt') { msgTxt = e.target.value; $('#lista').innerHTML = listaMsg(); } });

/* ---------- biblioteca ---------- */
let bibTipo = 'error', bibQ = '';
EXTRA.biblioteca = function vBiblioteca() { return `<button class="back" data-go="mas">‹ Más</button><h1>Biblioteca técnica</h1>
  <div class="chips"><button class="chip ${bibTipo === 'error' ? 'on' : ''}" data-a="bibTipo" data-id="error">Códigos de error</button><button class="chip ${bibTipo === 'manual' ? 'on' : ''}" data-a="bibTipo" data-id="manual">Manuales</button></div>
  <input id="bibq" placeholder="Buscar marca, código o texto" value="${esc(bibQ)}">
  <div class="row"><button class="btn" data-a="nuevoBib">+ Agregar</button></div><div id="lista">${listaBib()}</div>`; };
function listaBib() {
  const q = bibQ.toLowerCase();
  const l = db.biblioteca.filter(b => b.tipo === bibTipo && (!q || (b.marca + ' ' + b.titulo + ' ' + b.texto).toLowerCase().includes(q))).sort((a, b) => (a.marca + a.titulo).localeCompare(b.marca + b.titulo));
  if (!l.length) return `<div class="empty">${bibTipo === 'error' ? 'Cargá los códigos de error que te encontrás (marca, código y qué hiciste) y los vas a tener a mano.' : 'Guardá acá los links a los manuales de cada marca y modelo.'}</div>`;
  return l.map(b => `<div class="card"><div class="item" data-a="editBib" data-id="${b.id}"><div><b>${esc(b.marca)} · ${esc(b.titulo)}</b><span class="sub" style="white-space:pre-wrap">${esc(b.texto)}</span></div><span>✎</span></div>${b.url ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="${esc(b.url)}">Abrir manual</a>` : ''}</div>`).join('');
}
function formBib(b = {}) {
  return `<label>Tipo</label><select name="tipo"><option value="error" ${b.tipo !== 'manual' ? 'selected' : ''}>Código de error</option><option value="manual" ${b.tipo === 'manual' ? 'selected' : ''}>Manual</option></select>` +
    fld('Marca', 'marca', b.marca) + fld('Código o título del manual *', 'titulo', b.titulo, 'text', 'required') + fld('Descripción / qué hacer', 'texto', b.texto, 'textarea') + fld('Link (opcional)', 'url', b.url, 'url');
}
document.addEventListener('input', e => { if (e.target.id === 'bibq') { bibQ = e.target.value; $('#lista').innerHTML = listaBib(); } });

/* ---------- números del negocio ---------- */
function barras(filas, fmt = v => v) {
  const mx = Math.max(1, ...filas.map(f => f[1]));
  return filas.map(([n, v, extra]) => `<div style="margin:10px 0"><div class="item" style="cursor:default"><span>${esc(n)}</span><b>${fmt(v)}</b></div><div class="bar"><div style="width:${Math.max(3, v / mx * 100)}%"></div></div>${extra ? `<div class="sub">${extra}</div>` : ''}</div>`).join('') || '<div class="empty">Sin datos todavía.</div>';
}
EXTRA.numeros = function vNumeros() {
  const hoy = today(), meses = [];
  for (let i = 5; i >= 0; i--) meses.push(addMonths(hoy.slice(0, 7) + '-01', -i).slice(0, 7));
  const hechos = db.trabajos.filter(t => t.estado === 'terminado');
  const mesFilas = meses.map(m => [new Date(m + '-15T12:00:00').toLocaleDateString('es-AR', { month: 'short', year: '2-digit' }), hechos.filter(t => t.fecha.slice(0, 7) === m).length]);
  const porTipo = {}; hechos.forEach(t => { porTipo[t.tipo] = (porTipo[t.tipo] || 0) + 1; });
  const pres = db.presupuestos.filter(p => p.estado !== 'borrador'), acept = pres.filter(p => p.estado === 'aceptado');
  const tasa = pres.length ? Math.round(acept.length / pres.length * 100) : 0;
  const porOrigen = {}; db.clientes.forEach(c => { const o = c.origen || 'Sin dato'; porOrigen[o] = (porOrigen[o] || 0) + 1; });
  const mejores = db.clientes.map(c => [c.nombre, db.trabajos.filter(t => t.clienteId === c.id && t.estado === 'terminado').length]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const un = v => v + (v === 1 ? ' trabajo' : ' trabajos');
  return `<button class="back" data-go="mas">‹ Más</button><h1>Números del negocio</h1>
  <h2>Trabajos terminados por mes</h2><div class="card">${barras(mesFilas, un)}</div>
  <h2>Presupuestos</h2><div class="card"><div class="grid"><div class="stat"><small>Aceptados</small><strong>${tasa}%</strong></div><div class="stat"><small>Enviados</small><strong>${pres.length}</strong><small>${acept.length} aceptados</small></div></div></div>
  <h2>Trabajos por tipo</h2><div class="card">${barras(Object.entries(porTipo).sort((a, b) => b[1] - a[1]), un)}</div>
  <h2>De dónde llegan los clientes</h2><div class="card">${barras(Object.entries(porOrigen).sort((a, b) => b[1] - a[1]), v => v + (v === 1 ? ' cliente' : ' clientes'))}</div>
  <h2>Clientes con más trabajos</h2><div class="card">${barras(mejores, un)}</div>`;
};

/* ---------- Más ---------- */
function vMas() {
  const it = (go, t, s) => `<div class="card item" data-go="${go}"><div><b>${t}</b><span class="sub">${s}</span></div><span>›</span></div>`;
  return `<h1>Más</h1>
  ${it('numeros', '📊 Números del negocio', 'Trabajos, presupuestos aceptados y de dónde llegan los clientes')}
  ${it('stock', '📦 Stock y compras', 'Materiales y lista de compras según trabajos aceptados')}
  ${it('mensajes', '📣 Mensajes a clientes', 'Mantenimiento, reseñas y promociones por WhatsApp')}
  ${it('calc', '🧮 Calculadoras', 'Frigorías, consumo, cable y térmica')}
  ${it('biblioteca', '📚 Biblioteca técnica', 'Códigos de error y manuales')}
  ${it('precios', '💲 Precios y materiales', 'Tu lista de precios y actualización por %')}
  ${it('ajustes', '⚙️ Ajustes', 'Cuenta, tamaño de letra, logo y backup')}
  ${fsCard()}${syncBadge()}<div class="sub" style="margin-top:12px">Versión 14 · <a href="#" data-a="actualizar" style="color:var(--ink);font-weight:700">Actualizar app</a></div>`;
}

/* ---------- acciones ---------- */
Object.assign(B, {
  garantia: el => {
    const [c, e] = eqDe(el); if (!e) return;
    modal('Certificado de garantía', fld('Meses de garantía', 'm', db.config.garantiaMeses, 'number', 'required') + fld('Fecha de instalación', 'f', e.fecha || today(), 'date', 'required') + fld('Condiciones', 'txt', GARANTIA_TXT, 'textarea', 'style="min-height:160px"'), f => {
      const hasta = addMonths(f.f, num(f.m));
      printHtml(`${headPrint()}<h2 style="margin:18px 0 6px">CERTIFICADO DE GARANTÍA</h2>
        <table><tr><td><b>Cliente</b></td><td>${esc(c.nombre)}</td></tr>${c.dir ? `<tr><td><b>Domicilio</b></td><td>${esc(c.dir)}</td></tr>` : ''}
        <tr><td><b>Equipo</b></td><td>${esc(e.marca)} ${esc(e.modelo)} ${e.frig ? '· ' + esc(e.frig) + ' frigorías' : ''}</td></tr>${e.serie ? `<tr><td><b>N° de serie</b></td><td>${esc(e.serie)}</td></tr>` : ''}
        <tr><td><b>Fecha de instalación</b></td><td>${fdate(f.f)}</td></tr><tr><td><b>Garantía</b></td><td>${esc(f.m)} meses · hasta el ${fdate(hasta)}</td></tr></table>
        <p style="white-space:pre-wrap;font-size:12px">${esc(f.txt)}</p><p style="margin-top:50px">______________________<br>${esc(db.config.negocio)}</p>`, 'Garantía - ' + c.nombre);
    }, 'Generar PDF');
  },
  qrEquipo: el => {
    const [c, e] = eqDe(el); if (!e) return;
    const url = location.href.split('#')[0] + '#eq=' + c.id + '.' + e.id;
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    const src = q.createDataURL(6, 8);
    const m = sheet(`<h3>QR del equipo</h3><div style="text-align:center"><img src="${src}" alt="QR" style="width:220px;height:220px;image-rendering:pixelated;background:#fff"><div><b>${esc(e.marca)} ${esc(e.modelo)}</b></div><div class="sub">${esc(c.nombre)}</div></div>
      <p class="sub">Pegalo en el equipo. Al escanearlo con tu celular se abre la app en la ficha de este cliente, con todo su historial. (Solo abre en celulares que tengan tus datos.)</p>
      <div class="row"><button class="btn" id="qp">🖨️ Imprimir etiqueta</button></div>`);
    m.querySelector('#qp').onclick = () => printHtml(`<div style="text-align:center;width:220px"><img src="${src}" style="width:200px;height:200px;image-rendering:pixelated" alt=""><div><b>${esc(db.config.negocio)}</b></div><div style="font-size:12px">${esc(e.marca)} ${esc(e.modelo)}</div></div>`, 'QR equipo');
  },
  msgTpl: (el, id) => { msgTxt = MSG[id](db.config.negocio); render(); },
  msgFiltro: (el, id) => { msgFiltro = id; render(); },
  nuevoStock: () => modal('Nuevo material', formStock(), f => { db.stock.push({ id: uid(), nombre: f.nombre.trim(), unidad: f.unidad, cant: num(f.cant), min: num(f.min) }); save(); render(); }),
  editStock: (el, id) => {
    const s = db.stock.find(x => x.id === id);
    modal('Editar material', formStock(s) + `<label><input type="checkbox" name="borrar" style="width:auto"> Eliminar</label>`, f => {
      if (f.borrar) db.stock = db.stock.filter(x => x.id !== id); else Object.assign(s, { nombre: f.nombre.trim(), unidad: f.unidad, cant: num(f.cant), min: num(f.min) });
      save(); render();
    });
  },
  stockAj: (el, id) => { const s = db.stock.find(x => x.id === id); s.cant = Math.max(0, num(s.cant) + Number(el.dataset.d)); save(); render(); },
  bibTipo: (el, id) => { bibTipo = id; render(); },
  nuevoBib: () => modal('Agregar a la biblioteca', formBib({ tipo: bibTipo }), f => { db.biblioteca.push({ id: uid(), ...f }); bibTipo = f.tipo; save(); render(); }),
  editBib: (el, id) => {
    const b = db.biblioteca.find(x => x.id === id);
    modal('Editar', formBib(b) + `<label><input type="checkbox" name="borrar" style="width:auto"> Eliminar</label>`, f => {
      if (f.borrar) db.biblioteca = db.biblioteca.filter(x => x.id !== id); else Object.assign(b, f);
      save(); render();
    });
  }
});
function handleHash() {
  const m = /^#eq=([^.]+)\.(.+)$/.exec(location.hash);
  if (!m) return;
  if (cliente(m[1])) go('cliente', m[1]); else toast('No encontré ese equipo en este celular');
  history.replaceState(null, '', location.pathname + location.search);
}

document.addEventListener('submit', e => { if (['cf', 'cc', 'cp'].includes(e.target.id)) e.preventDefault(); });
