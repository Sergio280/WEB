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
