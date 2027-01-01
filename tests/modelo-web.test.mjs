// Visor IFC: lectura del modelo, lo que se envía y el Excel (app-v2/src/cuenta).
// Lo que necesita web-ifc, three.js o write-excel-file se salta si app-v2 no tiene sus dependencias.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { familia, materialesIniciales, pareceConcreto, sinMedir } from '../app-v2/src/cuenta/ifc/concreto.js';
import { prepararEnvio } from '../app-v2/src/cuenta/ifc/envio.js';
import { TEXTOS } from '../app-v2/src/cuenta/textos.js';

const deApp = new URL('../app-v2/', import.meta.url);
const skip = !fs.existsSync(new URL('node_modules/web-ifc', deApp)) && 'faltan las dependencias de app-v2';
const cerca = (a, b, e = 2e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const caja = (e) => [0, 1, 2].map((k) => { const v = e.cuerpos.flatMap((c) => [...c.v].filter((_, i) => i % 3 === k)); return [Math.min(...v), Math.max(...v)]; });

test('reconoce el concreto vaciado en obra por su nombre', () => {
  for (const s of ["Concreto f'c=210 kg/cm²", 'Hormigón armado', 'CONCRETE/280', 'Concrete - Cast In Situ', 'Stahlbeton - Ortbeton', 'Concreto Armado', 'C25/30', 'Béton armé', 'Hº Aº']) assert.ok(pareceConcreto(s), s);
  for (const s of ['', 'Ladrillo', 'Masonry - Concrete Block', 'Bloque de concreto', 'Beton - Estrich', 'Concrete - Precast', 'Stahlbeton - Fertigbeton', 'STEEL/S235JR', 'Vidrio', 'Tarrajeo']) assert.ok(!pareceConcreto(s), s);
  const e = (material, categoria = 'muros') => ({ material, categoria });
  assert.deepEqual([...materialesIniciales([e('Concreto'), e(''), e('Ladrillo'), e('Concreto', '')])], ['Concreto']);
  assert.deepEqual([...materialesIniciales([e(''), e('Ladrillo')])], ['']);   // sin pistas: lo que no tiene material
});

test('dice qué concreto no se mide', () => {
  const m = new Set(['C30']), e = (tipo, material, categoria = '') => sinMedir({ tipo, material, categoria }, m);
  assert.equal(e('IfcBuildingElementProxy', 'Concreto'), 'otros');
  assert.equal(e('IfcRampFlight', 'Hormigón'), 'otros');
  assert.equal(e('IfcPile', 'C30', 'pilotes'), 'pilotes');
  assert.equal(e('IfcPile', 'Acero', 'pilotes'), '');
  assert.equal(e('IfcWindow', 'Concreto'), '');               // un alféizar no es estructura
  assert.equal(e('IfcBuildingElementProxy', 'Grout'), '');
  assert.equal(e('IfcColumn', 'Concreto', 'columnas'), '');   // esta ya sale en la lista de materiales
});

test('los elementos iguales se reconocen sin el número que añade Revit', () => {
  const e = (nombre, material = 'Concreto', tipo = 'IFCWALL') => familia({ nombre, material, tipo });
  assert.equal(e('Muro básico:Placa 20:345678'), e('Muro básico:Placa 20:345999'));
  assert.notEqual(e('Muro básico:Placa 20:345678'), e('Muro básico:Placa 25:345678'));
  assert.notEqual(e('Muro 20'), e('Muro 25'));                 // aquí el número es la medida
  assert.notEqual(e('V-1'), e('V-1', 'Acero'));
  assert.notEqual(e('V-1'), e('V-1', 'Concreto', 'IFCBEAM'));
});

test('lee el IFC: metros, Z hacia arriba, material, planta y categoría', { skip }, async () => {
  const W = await import(new URL('node_modules/web-ifc/web-ifc-api-node.js', deApp));
  const { AJUSTES, leerIfc } = await import('../app-v2/src/cuenta/ifc/leerIfc.js');
  const api = new W.IfcAPI(); await api.Init();
  const { elementos, plantas } = leerIfc(api, api.OpenModel(new Uint8Array(fs.readFileSync(new URL('datos/estructura.ifc', import.meta.url))), { ...AJUSTES, COORDINATE_TO_ORIGIN: false }));
  const de = (n) => elementos.find((e) => e.nombre.startsWith(n));
  assert.deepEqual(plantas.map((p) => p.nombre), ['Cimentación', 'Piso 1']);
  assert.deepEqual(['Zapata', 'Columna', 'Viga', 'Muro', 'Placa'].map((n) => [de(n).categoria, de(n).material, de(n).planta]), [
    ['cimentacion', "Concreto f'c=210 kg/cm²", 0],   // es una losa, pero se llama zapata
    ['columnas', "Concreto f'c=210 kg/cm²", 1],      // el material está en su tipo
    ['vigas', "Concreto f'c=210 kg/cm²", 1],
    ['muros', 'Ladrillo King Kong', 1],              // la capa más gruesa
    ['muros', 'Hormigón armado C25/30', 1],
  ]);
  assert.equal(elementos.filter((e) => e.categoria).length, 5);   // la puerta solo se dibuja
  // En milímetros en el archivo; la columna va de (0.6, 0.6, 0.5) a (0.9, 0.9, 3.5).
  caja(de('Columna')).forEach(([a, b], k) => { cerca(a, [0.6, 0.6, 0.5][k]); cerca(b, [0.9, 0.9, 3.5][k]); });
  caja(de('Muro')).forEach(([a, b], k) => { cerca(a, [7.85, 0, 0.5][k]); cerca(b, [8, 3, 3][k]); });   // girado 90°

  const esConcreto = (e) => materialesIniciales(elementos).has(e.material);
  const todo = prepararEnvio(elementos, esConcreto, () => true);
  assert.deepEqual(todo.datos.elementos.map((e) => e.c).sort(), ['cimentacion', 'columnas', 'muros', 'vigas']);
  // Solo la planta 1: la zapata va como contexto porque la columna nace en ella.
  const piso = prepararEnvio(elementos, esConcreto, (e) => e.planta === 1);
  assert.deepEqual(piso.datos.elementos.map((e) => [e.c, !!e.x]), [['columnas', false], ['vigas', false], ['muros', false], ['cimentacion', true]].sort((a, b) => piso.datos.elementos.findIndex((e) => e.c === a[0]) - piso.datos.elementos.findIndex((e) => e.c === b[0])));
  assert.equal(piso.medidos.at(-1).nombre, 'Zapata Z-1');
  // Lo que viaja es geometría: ni nombres, ni materiales, ni plantas.
  assert.ok(!/Zapata|Columna|Concreto|Piso|nombre|material/.test(JSON.stringify(piso.datos)));
});

test('el envío une vértices y usa enteros relativos al primero', () => {
  const cuerpo = { v: Float32Array.from([1, 2, 3, 2, 2, 3, 2, 3, 3, 1, 2, 3, 2, 3, 3, 1, 3, 3.00001]), t: Uint32Array.from([0, 1, 2, 3, 4, 5, 0, 3, 1]) };
  const { datos } = prepararEnvio([{ categoria: 'losas', cuerpos: [cuerpo] }], () => true, () => true);
  assert.deepEqual(datos.elementos, [{ c: 'losas', m: [{ v: [10000, 20000, 30000, 10000, 0, 0, 10000, 10000, 0, 0, 10000, 0], t: [0, 1, 2, 0, 2, 3] }] }]);
});

test('un paño con hueco se triangula mirando hacia fuera', { skip }, async () => {
  const { triangular } = await import('../app-v2/src/cuenta/ifc/escena.js');
  const m = (...p) => p.flat().map((x) => x * 1e4);
  // Fondo de losa de 4×3 con un hueco de 1×1, visto desde abajo; y un costado vertical.
  const casos = [
    [[m([0, 0, 3], [0, 3, 3], [4, 3, 3], [4, 0, 3]), m([1, 1, 3], [2, 1, 3], [2, 2, 3], [1, 2, 3])], [0, 0, -1], 11],
    [[m([0, 5, 0], [0, 5, 2], [3, 5, 2], [3, 5, 0])], [0, 1, 0], 6],
  ];
  for (const [contornos, normal, area] of casos) {
    const { puntos, triangulos } = triangular(contornos);
    let suma = 0;
    for (let i = 0; i < triangulos.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => puntos[triangulos[i + k]].clone());
      const n = b.sub(a).cross(c.sub(a)), d = n.x * normal[0] + n.y * normal[1] + n.z * normal[2];
      assert.ok(d >= 0); suma += d / 2;
    }
    cerca(suma, area, 1e-9);
  }
});

