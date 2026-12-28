// Indicador OEE DD - servidor (función de Vercel). Guarda todo en Postgres.
const crypto = require('node:crypto'), { AsyncLocalStorage } = require('node:async_hooks'), { Pool } = require('pg');
const O = require('../public/oee.js'), inicial = require('./inicial.js'), excel = require('./excel.js');

const error = (codigo, msg) => Object.assign(new Error(msg), { codigo });
let pool, listo;
const tx = new AsyncLocalStorage();
const q = async (sql, ...p) => (await (tx.getStore() || pool).query(sql, p)).rows;
// Todo lo que escribe pasa de uno en uno, para que dos celulares no se pisen
async function transaccion(fn) {
  const c = await pool.connect(); let roto;
  try {
    await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(73301)');
    const r = await tx.run(c, fn);
    await c.query('COMMIT'); return r;
  } catch (e) { try { await c.query('ROLLBACK'); } catch (x) { roto = x; } throw e; } finally { c.release(roto); }
}
function preparar() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw error(503, 'Falta conectar la base de datos en Vercel');
  if (!pool) { pool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 }); pool.on('error', e => console.error(e.message)); }
  return listo ||= transaccion(async () => {
    await q(`CREATE TABLE IF NOT EXISTS config(id INT PRIMARY KEY CHECK(id=1), doc JSONB NOT NULL)`);
    await q(`CREATE TABLE IF NOT EXISTS usuarios(id TEXT PRIMARY KEY, usuario TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL, rol TEXT NOT NULL, sal TEXT NOT NULL, hash TEXT NOT NULL, activo BOOLEAN NOT NULL)`);
    await q(`CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario TEXT NOT NULL, vence BIGINT NOT NULL)`);
    await q(`CREATE TABLE IF NOT EXISTS intentos(clave TEXT PRIMARY KEY, n INT NOT NULL, hasta BIGINT NOT NULL)`);
    await q(`CREATE TABLE IF NOT EXISTS turnos(id TEXT PRIMARY KEY, linea TEXT NOT NULL, fecha TEXT NOT NULL, inicio BIGINT NOT NULL, fin BIGINT, doc JSONB NOT NULL)`);
    await q(`CREATE INDEX IF NOT EXISTS i_fecha ON turnos(fecha)`);
    await q(`CREATE UNIQUE INDEX IF NOT EXISTS i_abierto ON turnos(linea) WHERE fin IS NULL`);
    await q(`CREATE TABLE IF NOT EXISTS registros(id TEXT PRIMARY KEY, turno TEXT NOT NULL, usuario TEXT NOT NULL, tipo TEXT NOT NULL, doc JSONB NOT NULL, recibido BIGINT NOT NULL)`);
    if ((await q('INSERT INTO config VALUES(1,$1) ON CONFLICT DO NOTHING RETURNING id', inicial.config)).length) for (const s of inicial.turnos) await guardarTurno(s);
  }).catch(e => { listo = null; throw e; });
}
const guardarTurno = s => q(`INSERT INTO turnos VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET linea=excluded.linea,fecha=excluded.fecha,inicio=excluded.inicio,fin=excluded.fin,doc=excluded.doc`,
  s.id, s.linea, O.fecha(s.inicio), s.inicio, s.fin, s);
const config = async () => (await q('SELECT doc FROM config'))[0].doc;
const docs = filas => filas.map(f => f.doc);
async function estado() {
  const cfg = await config();
  const abiertos = docs(await q('SELECT doc FROM turnos WHERE fin IS NULL'));
  const ultimos = docs(await q('SELECT DISTINCT ON (linea) doc FROM turnos WHERE fin IS NOT NULL ORDER BY linea, fin DESC'));
  return { ahora: Date.now(), cfg, abiertos, ultimos };
}

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const cifrar = (pin, sal) => crypto.scryptSync(pin, sal, 32).toString('hex');
const hayUsuarios = async () => (await q('SELECT 1 FROM usuarios LIMIT 1')).length > 0;

