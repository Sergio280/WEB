// Lee IFC de verdad con web-ifc: un pórtico de dos columnas y una viga, escrito de varias formas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { abrirIfcZip } from '../app-v2/src/cuenta/ifc/ifczip.js';

const NODO = new URL('../app-v2/node_modules/web-ifc/web-ifc-api-node.js', import.meta.url);
const skip = !existsSync(NODO) && 'falta npm install en app-v2';
const { IfcAPI } = skip ? {} : await import(NODO);
const { leerIfc, AJUSTES } = skip ? {} : await import('../app-v2/src/cuenta/ifc/leerIfc.js');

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
  const api = new IfcAPI(); await api.Init(); api.SetLogLevel(6);
  return leerIfc(api, api.OpenModel(new TextEncoder().encode(ifc), AJUSTES)).elementos;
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
    assert.equal(new TextDecoder().decode(await abrirIfcZip(z, 1e7)), ifc);
  }
});

test('un .ifczip roto, sin IFC o que se hincha al abrirlo se rechaza', async () => {
  await assert.rejects(abrirIfcZip(new TextEncoder().encode('no soy un zip, de verdad que no').buffer, 1e7));
  await assert.rejects(abrirIfcZip(new ArrayBuffer(3), 1e7));
  await assert.rejects(abrirIfcZip(comprimir([['plano.pdf', 'x']]), 1e7), /sin IFC/);
  await assert.rejects(abrirIfcZip(comprimir([['a.ifc', ' '.repeat(3e6)]]), 1e6), { codigo: 'pesado' });
});
