const test = require('node:test'), assert = require('node:assert');
const O = require('./public/oee.js'), { config: cfg, turnos } = require('./lib/inicial.js');
const T0 = Date.parse('2026-01-05T07:00:00-05:00'), ctx = (min, sup) => ({ cfg, nombre: 'Ana', supervisor: sup, ahora: T0 + min * O.MIN });
const op = (tipo, min, d) => ({ id: tipo + min + JSON.stringify(d || ''), turnoId: 't1', tipo, ts: T0 + min * O.MIN, ...d });
const abrir = () => O.aplicar(undefined, op('inicio', 0, { linea: 'l1', turno: 'TARDE', producto: 'donas', personas: 4, inicio: T0 }), ctx(0));

test('da los mismos resultados que el Excel de enero 2026', () => {
  const esperado = [0.6980882352941177, 0.4243295847750866, 0.763909574468085];
  turnos.forEach((s, i) => assert.ok(Math.abs(O.calcular(s, s.fin).oee - esperado[i]) < 1e-9));
  const t = O.total(turnos, 0);
  assert.equal(t.real, 76826); assert.equal(t.paro, 372); assert.ok(Math.abs(t.oee - 0.6163831835686777) < 1e-9);
});
test('la parada en curso cuenta minutos y termina con el turno', () => {
  let s = O.aplicar(abrir(), op('paro', 10, { motivo: 'frei' }), ctx(10));
  assert.equal(O.calcular(s, T0 + 30 * O.MIN).paro, 20);
  assert.throws(() => O.aplicar(s, op('paro', 12, { motivo: 'equi' }), ctx(12)), /en curso/);
  s = O.aplicar(s, op('cierre', 60, { fin: T0 + 60 * O.MIN }), ctx(60));
  assert.equal(O.calcular(s, s.fin).paro, 50);
});
test('un registro repetido no se suma dos veces', () => {
  const o = op('prod', 5, { u: 450 }); let s = O.aplicar(abrir(), o, ctx(5)); s = O.aplicar(s, o, ctx(6));
  assert.equal(O.calcular(s, T0 + 6 * O.MIN).real, 450);
});
test('reglas de cierre y permisos', () => {
  let s = abrir();
  assert.throws(() => O.aplicar(s, op('cierre', 1500, { fin: T0 + 1500 * O.MIN }), ctx(1500)), /24 horas/);
  assert.throws(() => O.aplicar(s, op('prod', 5, { u: -4 }), ctx(5)), /entero/);
  s = O.aplicar(s, op('cierre', 60, { fin: T0 + 60 * O.MIN }), ctx(60));
  assert.throws(() => O.aplicar(s, op('prod', 61, { u: 450 }), ctx(61)), /cerrado/);
  assert.equal(O.aplicar(s, op('prod', 61, { u: 450 }), ctx(61, true)).prod.length, 1);
});