function texto(v, max, que) {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw error(400, `${que}: escribe entre 1 y ${max} caracteres`);
  return v.trim();
}
function validarPin(pin, rol) {
  const n = rol === 'supervisor' ? 6 : 4;
  if (typeof pin !== 'string' || !new RegExp(`^\\d{${n},12}$`).test(pin)) throw error(400, `El PIN debe tener al menos ${n} números`);
}
async function guardarUsuario(b, id) {
  const usuario = texto(b.usuario, 30, 'Usuario').toLowerCase(), nombre = texto(b.nombre, 60, 'Nombre');
  if (!/^[a-z0-9ñáéíóú._-]+$/.test(usuario)) throw error(400, 'El usuario solo puede llevar letras, números, punto o guion');
  if (!['operario', 'supervisor'].includes(b.rol)) throw error(400, 'Rol no válido');
  const otro = (await q('SELECT id FROM usuarios WHERE usuario=$1', usuario))[0];
  if (otro && otro.id !== id) throw error(409, 'Ese usuario ya existe');
  const previo = id && (await q('SELECT * FROM usuarios WHERE id=$1', id))[0];
  if (id && !previo) throw error(404, 'Usuario no encontrado');
  if (!previo || b.pin || previo.rol !== b.rol) validarPin(b.pin, b.rol);
  const sal = b.pin ? crypto.randomBytes(16).toString('hex') : previo.sal, hash = b.pin ? cifrar(b.pin, sal) : previo.hash;
  const activo = b.activo !== false;
  if (previo && previo.rol === 'supervisor' && previo.activo && (b.rol !== 'supervisor' || !activo) &&
    (await q("SELECT id FROM usuarios WHERE rol='supervisor' AND activo")).length === 1) throw error(400, 'Debe quedar al menos un supervisor activo');
  const nid = id || crypto.randomUUID();
  if (previo && (b.pin || !activo || previo.rol !== b.rol)) await q('DELETE FROM sesiones WHERE usuario=$1', nid);
  return (await q('INSERT INTO usuarios VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET usuario=excluded.usuario,nombre=excluded.nombre,rol=excluded.rol,sal=excluded.sal,hash=excluded.hash,activo=excluded.activo RETURNING *',
    nid, usuario, nombre, b.rol, sal, hash, activo))[0];
}
const publico = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, activo: u.activo });

async function validarConfig(c) {
  const ids = (a, que) => {
    if (!Array.isArray(a) || !a.length || a.length > 100) throw error(400, `${que}: lista no válida`);
    const vistos = new Set();
    return a.map(x => {
      if (!x || !/^[a-z0-9_-]{1,40}$/.test(x.id) || vistos.has(x.id)) throw error(400, `${que}: identificador no válido`);
      vistos.add(x.id);
      return { id: x.id, nombre: texto(x.nombre, 60, que), activo: x.activo !== false };
    });
  };
  const num = (v, max, que) => { if (!(typeof v === 'number' && v > 0 && v <= max)) throw error(400, `${que}: número no válido`); return v; };
  const lineas = ids(c.lineas, 'Líneas');
  const productos = ids(c.productos, 'Productos').map((p, i) => ({ ...p, vel: Object.fromEntries(lineas.map(l => [l.id, num(c.productos[i].vel?.[l.id], 10000, `Velocidad de ${p.nombre} en ${l.nombre}`)])) }));
  const motivos = ids(c.motivos, 'Motivos').map((m, i) => { const tipo = c.motivos[i].tipo; if (!Object.hasOwn(O.TIPOS, tipo)) throw error(400, 'Tipo de parada no válido'); return { ...m, tipo }; });
  if (!Array.isArray(c.turnos) || !c.turnos.length || c.turnos.length > 12) throw error(400, 'Turnos: agrega al menos uno');
  if (!Array.isArray(c.cantidades) || c.cantidades.length > 12 || c.cantidades.some(x => !Number.isInteger(x) || x < 1 || x > 100000)) throw error(400, 'Cantidades rápidas: usa números enteros, máximo 12');
  // Lo que ya tiene historial se desactiva, no se borra
  const antes = await config();
  for (const k of ['lineas', 'productos', 'motivos']) for (const x of antes[k]) if (!c[k].some(y => y.id === x.id)) throw error(400, `No se puede borrar "${x.nombre}": desactívalo`);
  for (const s of (await estado()).abiertos) if (!lineas.find(l => l.id === s.linea).activo) throw error(400, 'Cierra el turno abierto antes de desactivar esa línea');
  const metas = Object.fromEntries([['D', 90, 'disponibilidad'], ['R', 95, 'rendimiento'], ['C', 99, 'calidad']].map(([k, d, t]) => [k, num(c.metas?.[k] ?? antes.metas?.[k] ?? d, 100, `Meta de ${t}`)]));
  return { meta: num(c.meta, 100, 'Meta de OEE'), metas, lineas, productos, motivos, turnos: [...new Set(c.turnos.map(t => texto(t, 20, 'Turno')))], cantidades: c.cantidades };
}

