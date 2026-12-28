{
const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
const h = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }), n = v => nf.format(v), pc = v => (v * 100).toFixed(1) + '%';
const uid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const lee = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
let yo = null, token = '', base = null, cola = lee('cola', []), malos = lee('malos', []);
let vista = 'vivo', linea = lee('linea', null), desfase = 0, enLinea = false, enviando = false, hist = [], fil = lee('filtro', { p: '30', linea: '' });
const ahora = () => Date.now() + desfase;
const mia = () => cola.filter(o => o.uid === yo?.id);
const nom = (k, id) => base.cfg[k].find(x => x.id === id)?.nombre ?? id;
const ctx = () => ({ cfg: base.cfg, nombre: yo.nombre, supervisor: yo.rol === 'supervisor', ahora: ahora() });
const dur = ms => { const s = Math.max(0, Math.floor(ms / 1000)), p = x => String(x).padStart(2, '0'); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60); };

async function api(metodo, ruta, cuerpo) {
  let r;
  try { r = await fetch('/api/' + ruta, { method: metodo, headers: { ...(cuerpo && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) }, body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout?.(15000) }); }
  catch { throw Object.assign(new Error('Sin conexión con el servidor'), { red: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Error del servidor'), { codigo: r.status, red: r.status >= 500 });
  return j;
}
let tAviso;
function aviso(m, accion, fn) {
  const a = $('#aviso'); a.innerHTML = `<span>${h(m)}</span>${accion ? `<button>${h(accion)}</button>` : ''}`; a.className = 'ver';
  if (fn) a.querySelector('button').onclick = () => { a.className = ''; fn(); };
  clearTimeout(tAviso); tAviso = setTimeout(() => a.className = '', 5000);
}

// --- Turnos abiertos = lo que confirmó el servidor + lo pendiente en este celular ---
function abiertos() {
  const m = new Map((base?.abiertos || []).map(s => [s.id, s]));
  for (const o of mia()) try { m.set(o.turnoId, OEE.aplicar(m.get(o.turnoId), o, ctx())); } catch {}
  return [...m.values()].filter(s => !s.fin);
}
const deLinea = id => abiertos().find(s => s.linea === id);

function registrar(turnoId, tipo, datos = {}) {
  const op = { id: uid(), turnoId, tipo, ts: ahora(), uid: yo.id, ...datos };
  const actual = abiertos().find(s => s.id === turnoId) || hist.find(s => s.id === turnoId);
  OEE.aplicar(actual, op, ctx()); // valida antes de guardar; lanza error si no procede
  cola.push(op);
  if (!pon('cola', cola)) aviso('Este celular no puede guardar datos sin conexión. No cierres la app hasta que se envíe');
  pintar(); return { op, envio: enviar() };
}
async function enviar() {
  if (enviando || !yo) return;
  enviando = true;
  try {
    let op;
    while ((op = mia()[0])) {
      envios++; let nuevo;
      try { nuevo = await api('POST', 'registro', op); }
      catch (e) {
        if (e.red || e.codigo === 429) { enLinea = false; break; }
        if (e.codigo === 401) { aviso('Tu sesión venció. Ingresa otra vez para enviar lo pendiente'); bloquear(); break; }
        malos.push({ ...op, error: e.message }); pon('malos', malos); aviso('No se aceptó un registro: ' + e.message);
      }
      if (nuevo) recibir(nuevo);
      cola = cola.filter(o => o.id !== op.id); pon('cola', cola);
    }
  } finally { enviando = false; pintar(); }
}
// Consulta periódica: el tablero cada 5 s (10 s sin turno abierto) y los operarios cada 20 s
let envios = 0, reloj, pedido = 0;
const recibir = e => { base = e; desfase = e.ahora - Date.now(); enLinea = true; };
async function conectar() {
  clearTimeout(reloj); if (!yo || document.hidden) return;
  const n = envios, id = ++pedido;
  try { const e = await api('GET', 'estado'); if (id !== pedido) return; if (n === envios && !enviando) { recibir(e); pintar(); } else enLinea = true; if (cola.length) enviar(); }
  catch (e) { if (id !== pedido) return; enLinea = false; if (e.codigo === 401) { return bloquear(); } pintarCab(); }
  reloj = setTimeout(conectar, !enLinea ? 8000 : yo.rol !== 'supervisor' ? 20000 : base?.abiertos.length ? 5000 : 10000);
}
addEventListener('online', () => conectar());
// Se pide el PIN cada vez que se abre la app, también si vuelve tras 2 minutos en segundo plano
let oculta = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { oculta = Date.now(); return; }
  if (yo && Date.now() - oculta > 120000) { api('POST', 'salir', {}).catch(() => {}); bloquear(); } else conectar();
});
function bloquear() {
  clearTimeout(reloj); pedido++; yo = null; token = ''; base = null; hist = []; usuarios = []; ultimosT = []; claveT = ''; entrada = ''; vista = 'vivo';
  if (dlg.open) dlg.close(); dlg.innerHTML = ''; $('#tip').hidden = true; pintar();
}

// --- Piezas ---
const metas = () => ({ oee: base.cfg.meta, D: 90, R: 95, C: 99, ...base.cfg.metas });
// Zonas: verde desde la meta; amarillo hasta 2.5 veces la distancia al 100%; rojo debajo
const corte = m => Math.max(0, 1 - (1 - m / 100) * 2.5);
const nivel = (v, m) => v >= m / 100 ? ['En meta', 'v'] : v >= corte(m) ? ['Cerca', 'a'] : ['Bajo', 'r'];
function tacho(t, v, meta, min = 0) {
  const e = x => Math.min(1, Math.max(0, (x - min) / (1 - min)));
  const p = (x, r) => { const a = Math.PI * (1 - Math.min(1, Math.max(0, x))); return `${(100 + r * Math.cos(a)).toFixed(1)} ${(100 - r * Math.sin(a)).toFixed(1)}`; };
  const arco = (a, b, c) => b - a < .012 ? '' : `<path d="M${p(a + (a ? .006 : 0), 80)}A80 80 0 0 1 ${p(b - (b < 1 ? .006 : 0), 80)}" fill="none" stroke="var(--${c})" stroke-width="20"/>`;
  const m = e(meta / 100), c = e(corte(meta)), [txt, k] = nivel(v, meta), g = e(v) * 180;
  return `<figure class="tac"><figcaption>${t}</figcaption><svg viewBox="0 0 200 112" role="img" aria-label="${t} ${pc(v)}, meta ${meta}%, ${txt}">${arco(0, c, 'r')}${arco(c, m, 'a')}${arco(m, 1, 'v')}
  <path d="M${p(m, 66)}L${p(m, 97)}" stroke="var(--ink)" stroke-width="2.5"/><path d="M100 95L36 100L100 105Z" fill="var(--ink)" transform="rotate(${g.toFixed(1)} 100 100)"/><circle cx="100" cy="100" r="8" fill="var(--ink)"/></svg>
  <b>${pc(v)}</b><small><i class="pt ${k}"></i>${txt}, meta ${meta}%${min ? `<br>Escala ${min * 100} a 100%` : ''}</small></figure>`;
}
const cuatro = b => { const m = metas(); return `<div class="tacs">${tacho('OEE', b.oee, m.oee)}<div>${tacho('Disponibilidad', b.D, m.D)}${tacho('Rendimiento', b.R, m.R)}${tacho('Calidad', b.C, m.C, m.C > 92 ? .9 : 0)}</div></div>`; };
const ficha = (t, v, d) => `<div><small>${t}</small><b>${v}</b><small>${d}</small></div>`;
const horas = min => min < 60 ? `${n(min)} min` : `${Math.floor(Math.round(min) / 60)} h ${Math.round(min) % 60} min`;
const tipoDe = id => base.cfg.motivos.find(m => m.id === id)?.tipo;
const diaMes = ts => OEE.fecha(ts).slice(8) + '/' + OEE.fecha(ts).slice(5, 7);
// Indicadores que se derivan del mismo registro
function analisis(s, t) {
  const b = OEE.calcular(s, t), porTipo = { programada: 0, rutinaria: 0, no_programada: 0 };
  let fallas = 0; for (const p of s.paros) { const k = tipoDe(p.motivo); porTipo[k] += OEE.minutosParo(p, s, t); if (k === 'no_programada') fallas++; }
  const sale = (b.real + b.merma) / s.vel, prodNeto = Math.min(b.op, b.real / s.vel), lento = Math.max(0, b.op - prodNeto);
  const ult = s.prod.reduce((m, r) => Math.max(m, r.ts), 0), vent = Math.min(60, b.disp);
  const u60 = s.prod.reduce((a, r) => a + (r.ts > t - 3600000 ? r.u : 0), 0);
  return { ...b, porTipo, fallas, prodNeto, lento, ult, r60: vent > 0 ? u60 / vent : 0, prom: b.op > 0 ? (b.real + b.merma) / b.op : 0, sale, mttr: fallas ? porTipo.no_programada / fallas : 0, mtbf: fallas ? b.op / fallas : 0, brecha: b.std - b.real - b.merma, ph: b.disp > 0 ? b.real / s.personas / (b.disp / 60) : 0 };
}
const activoDe = s => s.paros.find(p => p.min == null && !p.fin);
const crono = ts => `<span class="t" data-desde="${ts}">${dur(ahora() - ts)}</span>`;

function pintarCab() {
  const c = $('#cab'); if (!yo || !base) { c.innerHTML = ''; return; }
  const p = cola.length, sup = yo.rol === 'supervisor';
  c.innerHTML = `<b>Indicador OEE DD</b>${sup ? `<nav>${[['vivo', 'En vivo'], ['op', 'Registrar'], ['hist', 'Historial'], ['aj', 'Ajustes']].map(([k, t]) => `<button data-a="ir" data-v="${k}" ${vista === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>` : ''}
  <span class="red ${enLinea && !p ? '' : 'off'}">${enLinea ? (p ? `Enviando ${p}` : 'En línea') : `Sin conexión${p ? `, ${p} por enviar` : ''}`}</span><button data-a="salir" aria-label="Salir de la cuenta de ${h(yo.nombre)}">Salir</button>`;
}
let abajo = false, espera = false;
addEventListener('pointerdown', () => abajo = true, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { abajo = false; if (espera) { espera = false; pintar(); } }, 60), true);
function pintar() {
  if (abajo) { espera = true; return; }
  pintarCab();
  if (!yo) return pintarEntrada();
  if (!base) { app.innerHTML = '<p class="vacio">Conectando…</p>'; return; }
  if (yo.rol !== 'supervisor' || vista === 'op') return pintarOp();
  if (vista === 'vivo') pintarVivo(); // Historial y Ajustes se pintan solo al entrar
}

// --- Entrada ---
let configurado = true, entrada = '';
function pintarEntrada() {
  const clave = configurado ? 'e' : 'c'; if (entrada === clave && $('#fEntrar')) return; entrada = clave;
  app.innerHTML = `<div class="portada"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="36" fill="none" stroke="#eebb8b" stroke-width="44"/><path d="M60 7c14-3 24 6 35 14 12 9 19 24 17 40-1 15-9 27-21 37-10 9-20 15-33 13-15-1-27-7-36-19C12 81 6 71 8 57c2-15 8-27 20-36 10-8 19-12 32-14Z" fill="#da1884"/><circle cx="60" cy="60" r="15" style="fill:var(--bg)"/><g stroke-width="4" stroke-linecap="round">${[['#fff', 30, 40, 25], ['#ff671f', 52, 22, 100], ['#fff', 82, 32, 60], ['#ff671f', 96, 58, 10], ['#fff', 86, 84, 130], ['#ff671f', 58, 96, 40], ['#fff', 32, 82, 80], ['#ff671f', 22, 60, 120]].map(([c, x, y, r]) => `<path d="M-4 0h8" stroke="${c}" transform="translate(${x} ${y}) rotate(${r})"/>`).join('')}</g></svg>
  <h1>Indicador OEE DD</h1><form id="fEntrar" data-f="${configurado ? 'entrar' : 'configurar'}">
  ${configurado ? '' : '<p>Crea la cuenta del supervisor. Usa el código inicial que recibiste al publicar la app.</p><label>Código<input id="codigo" name="codigo" inputmode="numeric" required autocomplete="off"></label><label>Tu nombre<input id="nombre" name="nombre" required maxlength="60"></label>'}
  <label>Usuario<input id="usuario" name="usuario" required autocapitalize="none" autocomplete="username" value="${h(lee('usuario', ''))}"></label>
  <label>PIN${configurado ? '' : ' (6 números o más)'}<input id="pin" name="pin" type="password" inputmode="numeric" required autocomplete="off"></label>
  ${cola.length ? `<p class="alerta">Este celular tiene ${cola.length} registro(s) por enviar. Se enviarán cuando ingrese el mismo usuario que los hizo.</p>` : ''}<p class="err" role="alert"></p><button class="pri gran">${configurado ? 'Ingresar' : 'Crear cuenta'}</button></form></div>`;
}

// --- Operario ---
function pintarOp() {
  const ls = base.cfg.lineas.filter(l => l.activo);
  if (!ls.some(l => l.id === linea)) linea = ls[0]?.id;
  const s = deLinea(linea), t = ahora(), ultimo = base.ultimos.find(u => u.linea === linea);
  let x = `<div class="op">${ls.length < 2 ? `<h2>${h(nom('lineas', linea))}</h2>` : `<div class="lin">${ls.map(l => `<button data-a="linea" data-v="${h(l.id)}" aria-pressed="${l.id === linea}">${h(l.nombre)}</button>`).join('')}</div>`}`;
  const mm = malos.filter(m => m.uid === yo.id);
  if (mm.length) x += `<div class="paro"><b>${mm.length} registro(s) no se aceptaron. Avisa al supervisor.</b>${mm.slice(-5).map(m => `<span>${OEE.hora(m.ts)} ${h({ prod: 'Producción', merma: 'Merma', inicio: 'Inicio de turno', cierre: 'Cierre' }[m.tipo] || 'Parada o corrección')} ${h(m.u || m.min || '')}: ${h(m.error)}</span>`).join('')}<button data-a="visto">Ya avisé, quitar</button></div>`;
  if (!s) x += `<div><h1>Sin turno abierto</h1><p style="margin:8px 0 18px">Abre el turno para empezar a registrar.</p><button class="pri gran" data-a="abrir">Iniciar turno</button></div>${ultimo ? `<div><h2 style="margin-bottom:10px">Último turno: ${h(ultimo.turno)}, ${diaMes(ultimo.inicio)}</h2><div class="card">${cuatro(OEE.calcular(ultimo, ultimo.fin))}</div></div><div class="fichas">${ficha('Producción', n(OEE.calcular(ultimo, ultimo.fin).real), 'unidades')}${ficha('Merma', n(OEE.calcular(ultimo, ultimo.fin).merma), 'unidades')}${ficha('Paradas', horas(OEE.calcular(ultimo, ultimo.fin).paro), `${ultimo.paros.length} registradas`)}</div>` : ''}`;
  else {
    const a = analisis(s, t), b = a, p = activoDe(s), ids = new Set(cola.map(o => o.id));
    x += `<div class="card opr">${tacho('OEE del turno', b.oee, metas().oee)}<div class="fichas">${ficha('Producción', n(b.real), `de ${n(b.std)} estándar`)}${ficha('Última hora', n(a.r60 * Math.min(60, b.disp)), `de ${n(s.vel * Math.min(60, b.disp))} und`)}${ficha('Merma', n(b.merma), 'unidades')}${ficha('Paradas', horas(b.paro), `${s.paros.length} registradas`)}</div></div><small>${h(s.turno)}, ${h(nom('productos', s.producto))}, desde las ${OEE.hora(s.inicio)}</small>`;
    if (p) x += `<div class="paro"><h2>Línea parada: ${h(nom('motivos', p.motivo))}</h2>${crono(p.ini)}<button class="gran" data-a="reanudar" data-v="${p.id}">Reanudar línea</button></div>`;
    x += `<div><h2 style="margin-bottom:10px">Sumar producción</h2><div class="carros">${base.cfg.cantidades.map(c => `<button data-a="sumar" data-v="${c}">+${c}</button>`).join('')}</div></div>
    <div class="dos"><button class="gran" data-a="cantidad" data-v="prod">Otra cantidad</button><button class="gran" data-a="cantidad" data-v="merma">Merma</button></div>
    <button class="pri gran" data-a="parada">Registrar parada</button>`;
    const reg = [...s.prod.map(r => [r.ts, `+${n(r.u)} und`, r]), ...s.merma.map(r => [r.ts, `Merma ${n(r.u)} und`, r]), ...s.paros.map(r => [r.ts || r.ini, `${nom('motivos', r.motivo)}, ${r.min == null && !r.fin ? 'en curso' : n(OEE.minutosParo(r, s, t)) + ' min'}`, r])].sort((a, c) => c[0] - a[0]);
    x += `<div><h2>Últimos registros</h2><ul class="lista">${reg.slice(0, verTodo ? 999 : 8).map(([ts, d, r]) => `<li><time>${OEE.hora(ts)}</time><span>${h(d)}<br><small>${h(r.por)}${ids.has(r.id) ? ', por enviar' : ''}</small></span><button class="men pel" data-a="borrar" data-v="${h(r.id)}" data-t="${h(d)}">Borrar</button></li>`).join('') || '<li>Todavía no hay registros en este turno.</li>'}</ul>${reg.length > 8 ? `<button data-a="todo">${verTodo ? 'Ver menos' : `Ver los ${reg.length}`}</button>` : ''}</div>
    <button class="gran" data-a="cerrar">Cerrar turno</button>`;
  }
  app.innerHTML = x + '</div>';
}
let verTodo = false;

const abrirDlg = x => { dlg.innerHTML = x; if (!dlg.open) dlg.showModal(); };
const pie = (t, c = 'pri') => `<p class="err" role="alert"></p><div class="dos"><button type="button" data-a="cancelar">Cancelar</button><button class="${c}">${t}</button></div>`;
const ops = (a, v) => a.map(x => `<option value="${h(x.id)}" ${x.id === v ? 'selected' : ''}>${h(x.nombre)}</option>`).join('');
const opt = v => base.cfg.turnos.concat(base.cfg.turnos.includes(v) || !v ? [] : [v]).map(t => `<option ${t === v ? 'selected' : ''}>${h(t)}</option>`).join('');
// Hora escrita -> el momento pasado más reciente con esa hora
function deHora(hm) { let t = OEE.deLocal(OEE.fecha(ahora()) + 'T' + hm); if (t > ahora() + 90000) t -= 86400000; return t; }

// --- Tablero en vivo ---
let ultimosT = [], claveT = '';
async function traerUltimos() {
  const k = base.ultimos.map(s => s.id + s.fin + s.prod.length + s.merma.length + s.paros.length).join(); if (k === claveT || yo?.rol !== 'supervisor') return;
  claveT = k;
  try { ultimosT = await api('GET', 'turnos?desde=' + OEE.fecha(ahora() - 60 * 86400000)); if (vista === 'vivo') pintar(); } catch { setTimeout(() => claveT = '', 15000); }
}
function pintarVivo() {
  const t = ahora(), ls = base.cfg.lineas.filter(l => l.activo), ab = abiertos(); traerUltimos(); $('#tip').hidden = true;
  const graf = [];
  app.innerHTML = ls.map((l, i) => {
    const vivo = ab.find(x => x.linea === l.id), s = vivo || base.ultimos.find(x => x.linea === l.id);
    if (!s) return `<section class="lv"><div class="est"><h1>${h(l.nombre)}</h1><span class="chip">Sin turno abierto</span></div><p class="vacio">Cuando un operario inicie el turno, aquí verás su OEE al instante.</p></section>`;
    const f = s.fin || t, a = analisis(s, f), p = vivo && activoDe(s), m = metas(), avisos = [];
    const sinReg = vivo && !p && (t - (a.ult || s.inicio)) / 60000;
    if (sinReg > 60) avisos.push(`Hace ${horas(sinReg)} que no registran producción.`);
    if (a.R > 1.02) avisos.push(`Rendimiento de ${pc(a.R)}: se produjo más que el estándar de ${n(s.vel)} und/min. Revisa la velocidad estándar, las horas del turno o las cantidades.`);
    if (a.disp > 30 && nivel(a.oee, m.oee)[1] === 'r') { const c = [['disponibilidad', a.D / m.D], ['rendimiento', a.R / m.R], ['calidad', a.C / m.C]].sort((x, y) => x[1] - y[1])[0][0]; avisos.push(`El OEE está bajo. Lo que más lo aleja de la meta es ${c}.`); }
    const h0 = Math.floor(s.inicio / 3600000), h1 = Math.floor((f - 1) / 3600000), hs = [];
    for (let k = Math.max(h0, h1 - 11); k <= h1; k++) hs.push([OEE.hora(k * 3600000).slice(0, 2), s.prod.reduce((q, r) => q + (Math.min(Math.floor(r.ts / 3600000), h1) === k ? r.u : 0), 0)]);
    const est = s.vel * 60, mx = Math.max(est, ...hs.map(x => x[1])) * 1.08, pm = parosPor([s], f), ut = ultimosT.filter(x => x.linea === l.id).slice(-8);
    const tiempo = [['Produciendo', a.prodNeto, 's1'], ['Paradas programadas y rutinarias', a.porTipo.programada + a.porTipo.rutinaria, 's2'], ['Ritmo lento y merma', a.lento, 's3'], ['Paradas no programadas', a.porTipo.no_programada, 's4']], tot = tiempo.reduce((q, x) => q + x[1], 0) || 1;
    const act = [...s.prod.map(r => [r.ts, `+${n(r.u)} und`, r.por]), ...s.merma.map(r => [r.ts, `Merma ${n(r.u)} und`, r.por]), ...s.paros.map(r => [r.ts || r.ini, `Parada: ${nom('motivos', r.motivo)}`, r.por])].sort((x, y) => y[0] - x[0]).slice(0, 6);
    graf.push([`ac${i}`, s, a, f]);
    return `<section class="lv"><div class="est"><h1>${h(l.nombre)}</h1><span class="chip ${p ? 'mal' : vivo ? 'ok' : ''}">${p ? 'Parada' : vivo ? 'Produciendo' : 'Sin turno abierto'}</span>
    <small>${vivo ? '' : 'Último turno cerrado: '}${h(s.turno)}, ${diaMes(s.inicio)}, ${OEE.hora(s.inicio)}${s.fin ? ' a ' + OEE.hora(s.fin) : ''}, ${horas(a.disp)}, ${s.personas} pers.</small></div>
    ${p ? `<div class="paro c"><span>Parada: ${h(nom('motivos', p.motivo))}</span>${crono(p.ini)}</div>` : ''}${avisos.map(x => `<p class="alerta">${h(x)}</p>`).join('')}
    <div class="tab"><div class="card ancho">${cuatro(a)}</div>
    <div class="fichas ancho">${ficha('Producción', n(a.real), `de ${n(a.std)} und estándar`)}${vivo ? ficha('Ritmo última hora', a.r60.toFixed(1), `und/min, estándar ${n(s.vel)}`) : ficha('Ritmo promedio', a.prom.toFixed(1), `und/min, estándar ${n(s.vel)}`)}${ficha(a.brecha >= 0 ? 'Faltan al estándar' : 'Sobre el estándar', n(Math.abs(a.brecha)), 'unidades')}${ficha('Merma', pc(1 - (a.C || 1)), `${n(a.merma)} und`)}${ficha('Paradas', horas(a.paro), `${s.paros.length} registradas`)}${ficha('Fallas', n(a.fallas), a.fallas ? `${n(a.mttr)} min cada una (MTTR)` : 'sin paradas no programadas')}${ficha('Entre fallas', a.fallas ? horas(a.mtbf) : 'Sin fallas', a.fallas ? 'promedio (MTBF)' : 'en este turno')}${ficha('Por persona', n(a.ph), 'und por hora')}</div>
    <div class="card"><h2>Producción acumulada</h2><div class="ley"><span><i style="background:var(--l1)"></i>Real</span><span><i class="ra"></i>Estándar</span></div><svg class="ac" id="ac${i}" role="img" aria-label="Producción acumulada ${n(a.real)} de ${n(a.std)} unidades estándar"></svg></div>
    <div class="card"><h2>Unidades por hora</h2><div class="horas"><span class="ref" style="bottom:${est / mx * 100}%">Estándar ${n(est)}</span>${hs.map(([q, v]) => `<div data-tip="${q}:00, ${n(v)} und" tabindex="0"><i style="height:${v / mx * 100}%"></i></div>`).join('')}</div><div class="ejes">${hs.map(x => `<span>${x[0]}</span>`).join('')}</div></div>
    <div class="card"><h2>En qué se fue el tiempo</h2><div class="pila">${tiempo.filter(x => x[1] > 0).map(([q, v, c]) => `<i style="flex:${v} 0 0;background:var(--${c})" data-tip="${q}: ${n(v)} min" tabindex="0"></i>`).join('')}</div><ul class="des">${tiempo.map(([q, v, c]) => `<li><i style="background:var(--${c})"></i><span>${q}</span><b>${n(v)} min</b><small>${Math.round(v / tot * 100)}%</small></li>`).join('')}</ul></div>
    <div class="card"><h2>Paradas por motivo</h2><div class="par">${pm.slice(0, 6).map(x => filaParo(x, pm[0].min)).join('') || '<p class="s">Sin paradas registradas.</p>'}</div></div>
    ${ut.length ? `<div class="card"><h2>OEE de los últimos turnos</h2>${columnas(ut.map(x => [diaMes(x.inicio), OEE.calcular(x, x.fin).oee, `${x.turno} ${diaMes(x.inicio)}`]))}</div>` : ''}
    <div class="card"><h2>Últimos registros</h2><ul class="lista">${act.map(([ts, d, q]) => `<li><time>${OEE.hora(ts)}</time><span>${h(d)}</span><small>${h(q)}</small></li>`).join('') || '<li>Todavía no hay registros.</li>'}</ul></div></div></section>`;
  }).join('');
  for (const g of graf) acumulado(...g);
}
function columnas(d) {
  const m = metas().oee, top = Math.max(1, ...d.map(x => x[1])) * 1.12;
  return `<div class="cols"><span class="ref" style="bottom:${m / top}%">Meta ${m}%</span>${d.map(([e, v, q]) => `<div data-tip="${h(q)}: ${pc(v)}, ${nivel(v, m)[0].toLowerCase()}" tabindex="0"><b>${Math.round(v * 100)}</b><i class="${nivel(v, m)[1]}" style="height:${v / top * 100}%"></i></div>`).join('')}</div><div class="ejes">${d.map(x => `<span>${h(x[0])}</span>`).join('')}</div>`;
}
function acumulado(id, s, a, f) {
  const svg = $('#' + id), W = svg.clientWidth, H = 170, top = Math.max(a.std, a.real, 1), x = ts => 44 + (Math.min(Math.max(ts, s.inicio), f) - s.inicio) / Math.max(1, f - s.inicio) * (W - 54), y = v => 10 + (1 - v / top) * (H - 34);
  let q = 0, d = `M${x(s.inicio)} ${y(0)}`; for (const r of [...s.prod].sort((m, k) => m.ts - k.ts)) { d += `H${x(r.ts)}`; q += r.u; d += `V${y(q)}`; } d += `H${x(f)}`;
  const k = v => v >= 10000 ? Math.round(v / 1000) + 'K' : n(v);
  svg.innerHTML = [0, .5, 1].map(v => `<path d="M44 ${y(top * v)}H${W - 10}" stroke="var(--lin)"/><text x="38" y="${y(top * v) + 4}" text-anchor="end">${k(top * v)}</text>`).join('') + `<path d="${d}V${y(0)}Z" fill="var(--l1)" opacity=".12"/><path d="M${x(s.inicio)} ${y(0)}L${x(f)} ${y(a.std)}" stroke="var(--sua)" stroke-width="1.5" stroke-dasharray="6 4"/><path d="${d}" fill="none" stroke="var(--l1)" stroke-width="2"/><circle cx="${x(f)}" cy="${y(q)}" r="4.5" fill="var(--l1)" stroke="var(--sup)" stroke-width="2"/><text x="44" y="${H - 6}">${OEE.hora(s.inicio)}</text><text x="${W - 10}" y="${H - 6}" text-anchor="end">${OEE.hora(f)}</text>`;
}
function parosPor(ts, t) {
  const m = {}; for (const s of ts) for (const p of s.paros) m[p.motivo] = (m[p.motivo] || 0) + OEE.minutosParo(p, s, t);
  return Object.entries(m).map(([id, min]) => ({ id, min })).sort((a, b) => b.min - a.min);
}
const filaParo = (x, mx) => { const m = base.cfg.motivos.find(y => y.id === x.id); return `<div><span>${h(m?.nombre ?? x.id)} <small>${({ programada: 'programada', rutinaria: 'rutinaria', no_programada: 'no programada' })[m?.tipo] || ''}</small></span><b>${n(x.min)} min</b><span class="bar"><i style="width:${x.min / (mx || 1) * 100}%"></i></span></div>`; };

// --- Historial ---
function fechas() {
  const hoy = OEE.fecha(ahora()), r = d => OEE.fecha(ahora() - d * 86400000);
  return { hoy: [hoy, hoy], 7: [r(6), hoy], 30: [r(29), hoy], todo: ['', ''], x: [fil.desde || '', fil.hasta || ''] }[fil.p];
}
const consulta = () => { const [d, a] = fechas(), q = new URLSearchParams(); if (d) q.set('desde', d); if (a) q.set('hasta', a); if (fil.linea && base.cfg.lineas.length > 1) q.set('linea', fil.linea); return q; };
async function pintarHist() {
  const [d, a] = fechas();
  app.innerHTML = `<div class="cab2"><h1>Historial</h1><button class="pri" data-a="excel">Descargar Excel</button></div>
  <div class="pre">${[['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['todo', 'Todo']].map(([k, t]) => `<button data-a="per" data-v="${k}" aria-pressed="${fil.p === k}">${t}</button>`).join('')}</div>
  <div class="fil"><label>Desde<input type="date" id="desde" value="${h(d)}"></label><label>Hasta<input type="date" id="hasta" value="${h(a)}"></label><label ${base.cfg.lineas.length < 2 ? 'hidden' : ''}>Línea<select id="flinea"><option value="">Todas</option>${ops(base.cfg.lineas, fil.linea)}</select></label></div><div id="res"><p class="vacio">Cargando…</p></div>`;
  try { hist = await api('GET', 'turnos?' + consulta()); } catch (e) { if ($('#res')) $('#res').innerHTML = `<p class="vacio">${h(e.message)}</p>`; return; }
  const res = $('#res'); if (!res) return;
  if (!hist.length) { res.innerHTML = '<div class="vacio"><p style="margin-bottom:12px">No hay turnos cerrados en este periodo.</p><button data-a="per" data-v="todo">Ver todo el historial</button></div>'; return; }
  const T = OEE.total(hist, 0), pp = parosPor(hist, 0).slice(0, 10);
  const pt = [...new Set(hist.map(s => s.turno))].map(k => { const g = hist.filter(s => s.turno === k); return [k, OEE.total(g, 0).oee, `${k}, ${g.length} turno(s)`]; });
  const pd = [...new Set(hist.map(s => OEE.fecha(s.inicio)))].sort().slice(-12).map(d => [d.slice(8) + '/' + d.slice(5, 7), hist.reduce((q, s) => q + (OEE.fecha(s.inicio) === d ? s.prod.reduce((w, r) => w + r.u, 0) : 0), 0)]), mp = Math.max(1, ...pd.map(x => x[1]));
  res.innerHTML = `<div class="card" style="margin:16px 0 12px">${cuatro(T)}</div>
  <div class="fichas" style="margin-bottom:24px">${ficha('Producción', n(T.real), 'unidades')}${ficha('Merma', n(T.merma), pc(1 - (T.C || 1)) + ' del total')}${ficha('Paradas', horas(T.paro), `en ${hist.length} turno(s)`)}${ficha('Promedio', n(T.real / hist.length), 'und por turno')}</div>
  <div class="gra"><section><h2>OEE por turno</h2>${columnas(pt)}</section><section><h2>Unidades por día</h2><div class="horas">${pd.map(([q, v]) => `<div data-tip="${q}: ${n(v)} und" tabindex="0"><i style="height:${v / mp * 100}%"></i></div>`).join('')}</div><div class="ejes">${pd.map(x => `<span>${x[0]}</span>`).join('')}</div></section></div>
  <div class="gra"><section><h2>OEE por día</h2><div class="ley" id="ley" ${base.cfg.lineas.length < 2 ? 'hidden' : ''}></div><svg id="tend" role="img" aria-label="OEE por día y línea; los valores están en la tabla de turnos"></svg></section>
  <section><h2>Minutos perdidos por motivo</h2><div class="par">${pp.map(x => filaParo(x, pp[0].min)).join('') || '<p>Sin paradas registradas.</p>'}</div></section></div>
  <h2>Turnos</h2><div class="scroll"><table class="stack"><thead><tr><th>Fecha</th><th>Línea</th><th>Turno</th><th class="n">Unidades</th><th class="n">Merma</th><th class="n">Paradas</th><th class="n">Disp.</th><th class="n">Rend.</th><th class="n">Calidad</th><th class="n">OEE</th><th></th></tr></thead><tbody>${hist.slice().reverse().map(s => { const b = OEE.calcular(s, s.fin);
    return `<tr>${[['Fecha', OEE.fecha(s.inicio).split('-').reverse().join('/')], ['Línea', nom('lineas', s.linea)], ['Turno', s.turno]].map(([l, v]) => `<td data-l="${l}">${h(v)}</td>`).join('')}${[['Unidades', n(b.real)], ['Merma', n(b.merma)], ['Paradas', n(b.paro) + ' min'], ['Disp.', pc(b.D)], ['Rend.', pc(b.R)], ['Calidad', pc(b.C)], ['OEE', pc(b.oee)]].map(([l, v]) => `<td class="n" data-l="${l}">${v}</td>`).join('')}<td><button class="men" data-a="corregir" data-v="${h(s.id)}">Corregir</button></td></tr>`; }).join('')}</tbody></table></div>`;
  tendencia();
}
const color = id => { const i = base.cfg.lineas.findIndex(l => l.id === id); return `var(--l${Math.min(i + 1, 3)})`; };
function tendencia() {
  const svg = $('#tend'); if (!svg) return;
  const W = svg.clientWidth, H = 260, dias = [...new Set(hist.map(s => OEE.fecha(s.inicio)))].sort(), ls = base.cfg.lineas.filter(l => hist.some(s => s.linea === l.id));
  const dia = d => Date.parse(d) / 86400000, d0 = dia(dias[0]), d1 = dia(dias.at(-1)), x = d => d1 === d0 ? (W + 40) / 2 : 56 + (dia(d) - d0) / (d1 - d0) * (W - 84);
  const vals = ls.map(l => dias.map(d => [d, hist.filter(s => s.linea === l.id && OEE.fecha(s.inicio) === d)]).filter(v => v[1].length).map(([d, s]) => [d, OEE.total(s, 0).oee]));
  const top = Math.max(1, ...vals.flat().map(v => v[1])), y = v => 14 + (1 - v / top) * (H - 46), f = d => d.slice(8) + '/' + d.slice(5, 7), paso = Math.ceil(dias.length / Math.max(2, W / 80));
  let g = [0, .25, .5, .75, 1].map(v => `<path d="M40 ${y(v)}H${W}" stroke="var(--lin)"/><text x="34" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`).join('') + `<path d="M40 ${y(base.cfg.meta / 100)}H${W}" stroke="var(--ink)" stroke-dasharray="5 4"/><text x="${W}" y="${y(base.cfg.meta / 100) - 5}" text-anchor="end">Meta ${base.cfg.meta}%</text>`;
  let ux = -99; dias.forEach((d, i) => { if (i % paso === 0 && x(d) - ux > 46) { ux = x(d); g += `<text x="${ux}" y="${H - 8}" text-anchor="middle">${f(d)}</text>`; } });
  vals.forEach((v, i) => { const c = color(ls[i].id); g += `<path d="${v.map(([d, o], j) => (j ? 'L' : 'M') + x(d) + ' ' + y(o)).join('')}" fill="none" stroke="${c}" stroke-width="2"/>` + v.map(([d, o]) => `<g data-tip="${h(ls[i].nombre)}, ${f(d)}: ${pc(o)}" tabindex="0"><circle cx="${x(d)}" cy="${y(o)}" r="16" fill="transparent"/><circle cx="${x(d)}" cy="${y(o)}" r="5" fill="${c}" stroke="var(--bg)" stroke-width="2"/></g>`).join(''); });
  svg.innerHTML = g; $('#ley').innerHTML = ls.map(l => `<span><i style="background:${color(l.id)}"></i>${h(l.nombre)}</span>`).join('');
}
addEventListener('resize', () => { if (vista === 'hist') tendencia(); else if (yo && base && vista === 'vivo') pintar(); });

function corregir(id) {
  const s = hist.find(x => x.id === id), reg = [...s.prod.map(r => [r, `Producción ${n(r.u)} und`]), ...s.merma.map(r => [r, `Merma ${n(r.u)} und`]), ...s.paros.map(r => [r, `${nom('motivos', r.motivo)} ${n(OEE.minutosParo(r, s, s.fin))} min`])];
  abrirDlg(`<h2 style="margin-bottom:14px">Corregir turno de ${h(nom('lineas', s.linea))}</h2><form data-f="corregir" data-id="${h(id)}"><div class="dos"><label>Turno<select name="turno">${opt(s.turno)}</select></label><label>Producto<select name="producto">${ops(base.cfg.productos, s.producto)}</select></label>
  <label>Inicio<input type="datetime-local" name="inicio" required value="${OEE.local(s.inicio)}"></label><label>Fin<input type="datetime-local" name="fin" required value="${OEE.local(s.fin)}"></label>
  <label>Personas<input name="personas" type="number" min="1" required value="${s.personas}"></label><label>Und/min estándar<input name="vel" type="number" min="0.1" step="any" required value="${s.vel}"></label></div>${pie('Guardar')}</form>
  <h3 style="margin:20px 0 8px">Agregar registro</h3><form data-f="agregar" data-id="${h(id)}"><div class="dos"><label>Tipo<select name="tipo"><option value="prod">Producción (und)</option><option value="merma">Merma (und)</option>${base.cfg.motivos.filter(m => m.activo).map(m => `<option value="${h(m.id)}">${h(m.nombre)} (min)</option>`).join('')}</select></label><label>Cantidad<input name="v" type="number" min="1" required></label></div><p class="err" role="alert"></p><button>Agregar</button></form>
  <h3 style="margin-top:20px">Registros</h3><ul class="lista">${reg.map(([r, d]) => `<li><time>${OEE.hora(r.ts || r.ini)}</time><span>${h(d)}<br><small>${h(r.por)}</small></span><button class="men pel" data-a="borrarh" data-v="${h(r.id)}" data-id="${h(id)}">Borrar</button></li>`).join('')}</ul>
  <button class="pel" data-a="eliminar" data-v="${h(id)}" style="margin-top:14px">Eliminar turno completo</button>`);
}
// Las correcciones del historial van directo al servidor, no a la cola
async function corrige(id, tipo, datos) { await api('POST', 'registro', { id: uid(), turnoId: id, tipo, ts: ahora(), ...datos }); await pintarHist(); }

// --- Ajustes ---
let cfg, usuarios = [];
async function pintarAj() {
  cfg = JSON.parse(JSON.stringify(base.cfg)); cfg.metas = { D: 90, R: 95, C: 99, ...cfg.metas }; app.innerHTML = '<p class="vacio">Cargando…</p>';
  try { usuarios = await api('GET', 'usuarios'); } catch (e) { app.innerHTML = `<p class="vacio">${h(e.message)}</p>`; return; }
  if (vista === 'aj') dibujaAj();
}
const item = (k, x, i, mas = '') => `<div class="it"><input type="checkbox" id="${k}a${i}" aria-label="${h(x.nombre)} activo" data-k="${k}" data-i="${i}" data-c="activo" ${x.activo ? 'checked' : ''}><input id="${k}n${i}" aria-label="Nombre" data-k="${k}" data-i="${i}" data-c="nombre" value="${h(x.nombre)}">${mas ? `<div class="mas">${mas}</div>` : ''}</div>`;
function dibujaAj() {
  app.innerHTML = `<div class="cab2"><h1>Ajustes</h1><button class="pri" data-a="guardarcfg">Guardar ajustes</button></div><p style="margin-bottom:24px">Desmarca lo que ya no se usa: desaparece para los operarios y se conserva en el historial.</p><div class="aj">
  <section><h2>Usuarios</h2><ul class="lista">${usuarios.map(u => `<li><span>${h(u.nombre)}<br><small>${h(u.usuario)}, ${u.rol}${u.activo ? '' : ', inactivo'}</small></span><button class="men" data-a="usuario" data-v="${h(u.id)}">Editar</button></li>`).join('')}</ul><button data-a="usuario">Agregar usuario</button></section>
  <section><h2>Metas y turnos</h2><div class="dos">${[['oee', 'OEE', cfg.meta], ['D', 'disponibilidad', cfg.metas.D], ['R', 'rendimiento', cfg.metas.R], ['C', 'calidad', cfg.metas.C]].map(([k, t, v]) => `<label>Meta de ${t} (%)<input id="meta${k}" type="number" min="1" max="100" step="any" value="${v}"></label>`).join('')}<label>Turnos, separados por coma<input id="turnos" value="${h(cfg.turnos.join(', '))}"></label></div><label>Cantidades rápidas, separadas por coma<input id="cants" value="${h(cfg.cantidades.join(', '))}"></label>
  <h2 style="margin-top:20px">Líneas</h2>${cfg.lineas.map((x, i) => item('lineas', x, i)).join('')}<button data-a="nuevo" data-v="lineas">Agregar línea</button></section>
  <section><h2>Productos y velocidad estándar</h2><p class="s">Unidades por minuto en cada línea. Un cambio aplica a los turnos que se abran después.</p>${cfg.productos.map((x, i) => item('productos', x, i, cfg.lineas.filter(l => l.activo).map(l => `<label>${h(l.nombre)}<input type="number" min="0.1" step="any" id="v${i}${h(l.id)}" data-k="productos" data-i="${i}" data-v="${h(l.id)}" value="${x.vel[l.id]}"></label>`).join(''))).join('')}<button data-a="nuevo" data-v="productos">Agregar producto</button></section>
  <section><h2>Motivos de parada</h2>${Object.entries(OEE.TIPOS).map(([t, tt]) => `<h3>${tt}</h3>${cfg.motivos.map((x, i) => x.tipo === t ? item('motivos', x, i) : '').join('')}<button data-a="nuevo" data-v="motivos" data-t="${t}">Agregar motivo</button>`).join('')}</section></div>`;
}
app.addEventListener('input', e => {
  const d = e.target.dataset, v = e.target;
  if (d.k) { const x = cfg[d.k][d.i]; if (d.v) x.vel[d.v] = +v.value; else x[d.c] = d.c === 'activo' ? v.checked : v.value; }
  else if (v.id === 'metaoee') cfg.meta = +v.value;
  else if (/^meta[DRC]$/.test(v.id)) cfg.metas[v.id[4]] = +v.value;
  else if (v.id === 'turnos') cfg.turnos = v.value.split(',').map(x => x.trim()).filter(Boolean);
  else if (v.id === 'cants') cfg.cantidades = v.value.split(',').map(x => x.trim()).filter(Boolean).map(Number);
});
app.addEventListener('change', e => {
  const i = e.target.id;
  if (i === 'desde' || i === 'hasta') { const [d, a] = fechas(); fil = { ...fil, p: 'x', desde: d, hasta: a, [i]: e.target.value }; } else if (i === 'flinea') fil.linea = e.target.value; else return;
  pon('filtro', fil); pintarHist();
});

// --- Acciones ---
const acc = {
  ir: v => { $('#aviso').className = ''; vista = v; dlg.open && dlg.close(); if (v === 'hist') { pintarCab(); pintarHist(); } else if (v === 'aj') { pintarCab(); pintarAj(); } else pintar(); scrollTo(0, 0); },
  linea: v => { linea = v; pon('linea', v); verTodo = false; pintar(); },
  todo: () => { verTodo = !verTodo; pintar(); }, visto: () => { malos = malos.filter(m => m.uid !== yo.id); pon('malos', malos); pintar(); },
  cancelar: () => dlg.close(),
  excel: async () => { const q = consulta(); q.set('llave', (await api('POST', 'excel', {})).llave); location.href = '/api/excel?' + q; },
  salir: async () => {
    if (mia().length) return aviso('Hay registros por enviar. Espera la conexión antes de salir');
    try { await api('POST', 'salir', {}); } catch (e) { if (e.red) return aviso('Sin conexión: no se pudo cerrar la sesión'); }
    bloquear();
  },
  abrir: () => abrirDlg(`<h2 style="margin-bottom:14px">Iniciar turno en ${h(nom('lineas', linea))}</h2><form data-f="abrir"><div class="dos"><label>Turno<select id="fturno" name="turno">${opt(lee('turno', ''))}</select></label><label>Producto<select id="fprod" name="producto">${ops(base.cfg.productos.filter(p => p.activo))}</select></label><label>Hora de inicio<input id="fini" type="time" name="inicio" required value="${OEE.hora(ahora())}"></label><label>Personas<input id="fper" type="number" inputmode="numeric" name="personas" min="1" required></label></div>${pie('Iniciar')}</form>`),
  sumar: v => { const s = deLinea(linea), { op } = registrar(s.id, 'prod', { u: +v }); aviso(`+${v} und registradas`, 'Deshacer', () => registrar(s.id, 'borrar', { item: op.id })); },
  cantidad: v => abrirDlg(`<h2 style="margin-bottom:14px">${v === 'prod' ? 'Producción' : 'Merma'} en unidades</h2><form data-f="cantidad" data-id="${v}"><label>Unidades<input id="fcant" name="u" type="number" inputmode="numeric" min="1" required autofocus></label>${pie('Registrar')}</form>`),
  parada: () => { const p = activoDe(deLinea(linea)); abrirDlg(`<h2 style="margin-bottom:12px">Registrar parada</h2><label>¿Ya terminó? Escribe cuántos minutos duró<input id="fmin" type="number" inputmode="numeric" min="1" max="1440" placeholder="${p ? 'Minutos' : 'Vacío = empieza ahora'}"></label><p class="err" role="alert"></p>${Object.entries(OEE.TIPOS).reverse().map(([t, tt]) => `<h3>${tt}</h3><div class="mot">${base.cfg.motivos.filter(m => m.activo && m.tipo === t).map(m => `<button data-a="motivo" data-v="${h(m.id)}">${h(m.nombre)}</button>`).join('')}</div>`).join('')}<button class="gran" data-a="cancelar">Cancelar</button>`); },
  motivo: v => { const i = $('#fmin'), s = deLinea(linea); if (!i.checkValidity()) return i.reportValidity(); registrar(s.id, i.value ? 'paromin' : 'paro', i.value ? { motivo: v, min: +i.value } : { motivo: v }); dlg.close(); aviso(i.value ? 'Parada registrada' : 'Parada iniciada: el tiempo está corriendo'); },
  reanudar: v => { registrar(deLinea(linea).id, 'finparo', { item: v }); aviso('Línea en marcha'); },
  borrar: (v, b) => abrirDlg(`<h2>¿Borrar este registro?</h2><p style="margin:10px 0">${h(b.dataset.t)}</p><form data-f="borrar" data-id="${h(v)}">${pie('Borrar')}</form>`),
  cerrar: () => { const s = deLinea(linea), p = activoDe(s), b = OEE.calcular(s, ahora()); abrirDlg(`<h2>Cerrar turno de ${h(nom('lineas', linea))}</h2><p style="margin:10px 0 14px">${n(b.real)} und, ${n(b.merma)} de merma, ${n(b.paro)} min de paradas.${p ? ' La parada en curso terminará con el turno.' : ''} Después solo el supervisor podrá corregirlo.</p><form data-f="cerrar"><label>Hora final<input id="ffin" name="fin" type="time" required value="${OEE.hora(ahora())}"></label>${pie('Cerrar turno')}</form>`); },
  per: v => { fil.p = v; pon('filtro', fil); pintarHist(); }, corregir,
  borrarh: async (v, b) => { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = '¿Seguro?'; return; } await corrige(b.dataset.id, 'borrar', { item: v }); corregir(b.dataset.id); },
  eliminar: async (v, b) => { if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Toca otra vez para eliminarlo definitivamente'; return; } await api('DELETE', 'turnos/' + v); dlg.close(); pintarHist(); },
  nuevo: (k, b) => { const id = 'n' + uid().slice(0, 10); if (k === 'lineas') for (const p of cfg.productos) p.vel[id] = Object.values(p.vel)[0]; cfg[k].push(k === 'lineas' ? { id, nombre: '', activo: true } : k === 'motivos' ? { id, nombre: '', tipo: b.dataset.t, activo: true } : { id, nombre: '', activo: true, vel: { ...cfg.productos[0].vel } }); dibujaAj(); $(`#${k}n${cfg[k].length - 1}`).focus(); },
  guardarcfg: async () => { base.cfg = await api('PUT', 'config', cfg); aviso('Ajustes guardados'); },
  usuario: v => { const u = usuarios.find(x => x.id === v) || { nombre: '', usuario: '', rol: 'operario', activo: true }; abrirDlg(`<h2 style="margin-bottom:14px">${v ? 'Editar' : 'Agregar'} usuario</h2><form data-f="usuario" data-id="${h(v || '')}"><label>Nombre<input name="nombre" required maxlength="60" value="${h(u.nombre)}"></label><label>Usuario para ingresar<input name="usuario" required autocapitalize="none" autocomplete="off" value="${h(u.usuario)}"></label><label>Rol<select name="rol">${['operario', 'supervisor'].map(r => `<option ${r === u.rol ? 'selected' : ''}>${r}</option>`).join('')}</select></label><label>PIN (operario 4 números, supervisor 6)<input name="pin" type="password" inputmode="numeric" autocomplete="new-password" ${v ? 'placeholder="Vacío = no cambia"' : 'required'}></label><label class="fila" style="display:flex"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}>Puede ingresar</label>${pie('Guardar')}</form>`); },
};
const entrar = async (ruta, d) => { ({ token, ...yo } = await api('POST', ruta, d)); pon('usuario', yo.usuario); configurado = true; vista = 'vivo'; entrada = ''; app.innerHTML = '<p class="vacio">Conectando…</p>'; conectar(); };
const fs = {
  entrar: d => entrar('entrar', d), configurar: d => entrar('configurar', d),
  abrir: d => { registrar(uid(), 'inicio', { linea, turno: d.turno, producto: d.producto, personas: +d.personas, inicio: deHora(d.inicio) }); pon('turno', d.turno); },
  cantidad: (d, t) => { registrar(deLinea(linea).id, t, { u: +d.u }); aviso(`${n(+d.u)} und registradas`); },
  borrar: (d, id) => registrar(deLinea(linea).id, 'borrar', { item: id }),
  cerrar: d => { registrar(deLinea(linea).id, 'cierre', { fin: deHora(d.fin) }); aviso('Turno cerrado'); },
  corregir: (d, id) => corrige(id, 'editar', { turno: d.turno, producto: d.producto, personas: +d.personas, vel: +d.vel, inicio: OEE.deLocal(d.inicio), fin: OEE.deLocal(d.fin) }),
  agregar: async (d, id) => { const v = +d.v; await corrige(id, ...(['prod', 'merma'].includes(d.tipo) ? [d.tipo, { u: v }] : ['paromin', { motivo: d.tipo, min: v }])); corregir(id); return true; },
  usuario: async (d, id) => { await api(id ? 'PUT' : 'POST', 'usuarios' + (id ? '/' + id : ''), { ...d, activo: !!d.activo }); usuarios = await api('GET', 'usuarios'); dibujaAj(); },
};
const mostrarError = (e, f) => { const p = (f || (dlg.open ? dlg : document.createElement('i'))).querySelector('.err'); if (p) p.textContent = e.message; else aviso(e.message); };
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  try { await acc[b.dataset.a](b.dataset.v, b); } catch (x) { mostrarError(x); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector('button:not([type=button])'); b.disabled = true;
  try { const sigue = await fs[f.dataset.f](Object.fromEntries(new FormData(f)), f.dataset.id); if (sigue !== true && dlg.contains(f)) dlg.close(); } catch (x) { mostrarError(x, f); } finally { b.disabled = false; }
});
const tip = e => { const g = e.target.closest?.('[data-tip]'), t = $('#tip'); t.hidden = !g; if (g) { t.textContent = g.dataset.tip; const r = g.getBoundingClientRect(); t.style.top = Math.max(4, r.top - 34) + 'px'; t.style.left = Math.min(innerWidth - t.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - t.offsetWidth / 2)) + 'px'; } };
for (const x of ['pointerover', 'focusin']) document.addEventListener(x, tip);
setInterval(() => { for (const x of document.querySelectorAll('[data-desde]')) x.textContent = dur(ahora() - x.dataset.desde); }, 1000);
setInterval(() => { if (yo && base && !document.hidden && (vista === 'vivo' || vista === 'op')) pintar(); }, 10000);

(async () => {
  for (const k of ['yo', 'estado']) try { localStorage.removeItem(k); } catch {}
  pintar();
  try { configurado = (await api('GET', 'yo')).configurado; } catch { }
  if (!yo) pintar();
})();
navigator.serviceWorker?.register('/sw.js').catch(() => {});
}
