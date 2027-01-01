// Lee IFC de verdad con web-ifc: un pórtico de dos columnas y una viga, escrito de varias formas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { abrirIfcZip } from '../app-v2/src/cuenta/ifc/ifczip.js';
import { listaDeBarras } from '../app-v2/src/cuenta/acero.js';
import { leerTabla } from '../app-v2/src/cuenta/leerTabla.js';

const NODO = new URL('../app-v2/node_modules/web-ifc/web-ifc-api-node.js', import.meta.url);
const skip = !existsSync(NODO) && 'falta npm install en app-v2';
const { IfcAPI } = skip ? {} : await import(NODO);
const { leerIfc, AJUSTES } = skip ? {} : await import('../app-v2/src/cuenta/ifc/leerIfc.js');
const { largosDe } = skip ? {} : await import('../app-v2/src/cuenta/ifc/barras.js');

const CAJAS = [['IFCCOLUMN', 0, 0, 0, .3, .3, 3], ['IFCCOLUMN', 5.3, 0, 0, 5.6, .3, 3], ['IFCBEAM', .3, 0, 2.5, 5.3, .3, 3]];
const LIMA = [279431.237, 8667012.648, 154.35];   // UTM

const conversion = (nombre, metros) => `#8=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#7=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);\n#9=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(${metros}),#8);\n#10=IFCCONVERSIONBASEDUNIT(#7,.LENGTHUNIT.,'${nombre}',#9);`;
const PIE = 1 / 0.3048, PULGADA = 1 / 0.0254;
const UNIDADES = {
  1: '#10=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', 1000: '#10=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);',
  [PIE]: conversion('FOOT', 0.3048), [PULGADA]: conversion('INCH', 0.0254),
};