async function registrar(op, u) {
  if (!op || !/^[\w-]{8,60}$/.test(op.id) || !/^[\w-]{8,60}$/.test(op.turnoId) || typeof op.tipo !== 'string') throw error(400, 'Registro no válido');
  if ((await q('SELECT 1 FROM registros WHERE id=$1', op.id)).length) return;
  const f = (await q('SELECT doc FROM turnos WHERE id=$1', op.turnoId))[0];
  const s = O.aplicar(f?.doc, op, { cfg: await config(), nombre: u.nombre, supervisor: u.rol === 'supervisor', ahora: Date.now() });
  if (!s.fin && (await q('SELECT 1 FROM turnos WHERE linea=$1 AND fin IS NULL AND id<>$2', s.linea, s.id)).length) throw error(409, 'Esa línea ya tiene un turno abierto');
  await guardarTurno(s);
  await q('INSERT INTO registros VALUES($1,$2,$3,$4,$5,$6)', op.id, op.turnoId, u.id, op.tipo, op, Date.now());
}

// Los intentos fallidos se guardan en la base: cuentan aunque Vercel use varias instancias
async function frenar(clave) {
  const i = (await q('SELECT * FROM intentos WHERE clave=$1', clave))[0];
  if (i && +i.hasta > Date.now()) throw error(429, 'Demasiados intentos. Espera 5 minutos');
}
const fallo = clave => q(`INSERT INTO intentos VALUES($1,1,0) ON CONFLICT(clave) DO UPDATE SET n=CASE WHEN intentos.n>=4 THEN 0 ELSE intentos.n+1 END, hasta=CASE WHEN intentos.n>=4 THEN $2::bigint ELSE 0 END`, clave, Date.now() + 300000);
async function login(b) {
  const nombre = String(b.usuario || '').trim().toLowerCase().slice(0, 30);
  await frenar(nombre);
  const u = (await q('SELECT * FROM usuarios WHERE usuario=$1 AND activo', nombre))[0];
  const h = cifrar(String(b.pin || '').slice(0, 50), u ? u.sal : 'x');
  if (!u || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash))) { await fallo(nombre); throw error(401, 'Usuario o PIN incorrecto'); }
  await q('DELETE FROM intentos WHERE clave=$1', nombre);
  return u;
}
// La llave de sesión vive solo en la memoria de la página: al cerrarla hay que volver a poner el PIN
const abrirSesion = async u => ({ ...publico(u), token: await llave(u, '', 14 * 3600000) });
async function llave(u, uso, dura) {
  const token = crypto.randomBytes(32).toString('hex');
  await q('DELETE FROM sesiones WHERE vence<$1', Date.now());
  await q('INSERT INTO sesiones VALUES($1,$2,$3)', sha(uso + token), u.id, Date.now() + dura);
  return token;
}
const portador = req => /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];
const dueno = async (t, uso) => t && (await q('SELECT u.* FROM sesiones s JOIN usuarios u ON u.id=s.usuario WHERE s.token=$1 AND s.vence>$2 AND u.activo', sha(uso + t), Date.now()))[0];
async function cuerpo(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw error(415, 'Se esperaba JSON');
  let n = 0; const partes = [];
  for await (const p of req) { if ((n += p.length) > 200000) throw error(413, 'Demasiado grande'); partes.push(p); }
  if (!n && req.body && typeof req.body === 'object') return req.body; // Vercel puede entregarlo ya leído
  try { const b = JSON.parse(Buffer.concat(partes)); if (b && typeof b === 'object') return b; } catch {}
  throw error(400, 'JSON no válido');
}
async function rango(url) {
  const d = url.searchParams.get('desde') || '0000', h = url.searchParams.get('hasta') || '9999', l = url.searchParams.get('linea') || null;
  return docs(await q('SELECT doc FROM turnos WHERE fin IS NOT NULL AND fecha>=$1 AND fecha<=$2 AND ($3::text IS NULL OR linea=$3) ORDER BY inicio', d, h, l));
}

