// Visor IFC: lectura del modelo, lo que se envía y el Excel (app-v2/src/cuenta).
// Lo que necesita web-ifc, three.js o write-excel-file se salta si app-v2 no tiene sus dependencias.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { esPieza, familia, marcaDe, materialesIniciales, pareceConcreto, parecePrefabricada, sinMedir } from '../app-v2/src/cuenta/ifc/concreto.js';
import { medirModelo } from '../app-v2/src/cuenta/ifc/envio.js';
import { parteAjena } from '../app-v2/src/cuenta/ifc/solido.js';
import { sobreElTerreno } from '../app-v2/src/cuenta/ifc/terreno.js';
import { aligeradas, sobreLamina } from '../app-v2/src/cuenta/ifc/losas.js';
import { TEXTOS } from '../app-v2/src/cuenta/textos.js';

const deApp = new URL('../app-v2/', import.meta.url);
const skip = !fs.existsSync(new URL('node_modules/web-ifc', deApp)) && 'faltan las dependencias de app-v2';
const cerca = (a, b, e = 2e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const caja = (e) => [0, 1, 2].map((k) => { const v = e.cuerpos.flatMap((c) => [...c.v].filter((_, i) => i % 3 === k)); return [Math.min(...v), Math.max(...v)]; });

test('reconoce el concreto vaciado en obra por su nombre', () => {
  for (const s of ["Concreto f'c=210 kg/cm²", 'Hormigón armado', 'CONCRETE/280', 'Concrete - Cast In Situ', 'Stahlbeton - Ortbeton', 'Concreto Armado', 'C25/30', 'Béton armé', 'Hº Aº',
    'AWF02-C25-30-WU-BIM', 'HA-25/B/20/IIa', 'H30', 'Fck = 25 MPa', '280 kg/cm2', '4000 psi', 'Żelbet', 'Железобетон B25', '混凝土 C30', 'コンクリート-構造2', 'Bê tông cốt thép', 'Betong Plasstøpt', 'Calcestruzzo armato']) assert.ok(pareceConcreto(s), s);
  for (const s of ['', 'Ladrillo', 'Masonry - Concrete Block', 'Bloque de concreto', 'Beton - Estrich', 'Concrete - Precast', 'Stahlbeton - Fertigbeton', 'STEEL/S235JR', 'Vidrio', 'Tarrajeo',
    'Porenbeton', 'Béton cellulaire', 'Concreto celular autoclavado', 'Газобетон', 'Concreto asfáltico', 'Asphalt, Bitumen Concrete', 'Betonstein', 'Blocchi di calcestruzzo', 'Bloco de concreto', 'Concrete Roof Tile', 'concrete_reinforced_prefab', '预制混凝土', 'Béton préfabriqué', 'Madera C24', 'Acero fy=4200 kg/cm2', 'Steel 60000 psi', 'Metal - Steel - 345 MPa']) assert.ok(!pareceConcreto(s), s);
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

test('una pieza genérica puede marcarse como ya puesta; la de concreto, no', () => {
  const e = (tipo, material, categoria = '', nombre = 'Ladrillo de techo 30x30x15:345678') => ({ tipo, material, categoria, nombre });
  assert.ok(esPieza(e('IfcBuildingElementProxy', ''))); assert.ok(esPieza(e('IfcPlate', 'Acero')));
  assert.ok(!esPieza(e('IfcBuildingElementProxy', 'Concreto')));   // de esa se avisa: falta medirla
  assert.ok(!esPieza(e('IfcWall', 'Ladrillo', 'muros'))); assert.ok(!esPieza(e('IfcWindow', '')));
  assert.equal(marcaDe(e('IfcBuildingElementProxy', '')), 'Ladrillo de techo 30x30x15');
  assert.equal(marcaDe(e('IfcBuildingElementProxy', 'Arcilla')), 'Arcilla');
  assert.equal(marcaDe(e('IfcWall', '', 'muros')), '');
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
  // Del muro de 25 cm solo son concreto 22: lo demás es tarrajeo.
  cerca(de('Placa').ajeno, 0.12); assert.equal(de('Columna').ajeno, undefined);
  // En milímetros en el archivo; la columna va de (0.6, 0.6, 0.5) a (0.9, 0.9, 3.5).
  caja(de('Columna')).forEach(([a, b], k) => { cerca(a, [0.6, 0.6, 0.5][k]); cerca(b, [0.9, 0.9, 3.5][k]); });
  caja(de('Muro')).forEach(([a, b], k) => { cerca(a, [7.85, 0, 0.5][k]); cerca(b, [8, 3, 3][k]); });   // girado 90°

  const esConcreto = (e) => materialesIniciales(elementos).has(e.material);
  const envios = [];
  const pedir = async (datos) => { envios.push(datos); return respuesta(datos); };
  await medirModelo(elementos, esConcreto, () => true, pedir);
  assert.deepEqual(envios[0].elementos.map((e) => e.c).sort(), ['cimentacion', 'columnas', 'muros', 'vigas']);
  // Solo la planta 1: la zapata va como contexto porque la columna nace en ella.
  const piso = await medirModelo(elementos, esConcreto, (e) => e.planta === 1, pedir);
  assert.deepEqual(envios[1].elementos.map((e) => [e.c, !!e.x]).sort(), [['cimentacion', true], ['columnas', false], ['muros', false], ['vigas', false]]);
  assert.deepEqual(piso.medidos.map((e) => e.nombre), elementos.filter((e) => e.planta === 1 && esConcreto(e)).map((e) => e.nombre));
  // El ladrillo marcado como ya puesto viaja si toca lo que se mide, pero no se mide.
  const ladrillo = (e) => e.material.startsWith('Ladrillo');
  await medirModelo(elementos, esConcreto, () => true, pedir, undefined, undefined, ladrillo);
  assert.ok(envios[2].elementos.every((e) => e.c !== 'previo'));   // aquí el muro está suelto
  const pegado = elementos.map((e) => (ladrillo(e) ? { ...e, cuerpos: de('Columna').cuerpos } : e));
  const con = await medirModelo(pegado, esConcreto, () => true, pedir, undefined, undefined, ladrillo);
  assert.deepEqual(envios[3].elementos.filter((e) => e.x).map((e) => e.c), ['previo']);
  assert.ok(con.medidos.length === 4 && con.medidos.every(esConcreto));
  // Lo que viaja es geometría: ni nombres, ni materiales, ni plantas.
  assert.ok(!/Zapata|Columna|Concreto|Ladrillo|Piso|nombre|material/.test(JSON.stringify(envios)));
});

// Hace de servidor: el área de cada elemento es cuántos viajan con él, y su paño lleva su categoría.
function respuesta({ elementos }) {
  const propios = elementos.map((e, i) => [e, i]).filter(([e]) => !e.x);
  return {
    completo: true, areaM2: propios.length, volumenM3: 1, volumenCompartidoM3: 0.5,
    categorias: [...new Set(propios.map(([e]) => e.c))].map((c) => ({ categoria: c, elementos: propios.filter(([e]) => e.c === c).length, costadosM2: 1, fondosM2: 2, volumenM3: 3 })),
    elementos: propios.map(([e]) => ({ costadosM2: e.m[0].v[0] })), abiertos: propios.filter(([e]) => e.c === 'vigas').map(([, i]) => i),
    panos: propios.map(([e, i]) => ({ e: i, f: 0, p: [[e.m[0].v[0]]] })),
  };
}

test('un saliente va con su pieza y el descanso con su escalera', { skip }, async () => {
  const W = await import(new URL('node_modules/web-ifc/web-ifc-api-node.js', deApp));
  const { AJUSTES, leerIfc } = await import('../app-v2/src/cuenta/ifc/leerIfc.js');
  const api = new W.IfcAPI(); await api.Init();
  const base = fs.readFileSync(new URL('datos/estructura.ifc', import.meta.url), 'latin1');
  // Las mismas formas de la columna y la zapata, en otro sitio.
  const ifc = base.replace(/ENDSEC;\s*END-ISO/, `#200=IFCPROJECTIONELEMENT('0aaaaaaaaaaaaaaaaaaaaa',$,'M\\X2\\00E9\\X0\\nsula',$,$,#157,#54,$,$);
#201=IFCRELPROJECTSELEMENT('0aaaaaaaaaaaaaaaaaaaab',$,$,$,#45,#200);
#202=IFCSTAIR('0aaaaaaaaaaaaaaaaaaaac',$,'Escalera',$,$,$,$,$,$);
#203=IFCSLAB('0aaaaaaaaaaaaaaaaaaaad',$,'Descanso',$,$,#157,#32,$,.FLOOR.);
#205=IFCSLAB('0aaaaaaaaaaaaaaaaaaaaf',$,'Suelo:Falso piso 10 cm:1234',$,$,#157,#32,$,.FLOOR.);
#204=IFCRELAGGREGATES('0aaaaaaaaaaaaaaaaaaaae',$,$,$,#202,(#203));
ENDSEC;
END-ISO`);
  const { elementos, sinForma } = leerIfc(api, api.OpenModel(new Uint8Array(Buffer.from(ifc, 'latin1')), { ...AJUSTES, COORDINATE_TO_ORIGIN: false }));
  const de = (n) => elementos.find((e) => e.nombre.includes(n));
  assert.deepEqual([de('Ménsula').categoria, de('Ménsula').material, de('Ménsula').planta, de('Ménsula').nombre], ['columnas', "Concreto f'c=210 kg/cm²", 1, 'Columna C-1 · Ménsula']);
  assert.equal(elementos.filter((e) => e.categoria === 'columnas').length, 2);   // la columna sigue estando
  assert.equal(de('Descanso').categoria, 'escaleras');
  assert.equal(de('Zapata').categoria, 'cimentacion');
  assert.equal(de('Falso piso').categoria, 'cimentacion');   // solo el borde
  assert.equal(sinForma, 0);
});

/** Una caja; con `sube`, inclinada esa altura por metro. */
const bloque = (x0, y0, z0, x1, y1, z1, sube = 0) => {
  const v = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  return { v: Float32Array.from([z0, z1].flatMap((z) => v.flatMap(([x, y]) => [x, y, z + sube * x]))),
    t: Uint32Array.of(0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7) };
};

test('distingue la losa aligerada dibujada maciza de la que trae sus viguetas', () => {
  const losa = (nombre, ...cuerpos) => ({ nombre, cuerpos }), redondo = (r) => ({ ...r, volumen: +r.volumen.toFixed(2), real: +r.real.toFixed(2) });
  const maciza = losa('Suelo:Losa aligerada 20 cm:1234', bloque(0, 0, 3, 10, 10, 3.2));
  assert.deepEqual(redondo(aligeradas([maciza])), { macizas: 1, nervadas: 0, volumen: 20, real: 8.75 });   // 0,0875 m³ por m²
  assert.deepEqual(redondo(aligeradas([maciza, losa('Losa maciza', bloque(0, 0, 3, 10, 10, 3.2))])), { macizas: 1, nervadas: 0, volumen: 20, real: 8.75 });
  // Inclinada: el espesor es el suyo, no lo que sube.
  const techo = aligeradas([losa('Aligerado inclinado', bloque(0, 0, 3, 10, 10, 3.2, 0.5))]);
  assert.equal(techo.macizas, 1); cerca(techo.volumen, 20, 0.01);
  // Con sus viguetas cada 40 cm.
  const viguetas = Array.from({ length: 25 }, (_, i) => bloque(0.4 * i, 0, 3, 0.4 * i + 0.1, 10, 3.15));
  assert.deepEqual(redondo(aligeradas([losa('Losa aligerada', bloque(0, 0, 3.15, 10, 10, 3.2), ...viguetas)])), { macizas: 0, nervadas: 1, volumen: 0, real: 0 });
  // De otro tipo: se avisa sin dar una cifra que no le toca.
  assert.deepEqual(redondo(aligeradas([maciza, losa('Losa reticular', bloque(0, 0, 0, 10, 10, 0.4))])), { macizas: 2, nervadas: 0, volumen: 60, real: 0 });
  assert.equal(aligeradas([losa('Ribbed slab', bloque(0, 0, 0, 1, 1, 0.2)), losa('Laje nervurada', bloque(0, 0, 0, 1, 1, 0.2)), losa('Losa nervada', bloque(0, 0, 0, 1, 1, 0.2))]).macizas, 3);
});

test('losas sobre lámina de acero y piezas prefabricadas', () => {
  const e = (nombre, extra) => ({ id: 1, nombre, categoria: 'losas', cuerpos: [bloque(0, 0, 3, 4, 5, 3.12)], ...extra });
  assert.ok(parecePrefabricada(e('Losa alveolar prefabricada'))); assert.ok(parecePrefabricada(e('Hollow Core Plank'))); assert.ok(parecePrefabricada(e('Vigueta pretensada - Prelosa')));
  assert.ok(!parecePrefabricada(e('Losa maciza 20cm'))); assert.ok(!parecePrefabricada(e('Losa presforzada')));
  const medidos = [e('Losacero', { lamina: true }), e('Losa maciza')];
  assert.deepEqual(sobreLamina({ medidos, elementos: [{ fondosM2: 19.5 }, { fondosM2: 20 }] }), { cuantas: 1, fondoM2: 19.5 });
  const sinDetalle = sobreLamina({ medidos, elementos: null });   // en la prueba gratuita no llegan las medidas de cada uno
  assert.equal(sinDetalle.cuantas, 1); assert.ok(Math.abs(sinDetalle.fondoM2 - 20) < 0.01);
  assert.equal(sobreLamina({ medidos: [e('Losacero', { lamina: true, categoria: 'cimentacion' })], elementos: null }).cuantas, 0);
});

test('las capas que no son concreto se descuentan, si están dibujadas', async () => {
  const capas = { concreto: 0.15, total: 0.25 }, de = (categoria, ...m) => parteAjena({ categoria, cuerpos: [bloque(...m)] }, capas);
  cerca(de('muros', 0, 0, 0, 5, 0.25, 3), 0.4); cerca(de('muros', 0, 0, 0, 0.4, 0.25, 3), 0.4);   // largo o corto
  assert.equal(de('muros', 0, 0, 0, 5, 0.15, 3), 0);                                            // solo viene el núcleo
  cerca(de('losas', 0, 0, 0, 5, 5, 0.25), 0.4); cerca(de('cimentacion', 0, 0, 0, 5, 5, 0.25, 0.1), 0.4);
  assert.equal(de('losas', 0, 0, 0, 5, 5, 0.15), 0);
  assert.equal(de('columnas', 0, 0, 0, 0.25, 0.25, 3), 0);                                       // sus capas la rodean: no hay un espesor

  const elementos = [{ nombre: 'con capas', categoria: 'muros', ajeno: 0.4, cuerpos: [bloque(0, 0, 0, 5, 0.25, 4)] }, { nombre: 'sin', categoria: 'muros', cuerpos: [bloque(0, 9, 0, 5, 9.25, 4)] }];
  const servidor = (completo) => async () => ({
    completo, categorias: [{ categoria: 'muros', elementos: 2, costadosM2: 84, fondosM2: 0, volumenM3: 10 }], areaM2: 84, volumenM3: 10, volumenCompartidoM3: 0, abiertos: [], panos: [],
    elementos: completo ? [5, 5].map((volumenM3) => ({ costadosM2: 42, fondosM2: 0, volumenM3 })) : null,
  });
  for (const completo of [true, false]) {   // con licencia de pago y en la prueba, que no recibe cada elemento
    const r = await medirModelo(elementos, () => true, () => true, servidor(completo));
    cerca(r.volumenM3, 8); cerca(r.categorias[0].volumenM3, 8); cerca(r.ajenoM3, 2); assert.equal(r.ajenos, 1); assert.equal(r.areaM2, 84);
    if (completo) assert.deepEqual(r.elementos.map((e) => +e.volumenM3.toFixed(3)), [3, 5]);
  }
});

test('una viga de cimentación se reconoce por su nombre, y se puede deshacer', { skip }, async () => {
  const W = await import(new URL('node_modules/web-ifc/web-ifc-api-node.js', deApp));
  const { AJUSTES, leerIfc } = await import('../app-v2/src/cuenta/ifc/leerIfc.js');
  const api = new W.IfcAPI(); await api.Init();
  const ifc = fs.readFileSync(new URL('datos/estructura.ifc', import.meta.url), 'latin1');
  const viga = (nombre) => leerIfc(api, api.OpenModel(new Uint8Array(Buffer.from(ifc.replace("'Viga V-1'", `'${nombre}'`), 'latin1')), AJUSTES)).elementos.find((e) => e.nombre.startsWith(nombre));
  assert.deepEqual(['Viga V-1', 'Viga solera VS-1', 'Viga de cimentacion VC-1', 'Grade beam GB-1'].map((n) => [viga(n).categoria, viga(n).suelo]),
    [['vigas', undefined], ['vigas', undefined], ['cimentacion', 'vigas'], ['cimentacion', 'vigas']]);
});

test('los tableros de encofrado que ya trae el modelo no se miden como muros', { skip }, async () => {
  const W = await import(new URL('node_modules/web-ifc/web-ifc-api-node.js', deApp));
  const { AJUSTES, leerIfc } = await import('../app-v2/src/cuenta/ifc/leerIfc.js');
  const api = new W.IfcAPI(); await api.Init();
  const ifc = fs.readFileSync(new URL('datos/estructura.ifc', import.meta.url), 'latin1')
    .replace("'Muro de ladrillo'", "'Muro b\\X\\E1sico:Encofrado 18mm:345678'").replace("'Placa PL-1'", "'Placa encofrada a dos caras'");
  const { elementos } = leerIfc(api, api.OpenModel(new Uint8Array(Buffer.from(ifc, 'latin1')), AJUSTES));
  const de = (n) => elementos.find((e) => e.nombre.startsWith(n));
  assert.equal(de('Muro básico:Encofrado 18mm').categoria, '');
  assert.equal(de('Placa encofrada').categoria, 'muros');   // es de concreto: el nombre habla de cómo se hizo
});

test('reconoce la losa apoyada en el terreno, y solo esa', () => {
  let id = 0;
  const pieza = (categoria, x0, y0, z0, x1, y1, z1) => ({ id: ++id, categoria, cuerpos: [{ v: Float32Array.of(x0, y0, z0, x1, y1, z1) }] });
  const columnas = (z0, z1) => [[0, 0], [10, 0], [0, 10], [10, 10]].map(([x, y]) => pieza('columnas', x, y, z0, x + 0.3, y + 0.3, z1));
  const suelos = (...grupos) => { const e = grupos.flat(), s = sobreElTerreno(e); return e.filter((x) => s.has(x.id)).map((x) => x.cuerpos[0].v[2]); };
  const solera = () => pieza('losas', 0, 0, -0.2, 10.3, 10.3, 0), piso = (z) => pieza('losas', 0, 0, z, 10.3, 10.3, z + 0.2);
  // Zapatas a 1,5 m, solera, dos plantas y azotea.
  const casa = () => [pieza('cimentacion', -0.5, -0.5, -2, 0.8, 0.8, -1.5), columnas(-1.5, 2.8), solera(), piso(2.8), columnas(3, 5.8), piso(5.8)].flat();
  const cerca0 = (v) => v.map((z) => Math.round(z * 10) / 10);
  assert.deepEqual(cerca0(suelos(casa())), [-0.2]);
  // Un foso de ascensor: también está en el suelo, y no cambia lo que se piensa de la solera.
  const foso = [pieza('losas', 4, 4, -3.2, 6, 6, -3), pieza('muros', 4, 4, -3, 4.2, 6, -0.2)];
  assert.ok(cerca0(suelos(casa(), columnas(-1.5, 2.8), columnas(-1.5, 2.8), foso)).includes(-0.2));
  // Un balcón sin nada debajo, pegado a un muro que sigue hacia arriba y hacia abajo.
  assert.deepEqual(suelos([pieza('muros', 0, 0, 0, 10, 0.2, 2.8), pieza('muros', 0, 0, 3, 10, 0.2, 5.8), pieza('losas', 0, -1.5, 2.8, 10, 0, 3)]), []);
  // Una azotea con muchos parapetos sobre cuatro columnas.
  assert.deepEqual(suelos(columnas(0, 2.8), piso(2.8), Array.from({ length: 50 }, (_, i) => pieza('muros', i / 5, 0, 3, i / 5 + 0.2, 0.2, 4.2))), []);
  // Las vigas que unen las zapatas y las que quedan bajo la solera, sí; las de la planta de arriba, no.
  const viga = (z0, z1) => pieza('vigas', 0.3, 0, z0, 10, 0.3, z1);
  assert.deepEqual(cerca0(suelos([...casa(), pieza('cimentacion', 9.5, -0.5, -2, 10.8, 0.8, -1.5), viga(-1.9, -1.5), viga(-0.8, -0.2), viga(2.3, 2.8)])), [-0.2, -1.9, -0.8]);
  // Un contrapiso en la planta alta cuenta como cimentación, pero no mete en el suelo a la viga que tiene debajo.
  assert.deepEqual(cerca0(suelos([...casa(), viga(2.3, 2.8), pieza('cimentacion', 0, 0, 3, 10.3, 10.3, 3.05)])), [-0.2]);
  // Una losa suelta, o la tapa de unas columnas: nada sigue por encima.
  assert.deepEqual(suelos([piso(0)]), []);
  assert.deepEqual(suelos(columnas(0, 1), piso(1)), []);
});

test('un modelo grande va por trozos y se suma como uno solo', async () => {
  const cubo = (x, z) => ({ v: Float32Array.from([x, 0, z, x + 1, 0, z, x, 1, z, x, 0, z + 1]), t: Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]) });
  const elementos = Array.from({ length: 30 }, (_, i) => ({ nombre: `e${i}`, categoria: i % 3 ? 'vigas' : 'losas', cuerpos: [cubo((i * 7) % 10, Math.floor(i / 10) * 3)] }));
  const ver = async (limites, falla = () => false) => {
    const envios = [], avances = [];
    const r = await medirModelo(elementos, () => true, () => true, async (d, sigue) => {
      if (falla(d)) throw Object.assign(new Error(), { codigo: 'modelo_grande' });
      envios.push([d, sigue]); return respuesta(d);
    }, (i, n) => avances.push([i, n]), limites);
    return { r, envios, avances };
  };
  const uno = await ver(), varios = await ver({ elementos: 7, bytes: 1e6 }), partido = await ver(undefined, (d) => d.elementos.filter((e) => !e.x).length > 8);
  assert.equal(uno.envios.length, 1);
  assert.deepEqual(varios.avances, [[1, 5], [2, 5], [3, 5], [4, 5], [5, 5]]);
  assert.deepEqual(varios.envios.map(([, s]) => s), [false, true, true, true, true]);
  assert.ok(varios.envios.some(([d]) => d.elementos.some((e) => e.x)));          // con los vecinos que tapan
  assert.ok(partido.envios.length > 3);                                          // el servidor no pudo: a la mitad
  for (const { r } of [varios, partido]) {
    assert.deepEqual(r.medidos.map((e) => e.nombre), elementos.map((e) => e.nombre));
    assert.deepEqual(r.elementos, uno.r.elementos); assert.deepEqual(r.abiertos, uno.r.abiertos); assert.equal(r.areaM2, 30);
    for (const p of r.panos) assert.equal(p.p[0][0], r.elementos[p.e].costadosM2);
    assert.deepEqual(r.categorias.map((c) => [c.categoria, c.elementos]), [['vigas', 20], ['losas', 10]]);
  }
  await assert.rejects(ver({ elementos: 1, bytes: 1e6 }), { codigo: 'modelo_grande' });   // pasaría de 20 trozos
});

test('el envío une vértices y usa enteros relativos al primero', async () => {
  const cuerpo = { v: Float32Array.from([1, 2, 3, 2, 2, 3, 2, 3, 3, 1, 2, 3, 2, 3, 3, 1, 3, 3.00001]), t: Uint32Array.from([0, 1, 2, 3, 4, 5, 0, 3, 1]) };
  let datos;
  await medirModelo([{ categoria: 'losas', cuerpos: [cuerpo] }], () => true, () => true, async (d) => { datos = d; return respuesta(d); });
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
  const titulo = ['Torre A', 'Todo el modelo', '1 de enero de 2027'];
  const [resumen, pisos, detalle] = hojasEncofrado(salida, medidos, [{ nombre: 'Piso 1' }], TEXTOS.es.modelo, titulo);
  const valores = (h) => h.data.map((f) => f.map((c) => c.value));
  assert.deepEqual(valores(resumen).slice(0, 4), [...titulo.map((x) => [x]), []]);
  assert.deepEqual(valores(pisos).slice(5), [['Piso 1', 'Columnas', 1, 3.45, 0, 3.45, 0.255], ['—', 'Vigas', 1, 5.15, 1.5, 6.65, 0.75]]);
  assert.equal(hojasEncofrado(salida, medidos.map((e) => ({ ...e, planta: 0 })), [{ nombre: 'Piso 1' }], TEXTOS.es.modelo, titulo).length, 2);   // una sola planta: sobra esa hoja
  assert.deepEqual(valores(resumen)[7], ['Total', 2, 8.6, 1.5, 10.1, 1.005]);
  assert.deepEqual(valores(detalle).slice(5), [['=C-1', 'Columnas', 'Concreto', 'Piso 1', 3.45, 0, 3.45, 0.255], ['IFCBEAM', 'Vigas', '—', '—', 5.15, 1.5, 6.65, 0.75]]);
  assert.equal(detalle.data[5][0].type, undefined);   // texto, nunca fórmula
});
