// Indicador OEE DD - servidor. Requiere Node 22.13 o superior.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const O = require('./public/oee.js'), inicial = require('./inicial.js'), excel = require('./excel.js');

const PUERTO = +process.env.PORT || 3000, DATOS = process.env.DATOS || path.join(__dirname, 'datos');
fs.mkdirSync(DATOS, { recursive: true });
const db = new DatabaseSync(path.join(DATOS, 'oee.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1), doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usuarios(id TEXT PRIMARY KEY, usuario TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL, rol TEXT NOT NULL, sal TEXT NOT NULL, hash TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario TEXT NOT NULL, vence INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS turnos(id TEXT PRIMARY KEY, linea TEXT NOT NULL, fecha TEXT NOT NULL, inicio INTEGER NOT NULL, fin INTEGER, doc TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS i_fecha ON turnos(fecha);
CREATE UNIQUE INDEX IF NOT EXISTS i_abierto ON turnos(linea) WHERE fin IS NULL;
CREATE TABLE IF NOT EXISTS registros(id TEXT PRIMARY KEY, turno TEXT NOT NULL, usuario TEXT NOT NULL, tipo TEXT NOT NULL, doc TEXT NOT NULL, recibido INTEGER NOT NULL);`);

const guardarTurno = s => db.prepare(`INSERT INTO turnos VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET linea=excluded.linea,fecha=excluded.fecha,inicio=excluded.inicio,fin=excluded.fin,doc=excluded.doc`)
  .run(s.id, s.linea, O.fecha(s.inicio), s.inicio, s.fin, JSON.stringify(s));
if (!db.prepare('SELECT 1 FROM config').get()) {
  db.prepare('INSERT INTO config VALUES(1,?)').run(JSON.stringify(inicial.config));
  inicial.turnos.forEach(guardarTurno);
}
const config = () => JSON.parse(db.prepare('SELECT doc FROM config').get().doc);
const docs = filas => filas.map(f => JSON.parse(f.doc));
const estado = () => {
  const cfg = config();
  return { ahora: Date.now(), cfg, abiertos: docs(db.prepare('SELECT doc FROM turnos WHERE fin IS NULL').all()),
    ultimos: cfg.lineas.filter(l => l.activo).flatMap(l => docs(db.prepare('SELECT doc FROM turnos WHERE linea=? AND fin IS NOT NULL ORDER BY fin DESC LIMIT 1').all(l.id))) };
};

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const cifrar = (pin, sal) => crypto.scryptSync(pin, sal, 32).toString('hex');
const error = (codigo, msg) => Object.assign(new Error(msg), { codigo });
const hayUsuarios = () => !!db.prepare('SELECT 1 FROM usuarios').get();
const CODIGO = process.env.CODIGO_INICIAL || String(crypto.randomInt(100000, 1000000));

function texto(v, max, que) {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw error(400, `${que}: escribe entre 1 y ${max} caracteres`);
  return v.trim();
}
function validarPin(pin, rol) {
  const n = rol === 'supervisor' ? 6 : 4;
  if (typeof pin !== 'string' || !new RegExp(`^\\d{${n},12}$`).test(pin)) throw error(400, `El PIN debe tener al menos ${n} números`);
}
function guardarUsuario(b, id) {
  const usuario = texto(b.usuario, 30, 'Usuario').toLowerCase(), nombre = texto(b.nombre, 60, 'Nombre');
  if (!/^[a-z0-9ñáéíóú._-]+$/.test(usuario)) throw error(400, 'El usuario solo puede llevar letras, números, punto o guion');
  if (!['operario', 'supervisor'].includes(b.rol)) throw error(400, 'Rol no válido');
  const otro = db.prepare('SELECT id FROM usuarios WHERE usuario=?').get(usuario);
  if (otro && otro.id !== id) throw error(409, 'Ese usuario ya existe');
  const previo = id && db.prepare('SELECT * FROM usuarios WHERE id=?').get(id);
  if (id && !previo) throw error(404, 'Usuario no encontrado');
  if (!previo || b.pin || previo.rol !== b.rol) validarPin(b.pin, b.rol);
  const sal = b.pin ? crypto.randomBytes(16).toString('hex') : previo.sal, hash = b.pin ? cifrar(b.pin, sal) : previo.hash;
  const activo = b.activo === false ? 0 : 1;
  if (previo && previo.rol === 'supervisor' && previo.activo && (b.rol !== 'supervisor' || !activo) &&
    db.prepare("SELECT COUNT(*) n FROM usuarios WHERE rol='supervisor' AND activo=1").get().n === 1) throw error(400, 'Debe quedar al menos un supervisor activo');
  const nid = id || crypto.randomUUID();
  db.prepare('INSERT INTO usuarios VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET usuario=excluded.usuario,nombre=excluded.nombre,rol=excluded.rol,sal=excluded.sal,hash=excluded.hash,activo=excluded.activo')
    .run(nid, usuario, nombre, b.rol, sal, hash, activo);
  if (previo && (b.pin || !activo || previo.rol !== b.rol)) { db.prepare('DELETE FROM sesiones WHERE usuario=?').run(nid); cortar(nid); }
  return db.prepare('SELECT * FROM usuarios WHERE id=?').get(nid);
}
const publico = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, activo: !!u.activo });

function validarConfig(c) {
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
  const antes = config();
  for (const k of ['lineas', 'productos', 'motivos']) for (const x of antes[k]) if (!c[k].some(y => y.id === x.id)) throw error(400, `No se puede borrar "${x.nombre}": desactívalo`);
  for (const s of estado().abiertos) if (!lineas.find(l => l.id === s.linea).activo) throw error(400, 'Cierra el turno abierto antes de desactivar esa línea');
  return { meta: num(c.meta, 100, 'Meta'), lineas, productos, motivos, turnos: [...new Set(c.turnos.map(t => texto(t, 20, 'Turno')))], cantidades: c.cantidades };
}

// --- Tiempo real ---
const clientes = new Set();
const cortar = uid => { for (const c of clientes) if (c.uid === uid) c.res.end(); };
function avisar() { const m = `data: ${JSON.stringify(estado())}\n\n`; for (const c of clientes) c.res.write(m); }
setInterval(() => { for (const c of clientes) c.res.write(': sigo\n\n'); db.prepare('DELETE FROM sesiones WHERE vence<?').run(Date.now()); }, 20000).unref();

function registrar(op, u) {
  if (!op || !/^[\w-]{8,60}$/.test(op.id) || !/^[\w-]{8,60}$/.test(op.turnoId) || typeof op.tipo !== 'string') throw error(400, 'Registro no válido');
  if (db.prepare('SELECT 1 FROM registros WHERE id=?').get(op.id)) return;
  const f = db.prepare('SELECT doc FROM turnos WHERE id=?').get(op.turnoId), cfg = config();
  const s = O.aplicar(f && JSON.parse(f.doc), op, { cfg, nombre: u.nombre, supervisor: u.rol === 'supervisor', ahora: Date.now() });
  if (!s.fin && db.prepare('SELECT 1 FROM turnos WHERE linea=? AND fin IS NULL AND id<>?').get(s.linea, s.id)) throw error(409, 'Esa línea ya tiene un turno abierto');
  db.exec('BEGIN');
  try {
    guardarTurno(s);
    db.prepare('INSERT INTO registros VALUES(?,?,?,?,?,?)').run(op.id, op.turnoId, u.id, op.tipo, JSON.stringify(op), Date.now());
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const intentos = new Map();
function login(b) {
  const nombre = String(b.usuario || '').trim().toLowerCase(), i = intentos.get(nombre) || { n: 0, hasta: 0 };
  if (i.hasta > Date.now()) throw error(429, 'Demasiados intentos. Espera 5 minutos');
  const u = db.prepare('SELECT * FROM usuarios WHERE usuario=? AND activo=1').get(nombre);
  const h = cifrar(String(b.pin || '').slice(0, 50), u ? u.sal : 'x');
  if (!u || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash))) {
    if (++i.n >= 5) { i.n = 0; i.hasta = Date.now() + 300000; }
    if (intentos.size > 5000) intentos.clear();
    intentos.set(nombre, i);
    throw error(401, 'Usuario o PIN incorrecto');
  }
  intentos.delete(nombre);
  return u;
}
function abrirSesion(req, res, u) {
  const token = crypto.randomBytes(32).toString('hex'), dias = u.rol === 'supervisor' ? 7 : 30;
  db.prepare('INSERT INTO sesiones VALUES(?,?,?)').run(sha(token), u.id, Date.now() + dias * 86400000);
  res.setHeader('Set-Cookie', `oee=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${dias * 86400}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  return publico(u);
}
const galleta = req => /(?:^|; )oee=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
function quien(req) {
  const t = galleta(req);
  return t && db.prepare('SELECT u.* FROM sesiones s JOIN usuarios u ON u.id=s.usuario WHERE s.token=? AND s.vence>? AND u.activo=1').get(sha(t), Date.now());
}
async function cuerpo(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw error(415, 'Se esperaba JSON');
  let n = 0; const partes = [];
  for await (const p of req) { if ((n += p.length) > 200000) throw error(413, 'Demasiado grande'); partes.push(p); }
  try { const b = JSON.parse(Buffer.concat(partes)); if (b && typeof b === 'object') return b; } catch {}
  throw error(400, 'JSON no válido');
}
function rango(url) {
  const d = url.searchParams.get('desde') || '0000', h = url.searchParams.get('hasta') || '9999', l = url.searchParams.get('linea');
  return docs(db.prepare('SELECT doc FROM turnos WHERE fin IS NOT NULL AND fecha>=? AND fecha<=? ORDER BY inicio').all(d, h)).filter(s => !l || s.linea === l);
}

const TIPO = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const PUB = path.join(__dirname, 'public'), archivos = new Set(fs.readdirSync(PUB));

async function atender(req, res) {
  const url = new URL(req.url, 'http://x'), ruta = `${req.method} ${url.pathname}`;
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const json = x => { res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(x)); };
  if (!url.pathname.startsWith('/api/')) {
    const a = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (req.method !== 'GET' || !archivos.has(a)) throw error(404, 'No encontrado');
    res.setHeader('Content-Type', TIPO[path.extname(a)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-cache');
    return res.end(fs.readFileSync(path.join(PUB, a)));
  }
  if (ruta === 'POST /api/configurar') {
    const b = await cuerpo(req);
    if (hayUsuarios()) throw error(403, 'La app ya está configurada');
    const i = intentos.get('#') || { n: 0 };
    if (i.n >= 20) throw error(429, 'Demasiados intentos. Reinicia el servidor');
    if (String(b.codigo).trim() !== CODIGO) { i.n++; intentos.set('#', i); throw error(401, 'El código no coincide con el que muestra el servidor'); }
    return json(abrirSesion(req, res, guardarUsuario({ ...b, rol: 'supervisor', activo: true })));
  }
  if (ruta === 'POST /api/entrar') return json(abrirSesion(req, res, login(await cuerpo(req))));
  const u = quien(req);
  if (ruta === 'GET /api/yo') return json({ configurado: hayUsuarios(), yo: u ? publico(u) : null });
  if (!u) throw error(401, 'Inicia sesión');
  if (ruta === 'POST /api/salir') { db.prepare('DELETE FROM sesiones WHERE token=?').run(sha(galleta(req))); return json({}); }
  if (ruta === 'GET /api/vivo') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    const c = { res, uid: u.id }; clientes.add(c); req.on('close', () => clientes.delete(c));
    return res.write(`retry: 3000\ndata: ${JSON.stringify(estado())}\n\n`);
  }
  if (ruta === 'POST /api/registro') { registrar(await cuerpo(req), u); json({}); return avisar(); }

  if (u.rol !== 'supervisor') throw error(403, 'Solo para el supervisor');
  if (ruta === 'GET /api/turnos') return json(rango(url));
  if (ruta === 'GET /api/excel') {
    const x = await excel(rango(url), config());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="OEE_${O.fecha(Date.now())}.xlsx"`);
    return res.end(x);
  }
  const t = /^\/api\/turnos\/([\w-]{8,60})$/.exec(url.pathname);
  if (t && req.method === 'DELETE') { db.prepare('DELETE FROM turnos WHERE id=?').run(t[1]); db.prepare('INSERT INTO registros VALUES(?,?,?,?,?,?)').run(crypto.randomUUID(), t[1], u.id, 'eliminar', '{}', Date.now()); json({}); return avisar(); }
  if (ruta === 'PUT /api/config') { const c = validarConfig(await cuerpo(req)); db.prepare('UPDATE config SET doc=?').run(JSON.stringify(c)); json(c); return avisar(); }
  if (ruta === 'GET /api/usuarios') return json(db.prepare('SELECT * FROM usuarios ORDER BY activo DESC, nombre').all().map(publico));
  if (ruta === 'POST /api/usuarios') return json(publico(guardarUsuario(await cuerpo(req))));
  const m = /^\/api\/usuarios\/([\w-]+)$/.exec(url.pathname);
  if (m && req.method === 'PUT') return json(publico(guardarUsuario(await cuerpo(req), m[1])));
  throw error(404, 'No encontrado');
}
http.createServer((req, res) => atender(req, res).catch(e => {
  const codigo = e.codigo || (e.regla ? 422 : 500);
  if (codigo === 500) console.error(e);
  if (res.headersSent) return res.end();
  res.writeHead(codigo, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: codigo === 500 ? 'Error del servidor' : e.message }));
})).listen(PUERTO, () => {
  console.log('\nIndicador OEE DD está funcionando. Ábrelo en:');
  console.log(`  http://localhost:${PUERTO}`);
  for (const r of Object.values(os.networkInterfaces()).flat()) if (r.family === 'IPv4' && !r.internal) console.log(`  http://${r.address}:${PUERTO}   (celulares en el mismo wifi)`);
  if (!hayUsuarios()) console.log(`\nCódigo para crear el primer supervisor: ${CODIGO}\n`);
});