async function atender(req, res) {
  const url = new URL(req.url, 'http://x'), ruta = `${req.method} ${url.pathname}`;
  const json = x => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(x)); };
  await preparar();
  if (ruta === 'POST /api/configurar') {
    const b = await cuerpo(req), codigo = process.env.CODIGO_INICIAL;
    if (!codigo) throw error(503, 'Falta definir CODIGO_INICIAL en Vercel');
    await frenar('#');
    if (String(b.codigo).trim() !== codigo) { await fallo('#'); throw error(401, 'El código no es correcto'); }
    const u = await transaccion(async () => { if (await hayUsuarios()) throw error(403, 'La app ya está configurada'); return guardarUsuario({ ...b, rol: 'supervisor', activo: true }); });
    return json(await abrirSesion(u));
  }
  if (ruta === 'POST /api/entrar') return json(await abrirSesion(await login(await cuerpo(req))));
  // El Excel se baja con un enlace propio que vence en un minuto
  const u = await (ruta === 'GET /api/excel' ? dueno(url.searchParams.get('llave'), 'excel:') : dueno(portador(req), ''));
  if (ruta === 'GET /api/yo') return json({ configurado: await hayUsuarios(), yo: u ? publico(u) : null });
  if (!u) throw error(401, 'Inicia sesión');
  if (ruta === 'POST /api/salir') { await q('DELETE FROM sesiones WHERE token=$1', sha(portador(req))); return json({}); }
  if (ruta === 'GET /api/estado') return json(await estado());
  if (ruta === 'POST /api/registro') { const b = await cuerpo(req); await transaccion(() => registrar(b, u)); return json(await estado()); }

  if (u.rol !== 'supervisor') throw error(403, 'Solo para el supervisor');
  if (ruta === 'GET /api/turnos') return json(await rango(url));
  if (ruta === 'POST /api/excel') return json({ llave: await llave(u, 'excel:', 60000) });
  if (ruta === 'GET /api/excel') {
    const x = await excel(await rango(url), await config());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="OEE_${O.fecha(Date.now())}.xlsx"`);
    return res.end(x);
  }
  const t = /^\/api\/turnos\/([\w-]{8,60})$/.exec(url.pathname);
  if (t && req.method === 'DELETE') {
    await transaccion(async () => { await q('DELETE FROM turnos WHERE id=$1', t[1]); await q('INSERT INTO registros VALUES($1,$2,$3,$4,$5,$6)', crypto.randomUUID(), t[1], u.id, 'eliminar', {}, Date.now()); });
    return json({});
  }
  if (ruta === 'PUT /api/config') { const b = await cuerpo(req); return json(await transaccion(async () => { const c = await validarConfig(b); await q('UPDATE config SET doc=$1', c); return c; })); }
  if (ruta === 'GET /api/usuarios') return json((await q('SELECT * FROM usuarios ORDER BY activo DESC, nombre')).map(publico));
  const m = /^\/api\/usuarios\/([\w-]+)$/.exec(url.pathname);
  if (ruta === 'POST /api/usuarios' || (m && req.method === 'PUT')) { const b = await cuerpo(req); return json(publico(await transaccion(() => guardarUsuario(b, m?.[1])))); }
  throw error(404, 'No encontrado');
}
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  try { await atender(req, res); } catch (e) {
    const codigo = e.codigo || (e.regla ? 422 : 500);
    if (codigo === 500) console.error(e);
    res.statusCode = codigo; res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: codigo === 500 ? 'Error del servidor' : e.message }));
  }
};
