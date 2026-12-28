{
const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
const h = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }), n = v => nf.format(v), pc = v => (v * 100).toFixed(1) + '%';
const uid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const lee = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
let yo = lee('yo', null), base = lee('estado', null), cola = lee('cola', []), malos = lee('malos', []);
let vista = 'vivo', linea = lee('linea', null), desfase = 0, enLinea = false, enviando = false, hist = [], fil = lee('filtro', { p: '30', linea: '' });
const ahora = () => Date.now() + desfase;
const mia = () => cola.filter(o => o.uid === yo?.id);
const nom = (k, id) => base.cfg[k].find(x => x.id === id)?.nombre ?? id;
const ctx = () => ({ cfg: base.cfg, nombre: yo.nombre, supervisor: yo.rol === 'supervisor', ahora: ahora() });
const dur = ms => { const s = Math.max(0, Math.floor(ms / 1000)), p = x => String(x).padStart(2, '0'); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60); };

async function api(metodo, ruta, cuerpo) {
  let r;
  try { r = await fetch('/api/' + ruta, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout?.(15000) }); }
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
        if (e.codigo === 401) { aviso('Tu sesión venció. Ingresa otra vez para enviar lo pendiente'); yo = null; pon('yo', null); break; }
        malos.push({ ...op, error: e.message }); pon('malos', malos); aviso('No se aceptó un registro: ' + e.message);
      }
      if (nuevo) recibir(nuevo);
      cola = cola.filter(o => o.id !== op.id); pon('cola', cola);
    }
  } finally { enviando = false; pintar(); }
}
// Consulta periódica: el tablero cada 5 s (10 s sin turno abierto) y los operarios cada 20 s
let envios = 0, reloj, pedido = 0;
const recibir = e => { base = e; desfase = e.ahora - Date.now(); enLinea = true; pon('estado', e); };
async function conectar() {
  clearTimeout(reloj); if (!yo || document.hidden) return;
  const n = envios, id = ++pedido;
  try { const e = await api('GET', 'estado'); if (id !== pedido) return; if (n === envios && !enviando) { recibir(e); pintar(); } else enLinea = true; if (cola.length) enviar(); }
  catch (e) { if (id !== pedido) return; enLinea = false; if (e.codigo === 401) { yo = null; pon('yo', null); entrada = ''; return pintar(); } pintarCab(); }
  reloj = setTimeout(conectar, !enLinea ? 8000 : yo.rol !== 'supervisor' ? 20000 : base?.abiertos.length ? 5000 : 10000);
}
addEventListener('online', () => conectar());
document.addEventListener('visibilitychange', () => { if (!document.hidden) conectar(); });

