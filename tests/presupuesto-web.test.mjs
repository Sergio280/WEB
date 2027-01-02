// Partidas pegadas y paso del despiece al presupuesto (app-v2/src/cuenta): npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { leerPartidas } from '../app-v2/src/cuenta/leerPartidas.js';
import { aceroDe } from '../app-v2/src/cuenta/acero.js';
import { TEXTOS } from '../app-v2/src/cuenta/textos.js';

test('lee partidas pegadas desde Excel, con o sin encabezado', () => {
  const r = leerPartidas('Descripción\tUnidad\tCantidad\tPrecio\r\nExcavación, a mano\tm³\t1.234,5\t35,50\r\n\r\nLimpieza\tglb\t1\t0\r\n');
  assert.deepEqual(r, { errores: [], filas: [2, 4], partidas: [
    { descripcion: 'Excavación, a mano', unidad: 'm³', cantidad: 1234.5, precio: 35.5 }, { descripcion: 'Limpieza', unidad: 'glb', cantidad: 1, precio: 0 }] });
  assert.equal(leerPartidas('Excavación; m3; 10; 35.5').partidas[0].precio, 35.5);
  assert.deepEqual(leerPartidas('').partidas, []);
});

test('cada fila mala dice por qué', () => {
  const de = (s) => leerPartidas(`Buena\tm\t1\t1\n${s}`).errores[0];
  assert.deepEqual(de('solo texto'), { fila: 2, codigo: 'columnas_partida' });
  assert.equal(de('\tm\t1\t1').codigo, 'descripcion_partida');
  assert.equal(de('x\tm\t0\t1').codigo, 'cantidad_partida');
  assert.equal(de('x\tm\t1\tabc').codigo, 'precio_partida');
  for (const lang of ['es', 'en']) for (const c of ['columnas_partida', 'descripcion_partida', 'cantidad_partida', 'precio_partida']) assert.ok(TEXTOS[lang].errores[c]);
});

test('del despiece salen el peso de las piezas y la chatarra sobre ese peso', () => {
  const plan = { kg: 200, diametros: [{ chatarraM: 5, kgPorMetro: 1 }, { chatarraM: 2, kgPorMetro: 2.5 }] };
  assert.deepEqual(aceroDe(plan), { kg: 200, desperdicio: 5 });   // (5 + 5) kg / 200 kg
});

test('los textos en español e inglés tienen las mismas claves', () => {
  const claves = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? claves(v, `${pre}${k}.`) : [pre + k])).sort();
  assert.deepEqual(claves(TEXTOS.en), claves(TEXTOS.es));
});

test('partidas: un número ambiguo se resuelve con la tabla, con la moneda o se pregunta; nunca se adivina', () => {
  const de = (s, x) => { const r = leerPartidas(s, x); return r.errores[0]?.codigo ?? r.partidas.map((p) => [p.cantidad, p.precio]); };
  assert.deepEqual(de('Madera\tm3\t2\t1,500\nClavos\tkg\t3\t6.50'), [[2, 1500], [3, 6.5]]);
  assert.deepEqual(de('Madera\tm3\t2\t1.500\nClavos\tkg\t3\t6,50'), [[2, 1500], [3, 6.5]]);
  assert.equal(de('Madera\tm3\t2\t1,500'), 'numero_ambiguo');
  assert.equal(de('Madera\tm3\t1.500\t20'), 'numero_ambiguo');
  assert.deepEqual(de('Madera\tm3\t2\t9.000', true), [[2, 9000]]);   // pesos chilenos
  assert.deepEqual(de('A\tm\t1\tS/ 1,234.50\nB\tm\t1\t$ 35\nC\tm\t1\tUS$ 3.5\nD\tm\t1\t12 €'), [[1, 1234.5], [1, 35], [1, 3.5], [1, 12]]);
});

test('cuantías por m³ de concreto, solo con datos claros', async () => {
  const { cuantias } = await import('../app-v2/src/cuenta/acero.js');
  // El edificio de ejemplo: 8186 kg y 815.66 m² en 140.57 m³.
  const r = cuantias({ con_columnas: '7.99', con_losas: '132,58', ace_refuerzo: '8186', enc_losas: '315.66', enc_vigas: '500', enc_muros: '' });
  assert.deepEqual([r.acero.toFixed(1), r.encofrado.toFixed(1)], ['58.2', '5.8']);
  assert.deepEqual(cuantias({ con_losas: '10', enc_losas: '50' }), { acero: null, encofrado: 5 });
  for (const m of [{}, { ace_refuerzo: '100' }, { con_losas: '10' }, { con_losas: '0', ace_refuerzo: '5' }, { con_losas: 'x', ace_refuerzo: '5' }, { con_losas: '1.500', ace_refuerzo: '5' }]) assert.equal(cuantias(m), null, JSON.stringify(m));
});

