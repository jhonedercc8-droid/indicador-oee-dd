// Reporte .xlsx con las mismas columnas y fórmulas del formato original
const ExcelJS = require('exceljs');
const O = require('../public/oee.js');
module.exports = async function (turnos, cfg) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('OEE', { views: [{ state: 'frozen', xSplit: 5, ySplit: 4 }] });
  const L = n => ws.getColumn(n).letter, nom = (k, id) => (cfg[k].find(x => x.id === id) || { nombre: id }).nombre;
  const motivos = Object.keys(O.TIPOS).flatMap(t => cfg.motivos.filter(m => m.tipo === t));
  const n0 = 9, nZ = n0 + motivos.length - 1, c = i => L(nZ + i);
  const [AA, AB, AC, AD, AE, AF, AG, AH, AI, AJ, AK, VEL] = Array.from({ length: 12 }, (_, i) => c(i + 1));
  const cab = ['LINEA', '# PERSONAS', 'PRODUCTO', 'FECHA', 'TURNO', 'HORA INICIO TURNO', 'HORA FINAL TURNO', 'TIEMPO DISPONIBLE EN MINUTOS', ...motivos.map(m => m.nombre.toUpperCase()),
    'TOTAL TIEMPO DE PARADAS EN MINUTOS', 'TIEMPO OPERATIVO EN MINUTOS', 'PRODUCCIÓN ESTÁNDAR (UN)', 'PRODUCCIÓN REAL (UN)', 'DISMINUCIÓN DE TIEMPO OPERATIVO POR REDUCCIÓN DE VELOCIDAD (MIN.)', 'MERMA (UN)', 'REDUCCIÓN DE TIEMPO POR RECHAZO (MIN.)',
    'TASA DE DISPONIBILIDAD', 'TASA DE RENDIMIENTO', 'TASA DE CALIDAD', 'OEE', 'VELOCIDAD ESTÁNDAR (UND/MIN)'];
  ws.getRow(4).values = cab;
  let k = n0;
  for (const [t, titulo] of Object.entries(O.TIPOS)) {
    const n = motivos.filter(m => m.tipo === t).length;
    if (!n) continue;
    ws.getCell(3, k).value = titulo.toUpperCase();
    if (n > 1) ws.mergeCells(3, k, 3, k + n - 1);
    k += n;
  }
  const f = (formula, result) => ({ formula, result });
  turnos.forEach((s, i) => {
    const r = 5 + i, b = O.calcular(s, s.fin), row = ws.getRow(r), hora = ts => ((ts - 5 * 3600000) % 86400000) / 86400000;
    const mins = motivos.map(m => s.paros.filter(p => p.motivo === m.id).reduce((a, p) => a + O.minutosParo(p, s, s.fin), 0) || null);
    row.values = [nom('lineas', s.linea), s.personas, nom('productos', s.producto), new Date(O.fecha(s.inicio) + 'T00:00:00Z'), s.turno, hora(s.inicio), hora(s.fin),
      f(s.fin - s.inicio === 86400000 ? '1440' : `MOD(G${r}-F${r},1)*24*60`, b.disp), ...mins,
      f(`SUM(I${r}:${L(nZ)}${r})`, b.paro), f(`H${r}-${AA}${r}`, b.op), f(`${AB}${r}*${VEL}${r}`, b.std), b.real,
      f(`(${AC}${r}-${AD}${r})/${VEL}${r}`, (b.std - b.real) / s.vel), b.merma, f(`${AF}${r}/${VEL}${r}`, b.merma / s.vel),
      f(`IFERROR(${AB}${r}/H${r},0)`, b.D), f(`IFERROR((${AD}${r}+${AF}${r})/${AC}${r},0)`, b.R), f(`IFERROR(${AD}${r}/(${AD}${r}+${AF}${r}),0)`, b.C), f(`${AH}${r}*${AI}${r}*${AJ}${r}`, b.oee), s.vel];
  });
  const u = 4 + turnos.length, r = u + 2, T = O.total(turnos, 0), row = ws.getRow(r);
  if (turnos.length) {
    row.getCell(1).value = 'TOTAL';
    for (let i = 8; i <= nZ + 7; i++) {
      let v = 0; turnos.forEach((_, j) => { const x = ws.getCell(5 + j, i).value; v += (x && typeof x === 'object' ? x.result : x) || 0; });
      row.getCell(i).value = f(`SUBTOTAL(9,${L(i)}5:${L(i)}${u})`, v);
    }
    ws.getCell(AH + r).value = f(`IFERROR(${AB}${r}/H${r},0)`, T.D);
    ws.getCell(AI + r).value = f(`IFERROR((${AD}${r}+${AF}${r})/${AC}${r},0)`, T.R);
    ws.getCell(AJ + r).value = f(`IFERROR(${AD}${r}/(${AD}${r}+${AF}${r}),0)`, T.C);
    ws.getCell(AK + r).value = f(`${AH}${r}*${AI}${r}*${AJ}${r}`, T.oee);
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: u, column: cab.length } };
    row.font = { bold: true };
  }
  ws.columns.forEach((col, i) => { col.width = i === 0 ? 20 : 15; if (i >= 7) col.numFmt = '#,##0.0'; });
  for (const x of [AD, AF, AC]) ws.getColumn(x).numFmt = '#,##0';
  for (const x of [AH, AI, AJ, AK]) ws.getColumn(x).numFmt = '0.0%';
  ws.getColumn(4).numFmt = 'dd/mm/yyyy'; ws.getColumn(6).numFmt = ws.getColumn(7).numFmt = 'hh:mm';
  for (const n of [3, 4]) ws.getRow(n).eachCell(x => {
    x.font = { bold: true, color: { argb: n === 3 ? 'FFFFFFFF' : 'FF3B1A0E' } }; x.alignment = { wrapText: true, horizontal: 'center', vertical: 'middle' };
    x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: n === 3 ? 'FFDA1884' : 'FFFFD9C2' } };
  });
  ws.getRow(4).height = 78;
  return Buffer.from(await wb.xlsx.writeBuffer());
};
