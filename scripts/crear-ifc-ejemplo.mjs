// Crea el edificio de ejemplo del visor IFC, en español y en inglés:
//   node scripts/crear-ifc-ejemplo.mjs   →  app-v2/public/ejemplo/edificio-{es,en}.ifczip
// Es inventado: dos pisos de concreto de 18 × 10 m, con zapatas, placas, una escalera,
// tabiques de ladrillo (que no se miden) y su acero.
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

const TEXTOS = {
  es: { proyecto: 'Edificio de ejemplo', pisos: ['Cimentación', 'Piso 1', 'Piso 2'], concreto: "Concreto f'c 210 kg/cm²", ladrillo: 'Ladrillo', zapata: 'Zapata Z-1', vc: 'Viga de cimentación VC-1', columna: 'Columna C-1', viga: 'Viga', losa: 'Losa 0.20 m', placa: 'Placa P-1', escalera: 'Escalera E-1', tabique: 'Tabique' },
  en: { proyecto: 'Sample building', pisos: ['Foundation', 'Level 1', 'Level 2'], concreto: 'Concrete 3000 psi', ladrillo: 'Brick', zapata: 'Footing F-1', vc: 'Grade beam GB-1', columna: 'Column C-1', viga: 'Beam', losa: 'Slab 0.20 m', placa: 'Shear wall W-1', escalera: 'Stair S-1', tabique: 'Partition' },
};
const X = [0, 6, 12, 18], Y = [0, 5, 10], PISO = [0, 3.2, 6.4];
// Columnas y vigas del mismo ancho: así las losas acaban en sus caras y nada se solapa.
const ANCHO = 0.3, ALTO = { x: 0.5, y: 0.45 }, LOSA = 0.2;

