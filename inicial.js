// Datos de arranque, tomados de "OEE ENERO 2026.xlsx". Después todo se cambia desde Ajustes.
const m = (tipo, lista) => lista.map(([id, nombre]) => ({ id, nombre, tipo, activo: true }));
exports.config = {
  meta: 85,
  lineas: [
    { id: 'l1', nombre: 'Producción de Donuts', activo: true },
  ],
  turnos: ['TARDE', 'NOCHE'],
  productos: [{ id: 'donas', nombre: 'DONAS', activo: true, vel: { l1: 80 } }],
  cantidades: [450, 936, 900, 425, 500, 475],
  motivos: [
    ...m('programada', [['mant', 'Mantenimiento programado'], ['refri', 'Refrigerio'], ['capa', 'Capacitación de producción'], ['inve', 'Inventarios'], ['limg', 'Limpieza general']]),
    ...m('rutinaria', [['abas', 'Abastecimiento'], ['char', 'Charla 5 min'], ['mant2', 'Reabastecimiento de manteca'], ['filt', 'Filtrado'], ['limp', 'Limpieza final - producción'], ['limf', 'Limpieza final - fritado']]),
    ...m('no_programada', [['equi', 'Falla de equipo'], ['proo', 'Falla de proofer'], ['frei', 'Falla de freidora'], ['mapr', 'Falta de materia prima'], ['clim', 'Falla de sistema de climatización'], ['pers', 'Falta de personal / tardanza'], ['serv', 'Falta de servicio: aire / electricidad']]),
  ],
};
const t = (id, turno, personas, ini, fin, prod, merma, paros) => {
  const inicio = Date.parse(ini + ':00-05:00'), f = Date.parse(fin + ':00-05:00'), por = 'Excel enero 2026';
  return { id, linea: 'l1', turno, producto: 'donas', vel: 80, personas, inicio, fin: f, abrio: por,
    prod: [{ id: id + 'p', u: prod, ts: f, por }], merma: [{ id: id + 'm', u: merma, ts: f, por }],
    paros: Object.entries(paros).map(([motivo, min]) => ({ id: id + motivo, motivo, min, ts: f, por })) };
};
exports.turnos = [
  t('excel-ene-1', 'TARDE', 4, '2026-01-01T07:00', '2026-01-01T15:30', 28482, 23, { refri: 60, abas: 20, limp: 42 }),
  t('excel-ene-2', 'NOCHE', 2, '2026-01-01T20:00', '2026-01-02T05:38', 19621, 40, { refri: 60, abas: 45, limp: 38 }),
  t('excel-ene-3', 'TARDE', 5, '2026-01-02T07:00', '2026-01-02T14:50', 28723, 33, { refri: 60, abas: 20, limp: 27 }),
];