/** @param modo dónde van las coordenadas: 'emplazamiento' | 'brep' | 'extrusion' · @param k unidades por metro */
function escribir({ modo = 'extrusion', en = [0, 0, 0], k = 1, cajas = CAJAS, material = 'Concreto 210', antes = '' } = {}) {
  let n = 100; const lineas = [];
  const a = (s) => { lineas.push(`#${++n}=${s};`); return `#${n}`; };
  const f = (x) => (x * k).toFixed(6), punto = (...c) => a(`IFCCARTESIANPOINT((${c.map(f).join(',')}))`);
  const eje = (...c) => a(`IFCAXIS2PLACEMENT3D(${punto(...c)},$,$)`);
  const enSitio = modo === 'emplazamiento', d = enSitio ? [0, 0, 0] : en;
  const sitio = a(`IFCLOCALPLACEMENT($,${eje(...(enSitio ? en : [0, 0, 0]))})`);
  const forma = (c) => {
    const [x0, y0, z0, x1, y1, z1] = c.map((v, i) => v + d[i % 3]), planta = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    if (modo === 'brep') {
      const v = [z0, z1].flatMap((z) => planta.map((p) => punto(...p, z)));
      const caras = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
        .map((q) => a(`IFCFACE((${a(`IFCFACEOUTERBOUND(${a(`IFCPOLYLOOP((${q.map((i) => v[i])}))`)},.T.)`)}))`));
      return ['Brep', a(`IFCFACETEDBREP(${a(`IFCCLOSEDSHELL((${caras}))`)})`)];
    }
    const p = planta.map((q) => punto(...q)), linea = a(`IFCPOLYLINE((${[...p, p[0]]}))`);
    return ['SweptSolid', a(`IFCEXTRUDEDAREASOLID(${a(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${linea})`)},${eje(0, 0, z0)},${a('IFCDIRECTION((0.,0.,1.))')},${f(z1 - z0)})`)];
  };
  const ids = cajas.map(([tipo, ...c], i) => {
    const [rep, g] = forma(c), r = a(`IFCPRODUCTDEFINITIONSHAPE($,$,(${a(`IFCSHAPEREPRESENTATION(#20,'Body','${rep}',(${g}))`)}))`);
    return a(`${tipo}('${String(i).padStart(22, '0')}',$,'E${i}',$,$,${a(`IFCLOCALPLACEMENT(${sitio},${eje(0, 0, 0)})`)},${r},$,$)`);
  });
  a(`IFCRELASSOCIATESMATERIAL('${'1'.repeat(22)}',$,$,$,(${ids}),${a(`IFCMATERIAL('${material}',$,$)`)})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;
#1=IFCCARTESIANPOINT((0.,0.,0.));\n#2=IFCAXIS2PLACEMENT3D(#1,$,$);\n${UNIDADES[k]}
#11=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);\n#12=IFCUNITASSIGNMENT((#10,#11));\n#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#2,$);
#21=IFCPROJECT('${'2'.repeat(22)}',$,'P',$,$,$,$,(#20),#12);\n${antes}${lineas.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

async function leer(ifc) {
  return (await leerTodo(ifc)).elementos;
}
async function leerTodo(ifc) {
  const api = new IfcAPI(); await api.Init(); api.SetLogLevel(6);
  return leerIfc(api, api.OpenModel(new TextEncoder().encode(ifc), AJUSTES));
}
const medidas = (e) => [0, 1, 2].map((k) => { const c = e.cuerpos[0].v.filter((_, i) => i % 3 === k); return +(Math.max(...c) - Math.min(...c)).toFixed(3); });
const volumen = ({ cuerpos: [{ v, t }] }) => {
  let s = 0; const p = (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
  for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [p(t[i]), p(t[i + 1]), p(t[i + 2])]; s += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return s / 6;
};
const ESPERADO = { columnas: [.3, .3, 3], vigas: [5, .3, .5] };

test('el mismo pórtico en el origen o en UTM, en metros, milímetros, pies o pulgadas, mide igual', { skip }, async () => {
  for (const modo of ['emplazamiento', 'brep', 'extrusion']) for (const en of [[0, 0, 0], LIMA]) for (const k of [1, 1000, PIE, PULGADA]) {
    const e = await leer(escribir({ modo, en, k })), caso = `${modo} ${en} ×${k}`;
    assert.deepEqual(e.map((x) => x.categoria).sort(), ['columnas', 'columnas', 'vigas'], caso);
    for (const x of e) {
      assert.deepEqual(medidas(x), ESPERADO[x.categoria], caso);
      assert.ok(Math.abs(volumen(x) - ESPERADO[x.categoria].reduce((a, b) => a * b)) < 1e-3, `${caso}: caras hacia fuera`);
      assert.equal(x.material, 'Concreto 210');
    }
    assert.ok(Math.max(...e.flatMap((x) => Array.from(x.cuerpos[0].v, Math.abs))) < 1000, `${caso}: cerca del origen`);
  }
});

test('una columna suelta en el origen no manda la obra a miles de kilómetros', { skip }, async () => {
  const lejos = CAJAS.map(([t, ...c]) => [t, ...c.map((v, i) => v + LIMA[i % 3])]);
  const e = await leer(escribir({ cajas: [CAJAS[0], ...lejos] }));
  assert.equal(e.length, 4);
  const obra = e.filter((x) => x.nombre !== 'E0');
  for (const x of obra) {
    assert.deepEqual(medidas(x), ESPERADO[x.categoria]);
    assert.ok(x.cuerpos[0].v.every((v) => Math.abs(v) < 1000));
  }
});

test('lo que no tiene categoría conserva su nombre y su clase; el material, sin el número interno', { skip }, async () => {
  const [e] = await leer(escribir({ cajas: [['IFCBUILDINGELEMENTPROXY', 0, 0, 0, 1, 1, 1]], material: 'Hormig\\X2\\00F3\\X0\\n 2747937872' }));
  assert.deepEqual([e.categoria, e.nombre, e.tipo, e.material], ['', 'E0', 'IfcBuildingElementProxy', 'Hormigón']);
});

test('un muro exportado por partes se mide por sus partes, salvo que también esté dibujado entero', { skip }, async () => {
  // E0 y E1 son partes (#…) de un muro sin forma; E2, de una viga que sí la tiene.
  const cajas = [['IFCBUILDINGELEMENTPART', 0, 0, 0, 3, .2, 3], ['IFCBUILDINGELEMENTPART', 3, 0, 0, 6, .2, 3], ['IFCBUILDINGELEMENTPART', 0, 1, 2.5, 5, 1.3, 3], ['IFCBEAM', 0, 1, 2.5, 5, 1.3, 3]];
  const ifc = escribir({ cajas }), id = (i) => ifc.match(new RegExp(`#(\\d+)=[A-Z]+\\('${String(i).padStart(22, '0')}'`))[1];
  const e = await leer(ifc.replace('ENDSEC;\nEND-ISO', `#90=IFCWALL('${'W'.repeat(22)}',$,'Muro 1',$,$,$,$,$,$);\n#91=IFCRELAGGREGATES('${'X'.repeat(22)}',$,$,$,#90,(#${id(0)},#${id(1)}));\n#92=IFCRELAGGREGATES('${'Y'.repeat(22)}',$,$,$,#${id(3)},(#${id(2)}));\nENDSEC;\nEND-ISO`));
  assert.deepEqual(e.map((x) => [x.nombre, x.categoria]).sort(), [['E2', ''], ['E3', 'vigas'], ['Muro 1 · E0', 'muros'], ['Muro 1 · E1', 'muros']]);
});

test('dice cuántos muros o vigas no se pudieron leer; una escalera por tramos sí está', { skip }, async () => {
  const ifc = escribir({ cajas: [['IFCSTAIRFLIGHT', 0, 0, 0, 3, 1, 1]] }), tramo = ifc.match(/#(\d+)=IFCSTAIRFLIGHT/)[1];
  const eje = "#80=IFCPOLYLINE((#1,#81));\n#81=IFCCARTESIANPOINT((3.,0.,0.));\n#82=IFCSHAPEREPRESENTATION(#20,'Axis','Curve2D',(#80));\n#83=IFCPRODUCTDEFINITIONSHAPE($,$,(#82));\n";
  const r = await leerTodo(ifc.replace('ENDSEC;\nEND-ISO', `${eje}#90=IFCWALL('${'W'.repeat(22)}',$,'Muro sin forma',$,$,$,#83,$,$);\n#91=IFCSTAIR('${'S'.repeat(22)}',$,'Escalera',$,$,$,#83,$,$);\n#92=IFCRELAGGREGATES('${'X'.repeat(22)}',$,$,$,#91,(#${tramo}));\n#93=IFCWALL('${'V'.repeat(22)}',$,'Muro vacío',$,$,$,$,$,$);\nENDSEC;\nEND-ISO`));
  assert.deepEqual([r.elementos.length, r.sinForma], [1, 1]);
});

test('el edificio de ejemplo se abre, está al día con su script y mide lo que debe', { skip }, async () => {
  const { edificio } = await import('../scripts/crear-ifc-ejemplo.mjs');
  const { materialesIniciales } = await import('../app-v2/src/cuenta/ifc/concreto.js');
  for (const [lang, concreto] of [['es', "Concreto f'c 210 kg/cm²"], ['en', 'Concrete 3000 psi']]) {
    const z = readFileSync(new URL(`../app-v2/public/ejemplo/edificio-${lang}.ifczip`, import.meta.url));
    const ifc = await (await abrirIfcZip(z.buffer.slice(z.byteOffset, z.byteOffset + z.length), 1e7)).text();
    assert.ok(ifc === edificio(lang), 'vuelve a ejecutar scripts/crear-ifc-ejemplo.mjs');
    const { elementos, plantas, sinForma, acero } = await leerTodo(ifc);
    assert.deepEqual([elementos.length, plantas.length, sinForma, acero.barras.reduce((s, b) => s + b.cantidad, 0), acero.sinLargo], [108, 3, 0, 3433, 0]);
    assert.deepEqual([...materialesIniciales(elementos)], [concreto]);
    const m3 = {};
    for (const e of elementos.filter((x) => x.material === concreto)) for (const { v, t } of e.cuerpos) for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => v.slice(3 * t[i + k], 3 * t[i + k] + 3));
      m3[e.categoria] = (m3[e.categoria] || 0) + (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    // A mano: p. ej. columnas, 12 × 0.30² × (4.20 + 3.20) = 7.992 m³.
    for (const [k, v] of Object.entries({ cimentacion: 30.5525, columnas: 7.992, muros: 11.875, vigas: 25.542, losas: 63.126, escaleras: 1.4784 })) assert.ok(Math.abs(m3[k] - v) < 0.002, `${k}: ${m3[k]}`);
  }
});

// ── Acero ──
const disco = (n, puntos) => `#${n}=IFCPOLYLINE((${puntos.map((_, i) => `#${n + 10 + i}`)}));\n${puntos.map((p, i) => `#${n + 10 + i}=IFCCARTESIANPOINT((${p.map((v) => v.toFixed(4))}));`).join('\n')}
#${n + 1}=IFCSWEPTDISKSOLID(#${n},0.006,$,$,$);\n#${n + 2}=IFCSHAPEREPRESENTATION(#20,'Body','AdvancedSweptSolid',(#${n + 1}));\n#${n + 3}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 2}));\n#${n + 4}=IFCLOCALPLACEMENT($,#2);\n`;
const barra = (n, d, l, forma = '$') => `#${n}=IFCREINFORCINGBAR('${String(n).padStart(22, 'B')}',$,'Rebar Bar:12 B500C : Shape 46:2331129: 2',$,$,${forma === '$' ? '$,$' : `#${forma + 4},#${forma + 3}`},'1',$,${d},$,${l},$,$);\n`;

test('las barras de acero se cuentan por diámetro y largo, en milímetros, y no se dibujan', { skip }, async () => {
  // En pies, como un Revit en inglés: 0,0416667 ft = 12,7 mm; 10,5 ft = 3200,4 mm. Las dos últimas: una la mide su tipo y otra no dice su largo.
  const antes = disco(30, [[0, 0, 0], [1, 0, 0], [1, 1, 0]]) + barra(60, '0.0416667', '10.5', 30) + barra(61, '0.0416667', '10.5002') + barra(62, '0.0416667', '5.') + barra(63, '$', '$') + barra(64, '0.0416667', '$')
    + `#65=IFCREINFORCINGBARTYPE('${'T'.repeat(22)}',$,'#3',$,$,$,$,$,$,.MAIN.,0.03125,$,4.,$,$,$);\n#66=IFCRELDEFINESBYTYPE('${'R'.repeat(22)}',$,$,$,(#63),#65);\n#67=IFCREINFORCINGMESH('${'M'.repeat(22)}',$,'Malla',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);\n`;
  const r = await leerTodo(escribir({ k: PIE, antes }));
  assert.deepEqual(r.acero, { sinLargo: 1, mallas: 1, barras: [
    { diametroMm: 12.7, largoMm: 3200, planta: -1, cantidad: 2 }, { diametroMm: 12.7, largoMm: 1524, planta: -1, cantidad: 1 }, { diametroMm: 9.53, largoMm: 1219, planta: -1, cantidad: 1 },
  ] });
  assert.equal(r.elementos.length, 3);
});

test('sin largo escrito se mide el dibujo, doblez incluido, y cada barra dibujada cuenta', { skip }, async () => {
  // Como Tekla: una barra en L (1 m + cuarto de vuelta de 0,1 m + 0,5 m) repetida tres veces dentro de un solo elemento.
  const p = (n, ...c) => `#${n}=IFCCARTESIANPOINT((${c.map((v) => v.toFixed(3)).join()}));\n`, tramo = (n, c) => `#${n}=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#${c});\n`;
  const ele = (giro) => p(30, 0, 0, 0) + p(31, 1, 0, 0) + p(32, 1, .1, 0) + p(33, 1.1, .1, 0) + p(34, 1.1, .6, 0)
    + `#35=IFCPOLYLINE((#30,#31));\n#36=IFCAXIS2PLACEMENT3D(#32,$,$);\n#37=IFCCIRCLE(#36,0.1);\n#38=IFCTRIMMEDCURVE(#37,(IFCPARAMETERVALUE(${giro[0]})),(IFCPARAMETERVALUE(${giro[1]})),${giro[2] || '.T.'},.PARAMETER.);\n#39=IFCPOLYLINE((#33,#34));\n`
    + tramo(40, 35) + tramo(41, 38) + tramo(42, 39) + '#43=IFCCOMPOSITECURVE((#40,#41,#42),.F.);\n#44=IFCSWEPTDISKSOLID(#43,0.006,$,0.,3.);\n'
    + `#45=IFCSHAPEREPRESENTATION(#20,'Body','AdvancedSweptSolid',(#44));\n#46=IFCREPRESENTATIONMAP(#36,#45);\n`
    + [0, 1, 2].map((i) => `${p(50 + 3 * i, 0, 0, i * .2)}#${51 + 3 * i}=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${50 + 3 * i},1.,$);\n#${52 + 3 * i}=IFCMAPPEDITEM(#46,#${51 + 3 * i});\n`).join('')
    + `#62=IFCSHAPEREPRESENTATION(#20,'Body','MappedRepresentation',(#52,#55,#58));\n#63=IFCPRODUCTDEFINITIONSHAPE($,$,(#62));\n#64=IFCLOCALPLACEMENT($,#2);\n`;
  const PI = Math.PI;
  // El arco va de −90° a 0°: cruza el cero, o se recorre al revés.
  for (const giro of [[1.5 * PI, 0], [0, 1.5 * PI, '.F.'], [1.5 * PI, 2 * PI]]) {
    const r = await leerTodo(escribir({ antes: ele(giro) + barra(70, '0.012', '$', 60) }));
    assert.deepEqual(r.acero, { sinLargo: 0, mallas: 0, barras: [{ diametroMm: 12, largoMm: 1657, planta: -1, cantidad: 3 }] }, String(giro));
  }
  // El largo escrito manda si se parece al dibujo, también cuando Revit lo deja en pies en un archivo en metros.
  for (const [escrito, largoMm] of [['1.64', 1640], ['5.4', 1646]]) {
    const r = await leerTodo(escribir({ antes: ele([1.5 * PI, 0]) + barra(70, '0.012', escrito, 60) }));
    assert.deepEqual(r.acero.barras, [{ diametroMm: 12, largoMm, planta: -1, cantidad: 3 }], escrito);
  }
});

test('concilia el largo escrito con el dibujado', { skip }, () => {
  assert.deepEqual(largosDe(0, 1000, null), []);
  assert.deepEqual(largosDe(2, 1000, null), [2000]);
  assert.deepEqual(largosDe(0, 1, [960, 0.0006, 980]), [960, 980]);       // restos de Tekla
  assert.deepEqual(largosDe(3000, 1, [1000, 1000, 1000]), [3000]);        // una barra dibujada en tramos
  assert.deepEqual(largosDe(3000, 1, [500]), [3000]);                     // dibujo simplificado: manda lo escrito
  assert.deepEqual(largosDe(10, 304.8, [3050]), [3048]);                  // pies de verdad
});

test('las barras del modelo llegan al despiece tal cual, por planta o todas juntas', () => {
  const barras = [{ diametroMm: 12.7, largoMm: 3200, planta: 0, cantidad: 4 }, { diametroMm: 12.7, largoMm: 3200, planta: 1, cantidad: 6 }, { diametroMm: 9.53, largoMm: 1219, planta: 1, cantidad: 30 }, { diametroMm: 12.7, largoMm: 9000, planta: -1, cantidad: 1 }];
  const leidas = (planta) => { const r = listaDeBarras(barras, planta, 'Diámetro\tLongitud\tCantidad\tMarca'); const t = leerTabla(r.lista, 'mm'); assert.deepEqual(t.errores, []); return [r.cantidad, t.piezas.map((p) => [p.diametroMm, p.longitudM, p.cantidad])]; };
  assert.deepEqual(leidas(''), [41, [[9.53, 1.219, 30], [12.7, 9, 1], [12.7, 3.2, 10]]]);
  assert.deepEqual(leidas('1'), [36, [[9.53, 1.219, 30], [12.7, 3.2, 6]]]);
  assert.equal(listaDeBarras(barras, '5', 'x').cantidad, 0);
});

// ── .ifczip ──
/** ZIP mínimo, con el campo extra del archivo distinto del del índice, como hacen Windows e Info-ZIP. */
function comprimir(archivos, { metodo = 8, comentario = '' } = {}) {
  const partes = [], indice = []; let pos = 0;
  for (const [nombre, texto] of archivos) {
    const crudo = Buffer.from(texto), datos = metodo === 8 ? deflateRawSync(crudo) : crudo, n = Buffer.from(nombre);
    const comun = Buffer.alloc(26);
    comun.writeUInt16LE(20, 0); comun.writeUInt16LE(metodo, 4); comun.writeUInt32LE(crc32(crudo), 10);
    comun.writeUInt32LE(datos.length, 14); comun.writeUInt32LE(crudo.length, 18); comun.writeUInt16LE(n.length, 22);
    const extra = Buffer.from([1, 2, 3, 4, 5]); comun.writeUInt16LE(extra.length, 24);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), comun, n, extra, datos]);
    const fin = Buffer.alloc(14); fin.writeUInt32LE(pos, 10);
    const sinExtra = Buffer.from(comun); sinExtra.writeUInt16LE(0, 24);
    indice.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), sinExtra, fin, n]));
    partes.push(local); pos += local.length;
  }
  const cd = Buffer.concat(indice), cierre = Buffer.alloc(18), nota = Buffer.from(comentario);
  cierre.writeUInt16LE(archivos.length, 4); cierre.writeUInt16LE(archivos.length, 6); cierre.writeUInt32LE(cd.length, 8); cierre.writeUInt32LE(pos, 12); cierre.writeUInt16LE(nota.length, 16);
  const z = Buffer.concat([...partes, cd, Buffer.from('PK\x05\x06'), cierre, nota]);
  return z.buffer.slice(z.byteOffset, z.byteOffset + z.length);
}

