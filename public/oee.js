// Cálculo del OEE y reglas del turno. Lo usan igual el servidor y el celular.
(function (raiz, crear) {
  if (typeof module === 'object' && module.exports) module.exports = crear();
  else raiz.OEE = crear();
})(this, function () {
  const MIN = 60000, DIA = 1440 * MIN;
  const TIPOS = { programada: 'Paradas programadas', rutinaria: 'Paradas rutinarias', no_programada: 'Paradas no programadas' };
  const suma = (a, f) => a.reduce((t, x) => t + f(x), 0);

  function minutosParo(p, s, ahora) {
    if (p.min != null) return p.min;
    const fin = Math.min(p.fin || ahora, s.fin || ahora);
    return Math.max(0, fin - Math.max(p.ini, s.inicio)) / MIN;
  }
  // Mismas fórmulas que el Excel: columnas H, AA, AB, AC, AD, AF
  function base(s, ahora) {
    const disp = Math.max(0, ((s.fin || ahora) - s.inicio) / MIN);
    const paro = suma(s.paros, p => minutosParo(p, s, ahora));
    const op = Math.max(0, disp - paro);
    return { disp, paro, op, std: op * s.vel, real: suma(s.prod, x => x.u), merma: suma(s.merma, x => x.u) };
  }
  // Columnas AH, AI, AJ, AK
  function tasas(b) {
    const div = (a, c) => (c > 0 ? a / c : 0);
    const D = div(b.op, b.disp), R = div(b.real + b.merma, b.std), C = div(b.real, b.real + b.merma);
    return { ...b, D, R, C, oee: D * R * C };
  }
  const calcular = (s, ahora) => tasas(base(s, ahora));
  // Igual que la fila de totales del Excel: suma primero, divide después
  function total(turnos, ahora) {
    const t = { disp: 0, paro: 0, op: 0, std: 0, real: 0, merma: 0 };
    for (const s of turnos) { const b = base(s, ahora); for (const k in t) t[k] += b[k]; }
    return tasas(t);
  }

  const falla = m => { const e = new Error(m); e.regla = true; throw e; };
  const entero = (v, max, que) => (Number.isInteger(v) && v >= 1 && v <= max ? v : falla(`${que}: escribe un número entero entre 1 y ${max}`));

  // Aplica un registro a un turno y devuelve el turno nuevo. ctx: {cfg, nombre, supervisor, ahora}
  function aplicar(s, op, ctx) {
    const { cfg, ahora } = ctx;
    if (!Number.isFinite(op.ts) || op.ts > ahora + 2 * MIN) falla('La hora del registro no es válida');
    if (op.tipo === 'inicio') {
      if (s) return s;
      const l = cfg.lineas.find(x => x.id === op.linea && x.activo) || falla('Esa línea no está activa');
      const p = cfg.productos.find(x => x.id === op.producto && x.activo) || falla('Ese producto no está activo');
      if (!cfg.turnos.includes(op.turno)) falla('Ese turno no existe');
      if (!Number.isFinite(op.inicio) || op.inicio > ahora + 2 * MIN || op.inicio < ahora - 2 * DIA) falla('La hora de inicio no es válida');
      return { id: op.turnoId, linea: l.id, turno: op.turno, producto: p.id, vel: p.vel[l.id], personas: entero(op.personas, 200, 'Personas'),
        inicio: op.inicio, fin: null, abrio: ctx.nombre, prod: [], merma: [], paros: [] };
    }
    if (!s) falla('El turno no existe o fue eliminado');
    s = JSON.parse(JSON.stringify(s));
    if (s.fin && op.tipo === 'cierre') return s;
    if (s.fin && !ctx.supervisor) falla('El turno ya está cerrado. Pide al supervisor que haga la corrección');
    const existe = [...s.prod, ...s.merma, ...s.paros].some(x => x.id === op.id);
    const motivo = () => cfg.motivos.find(m => m.id === op.motivo && m.activo) || falla('Ese motivo de parada no está activo');
    const activo = s.paros.find(p => p.min == null && !p.fin);
    switch (op.tipo) {
      case 'prod': case 'merma':
        if (!existe) s[op.tipo].push({ id: op.id, u: entero(op.u, 100000, 'Cantidad'), ts: op.ts, por: ctx.nombre });
        break;
      case 'paro':
        if (existe) break;
        if (s.fin) falla('En un turno cerrado registra la parada en minutos');
        if (activo) falla('Ya hay una parada en curso en esta línea');
        s.paros.push({ id: op.id, motivo: motivo().id, ini: Math.max(op.ts, s.inicio), fin: null, por: ctx.nombre });
        break;
      case 'paromin':
        if (!existe) s.paros.push({ id: op.id, motivo: motivo().id, min: entero(op.min, 1440, 'Minutos'), ts: op.ts, por: ctx.nombre });
        break;
      case 'finparo': {
        const p = s.paros.find(x => x.id === op.item);
        if (p && p.min == null && !p.fin) p.fin = Math.max(op.ts, p.ini);
        break;
      }
      case 'borrar':
        for (const k of ['prod', 'merma', 'paros']) s[k] = s[k].filter(x => x.id !== op.item);
        break;
      case 'cierre': cerrar(s, op.fin, ahora); break;
      case 'editar': {
        if (!ctx.supervisor) falla('Solo el supervisor puede corregir el turno');
        if (!cfg.turnos.includes(op.turno) && op.turno !== s.turno) falla('Ese turno no existe');
        const p = cfg.productos.find(x => x.id === op.producto) || falla('Ese producto no existe');
        if (!Number.isFinite(op.inicio) || op.inicio > ahora) falla('La hora de inicio no es válida');
        if (!(op.vel > 0 && op.vel <= 10000)) falla('La velocidad estándar no es válida');
        Object.assign(s, { turno: op.turno, producto: p.id, vel: op.vel, personas: entero(op.personas, 200, 'Personas'), inicio: op.inicio });
        if (s.fin) cerrar(s, op.fin, ahora);
        break;
      }
      default: falla('Registro desconocido');
    }
    return s;
  }
  function cerrar(s, fin, ahora) {
    if (!Number.isFinite(fin) || fin > ahora + 2 * MIN) falla('La hora final no es válida');
    if (fin <= s.inicio) falla('La hora final debe ser posterior al inicio');
    if (fin - s.inicio > DIA) falla('Un turno no puede durar más de 24 horas. Revisa la hora final');
    for (const p of s.paros) if (p.min == null) {
      p.ini = Math.min(Math.max(p.ini, s.inicio), fin);
      p.fin = Math.max(p.ini, Math.min(p.fin || fin, fin));
    }
    s.fin = fin;
    const b = base(s, fin);
    if (b.paro > b.disp + 0.01) falla('Las paradas suman más minutos que el turno. Revísalas antes de cerrar');
  }
  // Perú no usa horario de verano: siempre UTC-5
  const lima = ts => new Date(ts - 5 * 3600000).toISOString();
  return { calcular, total, aplicar, minutosParo, TIPOS, MIN, fecha: ts => lima(ts).slice(0, 10), hora: ts => lima(ts).slice(11, 16), local: ts => lima(ts).slice(0, 16), deLocal: t => Date.parse(t + ':00-05:00') };
});