export function edificio(lang) {
  const t = TEXTOS[lang], lineas = [], en = [[], [], []], de = { concreto: [], ladrillo: [] };
  const L = (s) => `#${lineas.push(s)}`, n = (v) => { const s = String(Math.round(v * 1e5) / 1e5); return s.includes('.') ? s : `${s}.`; };
  const texto = (s) => `'${[...s].map((c) => (c === "'" ? "''" : c.charCodeAt(0) < 127 ? c : `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`)).join('')}'`;
  let cuenta = 0;
  const id = () => `'${String(++cuenta).padStart(22, '0')}'`;
  const punto = (...p) => L(`IFCCARTESIANPOINT((${p.map(n).join(',')}))`);

  const marco = L(`IFCAXIS2PLACEMENT3D(${punto(0, 0, 0)},$,$)`), arriba = L('IFCDIRECTION((0.,0.,1.))');
  const tumbado = [L('IFCDIRECTION((0.,-1.,0.))'), L('IFCDIRECTION((1.,0.,0.))')];   // perfil dibujado en XZ
  const contexto = L(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,${marco},$)`);
  const unidades = L(`IFCUNITASSIGNMENT((${['LENGTHUNIT.,$,.METRE', 'AREAUNIT.,$,.SQUARE_METRE', 'VOLUMEUNIT.,$,.CUBIC_METRE', 'PLANEANGLEUNIT.,$,.RADIAN'].map((u) => L(`IFCSIUNIT(*,.${u}.)`)).join(',')}))`);
  const proyecto = L(`IFCPROJECT(${id()},$,${texto(t.proyecto)},$,$,$,$,(${contexto}),${unidades})`);
  const sitio = L(`IFCLOCALPLACEMENT($,${marco})`);
  const obra = L(`IFCBUILDING(${id()},$,${texto(t.proyecto)},$,$,${sitio},$,$,.ELEMENT.,$,$,$)`);
  const pisos = t.pisos.map((p, i) => L(`IFCBUILDINGSTOREY(${id()},$,${texto(p)},$,$,${sitio},$,$,.ELEMENT.,${n([-1.5, 0, 3.2][i])})`));
  L(`IFCRELAGGREGATES(${id()},$,$,$,${proyecto},(${obra}))`);
  L(`IFCRELAGGREGATES(${id()},$,$,$,${obra},(${pisos.join(',')}))`);

  const forma = (perfil, lugar, alto) => L(`IFCPRODUCTDEFINITIONSHAPE($,$,(${L(`IFCSHAPEREPRESENTATION(${contexto},'Body','SweptSolid',(${L(`IFCEXTRUDEDAREASOLID(${perfil},${lugar},${arriba},${n(alto)})`)}))`)}))`);
  const caja = (x0, y0, z0, x1, y1, z1) => {
    const centro = L(`IFCAXIS2PLACEMENT2D(${punto((x0 + x1) / 2, (y0 + y1) / 2)},$)`);
    return forma(L(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${centro},${n(x1 - x0)},${n(y1 - y0)})`), L(`IFCAXIS2PLACEMENT3D(${punto(0, 0, z0)},$,$)`), z1 - z0);
  };
  const poner = (piso, clase, nombre, cuerpo, resto, material = 'concreto') => {
    const e = L(`${clase}(${id()},$,${texto(nombre)},$,$,${sitio},${cuerpo},$${resto})`);
    en[piso].push(e); de[material].push(e);
    return e;
  };
  const hueco = (e, ...c) => L(`IFCRELVOIDSELEMENT(${id()},$,$,$,${e},${L(`IFCOPENINGELEMENT(${id()},$,$,$,$,${sitio},${caja(...c)},$,.OPENING.)`)})`);
  const barras = (piso, cantidad, diametroMm, largo) => {
    for (let i = 0; i < cantidad; i++) en[piso].push(L(`IFCREINFORCINGBAR(${id()},$,'B',$,$,$,$,$,$,${n(diametroMm / 1000)},$,${n(largo)},$,$)`));
  };
  const D = { tres8: 9.53, media: 12.7, cinco8: 15.88 }, c = ANCHO / 2;

  for (const x of X) for (const y of Y) {
    poner(0, 'IFCFOOTING', t.zapata, caja(x - 0.9, y - 0.9, -1.5, x + 0.9, y + 0.9, -1), ',.PAD_FOOTING.');
    barras(0, 18, D.media, 1.95);
    for (const p of [1, 2]) {
      poner(p, 'IFCCOLUMN', t.columna, caja(x - c, y - c, p === 1 ? -1 : PISO[1], x + c, y + c, PISO[p]), ',.COLUMN.');
      barras(p, 8, D.cinco8, p === 1 ? 5.55 : 3.4); barras(p, p === 1 ? 28 : 22, D.tres8, 1.1);
    }
  }
  // Las vigas van de cara a cara de columna; las losas, de cara a cara de viga.
  const vanos = [...Y.flatMap((y) => X.slice(1).map((x, i) => ['x', X[i] + c, x - c, y])), ...X.flatMap((x) => Y.slice(1).map((y, i) => ['y', Y[i] + c, y - c, x]))];
  for (const [eje, a, b, k] of vanos) {
    const viga = (ancho, z0, z1) => (eje === 'x' ? caja(a, k - ancho / 2, z0, b, k + ancho / 2, z1) : caja(k - ancho / 2, a, z0, k + ancho / 2, b, z1));
    poner(0, 'IFCFOOTING', t.vc, viga(0.25, -0.5, 0), ',.STRIP_FOOTING.');
    barras(0, 4, D.cinco8, b - a + 1.2); barras(0, 20, D.tres8, 1.3);
    for (const p of [1, 2]) {
      poner(p, 'IFCBEAM', `${t.viga} ${eje === 'x' ? 'V-1 0.30 × 0.50' : 'V-2 0.30 × 0.45'}`, viga(ANCHO, PISO[p] - ALTO[eje], PISO[p]), ',.BEAM.');
      barras(p, 5, D.cinco8, b - a + 1.2); barras(p, 26, D.tres8, eje === 'x' ? 1.45 : 1.35);
    }
  }
  for (const p of [1, 2]) for (const i of [0, 1, 2]) for (const j of [0, 1]) {
    const [x0, x1, y0, y1] = [X[i] + c, X[i + 1] - c, Y[j] + c, Y[j + 1] - c];
    const losa = poner(p, 'IFCSLAB', t.losa, caja(x0, y0, PISO[p] - LOSA, x1, y1, PISO[p]), ',.FLOOR.');
    barras(p, 24, D.tres8, 6.2); barras(p, 29, D.tres8, 5.2);
    if (p === 1 && i === 1 && j === 1) hueco(losa, x0, y1 - 1.3, 2.5, x0 + 4.5, y1, 4);
  }
  for (const p of [1, 2]) for (const x of [X[0], X[3]]) {
    const z0 = PISO[p - 1], placa = poner(p, 'IFCWALL', t.placa, caja(x - 0.125, Y[0] + c, z0, x + 0.125, Y[1] - c, PISO[p] - ALTO.y), ',.SHEAR.');
    barras(p, 46, D.tres8, 3.6); barras(p, 28, D.tres8, 4.9);
    if (x === X[3]) hueco(placa, x - 0.5, 1.8, z0 - 0.1, x + 0.5, 2.8, z0 + 2.1);
    poner(p, 'IFCWALL', `${t.tabique} 0.15 m`, caja(X[1] + c, 4.925 - (x ? 0 : 5), z0, X[2] - c, 5.075 - (x ? 0 : 5), PISO[p] - ALTO.x), ',.PARTITIONING.', 'ladrillo');
  }
  // Escalera de 16 contrapasos de 0.20 m (el último es la losa) y pasos de 0.28 m, con garganta de 0.16 m.
  const escalones = [[0, 0]];
  for (let k = 0; k < 15; k++) escalones.push([0.28 * k, 0.2 * (k + 1)], [0.28 * (k + 1), 0.2 * (k + 1)]);
  escalones.push([4.2, 2.8], [0.28, 0]);
  const borde = escalones.map(([x, z]) => punto(x, z));
  const perfil = L(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${L(`IFCPOLYLINE((${[...borde, borde[0]].join(',')}))`)})`);
  poner(1, 'IFCSTAIR', t.escalera, forma(perfil, L(`IFCAXIS2PLACEMENT3D(${punto(X[1] + c + 0.3, Y[2] - c - 0.05, 0)},${tumbado.join(',')})`), 1.2), ',.STRAIGHT_RUN_STAIR.');
  barras(1, 7, D.media, 5.6); barras(1, 24, D.tres8, 1.25);

  en.forEach((e, i) => L(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${id()},$,$,$,(${e.join(',')}),${pisos[i]})`));
  for (const m of Object.keys(de)) L(`IFCRELASSOCIATESMATERIAL(${id()},$,$,$,(${de[m].join(',')}),${L(`IFCMATERIAL(${texto(t[m])},$,$)`)})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');\nFILE_NAME(${texto(t.proyecto)},'2027-01-01T00:00:00',(''),('BIMS'),'','BIMS','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lineas.map((s, i) => `#${i + 1}=${s};`).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

/** Un ZIP con un solo archivo. */
function zip(nombre, contenido) {
  const dentro = Buffer.from(contenido), chico = deflateRawSync(dentro, { level: 9 }), n = Buffer.from(nombre);
  const datos = Buffer.alloc(26);
  datos.writeUInt16LE(20, 0); datos.writeUInt16LE(8, 4); datos.writeUInt16LE(0x5c21, 8);   // 1/1/2026: siempre el mismo archivo
  datos.writeUInt32LE(crc32(dentro), 10); datos.writeUInt32LE(chico.length, 14); datos.writeUInt32LE(dentro.length, 18); datos.writeUInt16LE(n.length, 22);
  const indice = Buffer.concat([Buffer.from('PK\x01\x02\x14\0', 'latin1'), datos, Buffer.alloc(14), n]), fin = Buffer.alloc(22);
  fin.write('PK\x05\x06', 'latin1'); fin.writeUInt16LE(1, 8); fin.writeUInt16LE(1, 10); fin.writeUInt32LE(indice.length, 12); fin.writeUInt32LE(30 + n.length + chico.length, 16);
  return Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), datos, n, chico, indice, fin]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const carpeta = new URL('../app-v2/public/ejemplo/', import.meta.url);
  mkdirSync(carpeta, { recursive: true });
  for (const lang of Object.keys(TEXTOS)) {
    const z = zip('edificio.ifc', edificio(lang));
    writeFileSync(new URL(`edificio-${lang}.ifczip`, carpeta), z);
    console.log(lang, z.length, 'bytes');
  }
}