test('abre un .ifczip, comprimido o sin comprimir, aunque lleve otros archivos y un comentario', async () => {
  const ifc = escribir();
  for (const metodo of [8, 0]) {
    const z = comprimir([['leeme.txt', 'hola'], ['obra/Torre Ñ.IFC', ifc]], { metodo, comentario: 'PK exportado' });
    assert.equal(await (await abrirIfcZip(z, 1e7)).text(), ifc);
  }
});

test('un .ifczip roto, sin IFC o que se hincha al abrirlo se rechaza', async () => {
  await assert.rejects(abrirIfcZip(new TextEncoder().encode('no soy un zip, de verdad que no').buffer, 1e7));
  await assert.rejects(abrirIfcZip(new ArrayBuffer(3), 1e7));
  await assert.rejects(abrirIfcZip(comprimir([['plano.pdf', 'x']]), 1e7), /sin IFC/);
  await assert.rejects(abrirIfcZip(comprimir([['a.ifc', ' '.repeat(3e6)]]), 1e6), { codigo: 'pesado' });
});

test('unas piezas sueltas en el origen no estropean una obra en UTM: se miden bien y caben en la petición', { skip }, async () => {
  const sueltas = [['IFCCOLUMN', 0, 0, 0, .4, .4, 3], ['IFCBEAM', .4, 0, 2.5, 4, .4, 3]];
  const aqui = CAJAS.map(([t, x, y, z, a, b, c]) => [t, x + LIMA[0], y + LIMA[1], z + LIMA[2], a + LIMA[0], b + LIMA[1], c + LIMA[2]]);
  const e = await leer(escribir({ modo: 'brep', cajas: [...sueltas, ...aqui, ...aqui.map(([t, x, y, z, a, b, c]) => [t, x, y + 9, z, a, b + 9, c])] }));
  const lim = (x, k, f) => Math[f](...x.cuerpos.flatMap((c) => [...c.v].filter((_, i) => i % 3 === k)));
  const [columna, viga] = ['E0', 'E1'].map((n) => e.find((x) => x.nombre === n));
  for (const [x, medida] of [[columna, [.4, .4, 3]], [viga, [3.6, .4, .5]]]) medida.forEach((m, k) => assert.ok(Math.abs(lim(x, k, 'max') - lim(x, k, 'min') - m) < 2e-3, `${x.nombre} ${k}`));
  assert.ok(Math.abs(lim(columna, 0, 'max') - lim(viga, 0, 'min')) < 1e-3, 'la viga sigue tocando su columna');
  assert.ok(e.every((x) => x.cuerpos.every((c) => c.v.every((v) => Math.abs(v) < 2e4))), 'caben en enteros de 0,1 mm');
  assert.ok(lim(columna, 2, 'min') > 1000, 'lejos de la obra');
  assert.deepEqual(e.filter((x) => x.lejos).map((x) => x.nombre).sort(), ['E0', 'E1']);
});