// --- Piezas ---
function dona(v, meta) {
  const r = 42, c = 2 * Math.PI * r, x = Math.min(1, Math.max(0, v)), a = meta / 100 * 2 * Math.PI - Math.PI / 2;
  return `<svg class="dona" viewBox="0 0 120 120" width="120" role="img" aria-label="OEE ${pc(v)}, meta ${meta}%"><circle cx="60" cy="60" r="${r}" fill="none" stroke="light-dark(#eebb8b,#7a4a2c)" stroke-width="25"/>
  <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--mag)" stroke-width="18" stroke-linecap="${x > 0.02 && x < 0.97 ? 'round' : 'butt'}" stroke-dasharray="${x * c} ${c}" transform="rotate(-90 60 60)"/>
  <path d="M${60 + 28 * Math.cos(a)} ${60 + 28 * Math.sin(a)}L${60 + 57 * Math.cos(a)} ${60 + 57 * Math.sin(a)}" stroke="var(--ink)" stroke-width="3"/><text x="60" y="66">${v >= .9995 ? n(v * 100) + '%' : pc(v)}</text></svg>`;
}
const barra = (t, v) => `<div>${t}<b>${pc(v)}</b><span class="bar"><i style="width:${Math.min(100, v * 100)}%"></i></span></div>`;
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
  <label>PIN${configurado ? '' : ' (6 números o más)'}<input id="pin" name="pin" type="password" inputmode="numeric" required autocomplete="${configurado ? 'current' : 'new'}-password"></label>
  <p class="err" role="alert"></p><button class="pri gran">${configurado ? 'Ingresar' : 'Crear cuenta'}</button></form></div>`;
}

// --- Operario ---
function pintarOp() {
  const ls = base.cfg.lineas.filter(l => l.activo);
  if (!ls.some(l => l.id === linea)) linea = ls[0]?.id;
  const s = deLinea(linea), t = ahora();
  let x = `<div class="op">${ls.length < 2 ? `<h2>${h(nom('lineas', linea))}</h2>` : `<div class="lin">${ls.map(l => `<button data-a="linea" data-v="${h(l.id)}" aria-pressed="${l.id === linea}">${h(l.nombre)}</button>`).join('')}</div>`}`;
  const mm = malos.filter(m => m.uid === yo.id);
  if (mm.length) x += `<div class="paro"><b>${mm.length} registro(s) no se aceptaron. Avisa al supervisor.</b>${mm.slice(-5).map(m => `<span>${OEE.hora(m.ts)} ${h({ prod: 'Producción', merma: 'Merma', inicio: 'Inicio de turno', cierre: 'Cierre' }[m.tipo] || 'Parada o corrección')} ${h(m.u || m.min || '')}: ${h(m.error)}</span>`).join('')}<button data-a="visto">Ya avisé, quitar</button></div>`;
  if (!s) x += `<div><h1>Sin turno abierto</h1><p style="margin:8px 0 18px">Abre el turno para empezar a registrar.</p><button class="pri gran" data-a="abrir">Iniciar turno</button></div>`;
  else {
    const b = OEE.calcular(s, t), p = activoDe(s), ids = new Set(cola.map(o => o.id));
    x += `<div class="res">${dona(b.oee, base.cfg.meta)}<p><b>${n(b.real)}</b> und<br>Merma ${n(b.merma)} und<br><small>${h(s.turno)}, ${h(nom('productos', s.producto))}, desde ${OEE.hora(s.inicio)}</small></p></div>`;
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
function pintarVivo() {
  const t = ahora(), ls = base.cfg.lineas.filter(l => l.activo), ab = abiertos();
  const T = OEE.total(ab, t);
  app.innerHTML = `<div class="cab2"><h1>${ab.length ? `OEE en vivo: ${pc(T.oee)}` : 'Sin turnos abiertos ahora'}</h1><span class="s">Meta ${base.cfg.meta}%, marcada en cada dona</span></div><div class="vivo">${ls.map(l => {
    const s = ab.find(x => x.linea === l.id), u = base.ultimos.find(x => x.linea === l.id);
    if (!s) return `<section class="l"><h2>${h(l.nombre)}</h2><p>Sin turno abierto.</p>${u ? `<div class="res">${dona(OEE.calcular(u, u.fin).oee, base.cfg.meta)}<p>Último turno: ${h(u.turno)}<br><small>Cerró el ${OEE.fecha(u.fin).split('-').reverse().join('/')} a las ${OEE.hora(u.fin)}</small></p></div>` : '<p class="s">Cuando un operario inicie el turno, aquí verás su OEE al instante.</p>'}</section>`;
    const b = OEE.calcular(s, t), p = activoDe(s), ult = Math.max(0, ...s.prod.map(r => r.ts));
    const hs = [], h0 = Math.floor(s.inicio / 3600000), h1 = Math.floor(t / 3600000);
    for (let i = Math.max(h0, h1 - 11); i <= h1; i++) hs.push([OEE.hora(i * 3600000).slice(0, 2), s.prod.filter(r => Math.floor(r.ts / 3600000) === i).reduce((a, r) => a + r.u, 0)]);
    const mx = Math.max(1, ...hs.map(x => x[1])), pm = parosPor([s], t).slice(0, 3);
    return `<section class="l"><div class="cab2" style="margin:0"><h2>${h(l.nombre)}</h2><span class="s">${h(s.turno)}, ${h(nom('productos', s.producto))}, desde ${OEE.hora(s.inicio)}, ${s.personas} pers.</span></div>
    ${p ? `<div class="paro c"><span>Parada: ${h(nom('motivos', p.motivo))}</span>${crono(p.ini)}</div>` : ''}
    <div class="res">${dona(b.oee, base.cfg.meta)}<div class="tasas">${barra('Disponibilidad', b.D)}${barra('Rendimiento', b.R)}${barra('Calidad', b.C)}</div></div>
    <div class="nums"><div><b>${n(b.real)}</b><small>de ${n(b.std)} und estándar</small></div><div><b>${n(b.merma)}</b><small>und de merma</small></div><div><b>${n(b.paro)} min</b><small>en paradas</small></div></div>
    <div><h3>Unidades por hora</h3><div class="horas">${hs.map(([a, v]) => `<div data-tip="${a}:00, ${n(v)} und" tabindex="0"><i style="height:${v / mx * 100}%"></i></div>`).join('')}</div><div class="ejes">${hs.map(x => `<span>${x[0]}</span>`).join('')}</div></div>
    ${pm.length ? `<div><h3>Paradas del turno</h3><div class="par">${pm.map(x => filaParo(x, pm[0].min)).join('')}</div></div>` : ''}
    <p class="s">${ult ? `Última producción registrada a las ${OEE.hora(ult)}, hace ${n((t - ult) / 60000)} min` : 'Aún no registran producción'}</p></section>`;
  }).join('')}</div>`;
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
const consulta = () => { const [d, a] = fechas(), q = new URLSearchParams(); if (d) q.set('desde', d); if (a) q.set('hasta', a); if (fil.linea) q.set('linea', fil.linea); return q; };
async function pintarHist() {
  const [d, a] = fechas();
  app.innerHTML = `<div class="cab2"><h1>Historial</h1><a class="btn pri" href="/api/excel?${consulta()}">Descargar Excel</a></div>
  <div class="pre">${[['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['todo', 'Todo']].map(([k, t]) => `<button data-a="per" data-v="${k}" aria-pressed="${fil.p === k}">${t}</button>`).join('')}</div>
  <div class="fil"><label>Desde<input type="date" id="desde" value="${h(d)}"></label><label>Hasta<input type="date" id="hasta" value="${h(a)}"></label><label>Línea<select id="flinea"><option value="">Todas</option>${ops(base.cfg.lineas, fil.linea)}</select></label></div><div id="res"><p class="vacio">Cargando…</p></div>`;
  try { hist = await api('GET', 'turnos?' + consulta()); } catch (e) { if ($('#res')) $('#res').innerHTML = `<p class="vacio">${h(e.message)}</p>`; return; }
  const res = $('#res'); if (!res) return;
  if (!hist.length) { res.innerHTML = '<div class="vacio"><p style="margin-bottom:12px">No hay turnos cerrados en este periodo.</p><button data-a="per" data-v="todo">Ver todo el historial</button></div>'; return; }
  const T = OEE.total(hist, 0), pp = parosPor(hist, 0).slice(0, 10);
  res.innerHTML = `<div class="kpi">${[['OEE', pc(T.oee)], ['Disponibilidad', pc(T.D)], ['Rendimiento', pc(T.R)], ['Calidad', pc(T.C)], ['Unidades', n(T.real)], ['Merma', n(T.merma)]].map(([t, v]) => `<div><small>${t}</small><b>${v}</b></div>`).join('')}</div>
  <div class="gra"><section><h2>OEE por día</h2><div class="ley" id="ley"></div><svg id="tend" role="img" aria-label="OEE por día y línea; los valores están en la tabla de turnos"></svg></section>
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
addEventListener('resize', () => vista === 'hist' && tendencia());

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
  cfg = JSON.parse(JSON.stringify(base.cfg)); app.innerHTML = '<p class="vacio">Cargando…</p>';
  try { usuarios = await api('GET', 'usuarios'); } catch (e) { app.innerHTML = `<p class="vacio">${h(e.message)}</p>`; return; }
  if (vista === 'aj') dibujaAj();
}
const item = (k, x, i, mas = '') => `<div class="it"><input type="checkbox" id="${k}a${i}" aria-label="${h(x.nombre)} activo" data-k="${k}" data-i="${i}" data-c="activo" ${x.activo ? 'checked' : ''}><input id="${k}n${i}" aria-label="Nombre" data-k="${k}" data-i="${i}" data-c="nombre" value="${h(x.nombre)}">${mas ? `<div class="mas">${mas}</div>` : ''}</div>`;
function dibujaAj() {
  app.innerHTML = `<div class="cab2"><h1>Ajustes</h1><button class="pri" data-a="guardarcfg">Guardar ajustes</button></div><p style="margin-bottom:24px">Desmarca lo que ya no se usa: desaparece para los operarios y se conserva en el historial.</p><div class="aj">
  <section><h2>Usuarios</h2><ul class="lista">${usuarios.map(u => `<li><span>${h(u.nombre)}<br><small>${h(u.usuario)}, ${u.rol}${u.activo ? '' : ', inactivo'}</small></span><button class="men" data-a="usuario" data-v="${h(u.id)}">Editar</button></li>`).join('')}</ul><button data-a="usuario">Agregar usuario</button></section>
  <section><h2>Metas y turnos</h2><div class="dos"><label>Meta de OEE (%)<input id="meta" type="number" min="1" max="100" value="${cfg.meta}"></label><label>Turnos, separados por coma<input id="turnos" value="${h(cfg.turnos.join(', '))}"></label></div><label>Cantidades rápidas, separadas por coma<input id="cants" value="${h(cfg.cantidades.join(', '))}"></label>
  <h2 style="margin-top:20px">Líneas</h2>${cfg.lineas.map((x, i) => item('lineas', x, i)).join('')}<button data-a="nuevo" data-v="lineas">Agregar línea</button></section>
  <section><h2>Productos y velocidad estándar</h2><p class="s">Unidades por minuto en cada línea. Un cambio aplica a los turnos que se abran después.</p>${cfg.productos.map((x, i) => item('productos', x, i, cfg.lineas.filter(l => l.activo).map(l => `<label>${h(l.nombre)}<input type="number" min="0.1" step="any" id="v${i}${h(l.id)}" data-k="productos" data-i="${i}" data-v="${h(l.id)}" value="${x.vel[l.id]}"></label>`).join(''))).join('')}<button data-a="nuevo" data-v="productos">Agregar producto</button></section>
  <section><h2>Motivos de parada</h2>${Object.entries(OEE.TIPOS).map(([t, tt]) => `<h3>${tt}</h3>${cfg.motivos.map((x, i) => x.tipo === t ? item('motivos', x, i) : '').join('')}<button data-a="nuevo" data-v="motivos" data-t="${t}">Agregar motivo</button>`).join('')}</section></div>`;
}
app.addEventListener('input', e => {
  const d = e.target.dataset, v = e.target;
  if (d.k) { const x = cfg[d.k][d.i]; if (d.v) x.vel[d.v] = +v.value; else x[d.c] = d.c === 'activo' ? v.checked : v.value; }
  else if (v.id === 'meta') cfg.meta = +v.value;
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
  salir: async () => {
    if (mia().length) return aviso('Hay registros por enviar. Espera la conexión antes de salir');
    try { await api('POST', 'salir', {}); } catch (e) { if (e.red) return aviso('Sin conexión: no se pudo cerrar la sesión'); }
    clearTimeout(reloj); yo = null; base = null; hist = []; pon('yo', null); pon('estado', null); entrada = ''; pintar();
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
const entrar = async (ruta, d) => { yo = await api('POST', ruta, d); pon('yo', yo); pon('usuario', yo.usuario); configurado = true; vista = 'vivo'; entrada = ''; app.innerHTML = '<p class="vacio">Conectando…</p>'; conectar(); };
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
  if (yo && base) pintar();
  try { const r = await api('GET', 'yo'); configurado = r.configurado; if (!r.yo || r.yo.id !== yo?.id) base = null; yo = r.yo; pon('yo', yo); } catch { }
  pintar(); conectar();
})();
navigator.serviceWorker?.register('/sw.js').catch(() => {});
}