test('pega una hoja de S10 entera: ítem, capítulos, parciales y totales', () => {
  const hoja = ['Item\tDescripción\tUnd.\tMetrado\tPrecio S/\tParcial S/', '01\tESTRUCTURAS\t\t\t\t28,318.10', '01.01\tExcavación manual\tm3\t45.50\t38.20\t1,738.10',
    '01.02\tRelleno\tm3\t1,200.00\t22.15\t26,580.00', '\tCOSTO DIRECTO\t\t\t\t28,318.10'];
  const espera = [{ descripcion: 'Excavación manual', unidad: 'm3', cantidad: 45.5, precio: 38.2 }, { descripcion: 'Relleno', unidad: 'm3', cantidad: 1200, precio: 22.15 }];
  for (const t of [hoja, hoja.slice(1), ['PRESUPUESTO', '', ...hoja]]) {
    const r = leerPartidas(t.join('\n'));
    assert.deepEqual([r.partidas, r.errores], [espera, []]);
  }
  // La fila del error es la que pegó el cliente.
  assert.deepEqual(leerPartidas([...hoja.slice(0, 3), '01.02\tRelleno\tm3\tx\t22.15\t0'].join('\n')).errores, [{ fila: 4, codigo: 'cantidad_partida' }]);
});

test('en las partidas también manda el encabezado', () => {
  const lee = (t) => { const r = leerPartidas(t); return r.errores.length ? r.errores.map((e) => `${e.fila} ${e.codigo}`).join() : r.partidas.map((p) => Object.values(p)).join('|'); };
  for (const [t, sale] of [
    ['Descripción\tUnidad\tPrecio\tCantidad\nA\tm\t3\t2', 'A,m,2,3'],
    ['Item\tPartida\tUnidad de medida\tMetrado\tCosto unitario\tCosto total\n1\tA\tm\t2\t3\t6', 'A,m,2,3'],
    ['Item\tUnit\tQuantity\tUnit price\tAmount\nA\tm\t2\t3\t6', 'A,m,2,3'],
    ['Partida\tUnd\tCant.\tP.U.\nA\tm\t2\t3', 'A,m,2,3'],
    ['Descripción\tMetrado\tPrecio\nA\t2\t3', '1 orden_partidas'],
    ['A\tm\t2\t3\t6', 'A,m,2,3'], ['2\tm\t2\t3', '2,m,2,3'],
  ]) assert.equal(lee(t), sale, t);
});

test('una descripción en dos líneas no corre las columnas', () => {
  const r = leerPartidas('Item\tDescripción\tUnd.\tMetrado\t"Precio\nS/"\t"Parcial\nS/"\n01.01\t"Excavación\nen roca ""dura"""\tm3\t10\t5\t50\n01.02\tRelleno\tm3\tx\t5\t50');
  assert.deepEqual([r.partidas, r.filas, r.errores], [[{ descripcion: 'Excavación en roca "dura"', unidad: 'm3', cantidad: 10, precio: 5 }], [4], [{ fila: 6, codigo: 'cantidad_partida' }]]);
});

test('una hoja de S10 o Presto entera: código del presupuesto encima y encabezado en cada página', () => {
  const T = (...f) => f.map((x) => x.join('\t')).join('\n');
  const enc = ['Item', 'Descripción', 'Und.', 'Metrado', 'Precio S/', 'Parcial S/'];
  const pagina = (n) => [['S10', '', '', '', 'Página', n], ['', 'Presupuesto'], ['Presupuesto', '0201001', 'EDIFICIO 2024'], ['Cliente', 'INMOBILIARIA SAC', '', 'Costo al', '', '15/03/2024'], enc];
  const a = [['01', 'ESTRUCTURAS', '', '', '', '25,362.10'], ['01.01', 'CONCRETO EN ZAPATAS', 'm3', '45.20', '385.50', '17,424.60']], b = [['01.02', 'ACERO FY=4200', 'kg', '1,250.00', '6.35', '7,937.50'], ['', 'COSTO DIRECTO', '', '', '', '25,362.10']];
  const r = leerPartidas(T(...pagina('1'), ...a, ...pagina('2'), ...b));
  assert.deepEqual(r.partidas, [{ descripcion: 'CONCRETO EN ZAPATAS', unidad: 'm3', cantidad: 45.2, precio: 385.5 }, { descripcion: 'ACERO FY=4200', unidad: 'kg', cantidad: 1250, precio: 6.35 }]);
  assert.deepEqual([r.filas, r.errores], [[7, 13], []]);
  // Una partida a medio llenar al final de la página no desaparece sin avisar.
  const sin = (c, p) => leerPartidas(T(...pagina('1'), ...a, ['01.03', 'ENCOFRADO', 'm2', c, p, ''], ...pagina('2'), ...b)).errores;
  for (const [c, p] of [['', ''], ['', '45.20'], ['12', '']]) assert.deepEqual(sin(c, p).map((e) => e.fila), [8], `${c}|${p}`);
  // Lo que ya era una partida no se pierde porque más abajo haya un encabezado.
  assert.equal(leerPartidas(T(['Excavación', 'm3', '10', '35.5'], enc, ...a)).partidas.length, 2);
  // Otro orden y otros nombres: Presto y una hoja en portugués.
  assert.deepEqual(leerPartidas(T(['Obra 27'], ['Código', 'Nat', 'Ud', 'Resumen', 'CanPres', 'PrPres', 'ImpPres'], ['01.01', 'Partida', 'm³', 'Hormigón HA-25', '45,20', '120,50', '5.446,60'])).partidas, [{ descripcion: 'Hormigón HA-25', unidad: 'm³', cantidad: 45.2, precio: 120.5 }]);
  assert.deepEqual(leerPartidas(T(['Item', 'Descrição', 'Un', 'Quant.', 'Preço unitário', 'Preço total'], ['1.1', 'Concreto fck 25', 'm³', '45,20', '512,30', '23.155,96'])).partidas, [{ descripcion: 'Concreto fck 25', unidad: 'm³', cantidad: 45.2, precio: 512.3 }]);
});