test('una pieza o una barra dañadas se descartan con aviso, no tiran el modelo', { skip }, async () => {
  const { edificio } = await import('../scripts/crear-ifc-ejemplo.mjs');
  const ifc = edificio('es')
    .replace(/(=IFCREINFORCINGBAR\('[^']*',)\$/, '$1IFCPOLYLINE(1.)')
    .replace(/(=IFCEXTRUDEDAREASOLID\(#\d+,#\d+,#\d+),[^)]*\)/, '$1,1.E39)');
  const r = await leerTodo(ifc);
  assert.ok(r.elementos.every((e) => e.cuerpos.every((c) => c.v.every(Number.isFinite))));
  assert.deepEqual([r.elementos.length, r.sinForma], [107, 1]);
  assert.deepEqual([r.acero.barras.reduce((s, b) => s + b.cantidad, 0), r.acero.sinLargo], [3432, 1]);
});

test('una pieza que no termina de leerse se salta, y se dice que falta', { skip }, async () => {
  const z = readFileSync(new URL('../app-v2/public/ejemplo/edificio-es.ifczip', import.meta.url));
  const ifc = await (await abrirIfcZip(z.buffer.slice(z.byteOffset, z.byteOffset + z.length), 1e7)).arrayBuffer();
  const lee = async (opciones) => { const api = new IfcAPI(); await api.Init(); api.SetLogLevel(6); return leerIfc(api, api.OpenModel(new Uint8Array(ifc), AJUSTES), () => {}, opciones); };
  const empezadas = new Set(), todo = await lee({ alEmpezar: (id) => empezadas.add(id) });
  for (const e of todo.elementos) assert.ok(empezadas.has(e.id));
  const mala = todo.elementos.find((e) => e.categoria === 'vigas').id, r = await lee({ saltar: [mala], alEmpezar: (id) => assert.notEqual(id, mala) });
  assert.equal(r.sinForma, 1);
  assert.deepEqual(r.elementos.map((e) => e.id), todo.elementos.map((e) => e.id).filter((id) => id !== mala));
});