test('Excel del encofrado: resumen con totales y una fila por elemento', { skip }, async () => {
  const { hojasEncofrado } = await import('../app-v2/src/cuenta/excelEncofrado.js');
  const salida = {
    areaM2: 10.1, volumenM3: 1.005,
    categorias: [{ categoria: 'columnas', elementos: 1, costadosM2: 3.45, fondosM2: 0, volumenM3: 0.255 }, { categoria: 'vigas', elementos: 1, costadosM2: 5.15, fondosM2: 1.5, volumenM3: 0.75 }],
    elementos: [{ costadosM2: 3.45, fondosM2: 0, volumenM3: 0.255 }, { costadosM2: 5.15, fondosM2: 1.5, volumenM3: 0.75 }],
  };
  const medidos = [{ nombre: '=C-1', tipo: 'IFCCOLUMN', categoria: 'columnas', material: 'Concreto', planta: 0 }, { nombre: '', tipo: 'IFCBEAM', categoria: 'vigas', material: '', planta: -1 }];
  const [resumen, detalle] = hojasEncofrado(salida, medidos, [{ nombre: 'Piso 1' }], TEXTOS.es.modelo);
  const valores = (h) => h.data.map((f) => f.map((c) => c.value));
  assert.deepEqual(valores(resumen)[3], ['Total', 2, 8.6, 1.5, 10.1, 1.005]);
  assert.deepEqual(valores(detalle).slice(1), [['=C-1', 'Columnas', 'Concreto', 'Piso 1', 3.45, 0, 3.45, 0.255], ['IFCBEAM', 'Vigas', '—', '—', 5.15, 1.5, 6.65, 0.75]]);
  assert.equal(detalle.data[1][0].type, undefined);   // texto, nunca fórmula
});
