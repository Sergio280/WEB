// Lee un IFC ya abierto con web-ifc: qué elementos hay, de qué material y planta son,
// y su geometría. No sabe nada de encofrado: eso lo decide el servidor.
import {
  IFCCOLUMN, IFCBEAM, IFCWALL, IFCSLAB, IFCFOOTING, IFCPILE, IFCSTAIR, IFCSTAIRFLIGHT, IFCBUILDINGSTOREY,
  IFCREINFORCINGBAR, IFCREINFORCINGMESH, IFCTENDON, IFCOPENINGELEMENT, IFCOPENINGSTANDARDCASE, IFCSPACE, IFCPROJECT,
  IFCRELASSOCIATESMATERIAL, IFCRELDEFINESBYTYPE, IFCRELCONTAINEDINSPATIALSTRUCTURE, IFCRELAGGREGATES, IFCRELPROJECTSELEMENT,
} from 'web-ifc';
import { A_LA_VISTA, pareceConcreto } from './concreto.js';
import { medidorDeBarras, largosDe } from './barras.js';
import { parteAjena } from './solido.js';
import { sobreElTerreno } from './terreno.js';

// De serie, web-ifc hace los círculos con 12 lados: una columna redonda perdía el 4,5 % del concreto.
export const AJUSTES = { COORDINATE_TO_ORIGIN: true, CIRCLE_SEGMENTS: 40 };

const TIPOS = [[IFCCOLUMN, 'columnas'], [IFCBEAM, 'vigas'], [IFCWALL, 'muros'], [IFCSLAB, 'losas'], [IFCFOOTING, 'cimentacion'],
  // Los pilotes se vacían contra el terreno: se ven, pero no se encofran salvo que el cliente lo diga.
  [IFCPILE, 'pilotes'], [IFCSTAIR, 'escaleras'], [IFCSTAIRFLIGHT, 'escaleras']];

// Los huecos ya están descontados. El acero no se dibuja: cada estribo son miles de triángulos y el navegador se queda sin memoria.
const SIN_DIBUJAR = new Set([IFCOPENINGELEMENT, IFCOPENINGSTANDARDCASE, IFCSPACE, IFCREINFORCINGBAR, IFCREINFORCINGMESH, IFCTENDON]);

// Apoyadas en el terreno: solo llevan encofrado en el borde.
const DE_CIMENTACION = /cimi?ent|zapata|platea|radier|funda[cçm]|foundation|footing|solera|on grade|bodenplatte|blinding|solado|falso\s?piso|contrapiso/i;
// Una viga que dice ser de cimentación: se cuenta solo por los costados y se avisa, para que el cliente pueda contar el fondo.
// Sin «solera»: una viga solera corona un muro.
const VIGA_DE_CIMENTACION = /cimenta|cimiento|zapata|funda[cçm]|foundation|footing|grade beam|ground beam|baldrame/i;

/** m: con menos, el concreto es un recrecido o un contrapiso sobre otra estructura. */
const CAPA_ESTRUCTURAL = 0.08;

/** Los tableros que dibuja BIMS en Revit («Encofrado 18mm») salen al IFC como muros y suelos: no son estructura. */
const ES_TABLERO = /encofrad|cimbra|formwork|shuttering|cof+rage|schalung|f[oô]rma de madeira/i;

/** Losas sobre lámina de acero, por su nombre o el de una de sus capas. */
const SOBRE_LAMINA = /(?:steel|metal|composite)\s?deck|colaborante|losacero|forjado mixto|verbunddecke|trapezblech/i;

const valor = (x) => (x && typeof x === 'object' && 'value' in x ? x.value : x);
/** web-ifc deja los textos como están en el archivo: \X2\00F3\X0\ → ó, \X\F3 → ó, \S\s → ó. */
export function texto(x) {
  const t = valor(x);
  if (typeof t !== 'string') return '';
  return t.replace(/\\X2\\([0-9A-F]+)\\X0\\/gi, (_, h) => h.match(/.{4}/g)?.map((c) => String.fromCharCode(parseInt(c, 16))).join('') ?? '')
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128)).trim();
}

/**
 * Lleva el modelo cerca del origen. web-ifc resta el sitio del primer elemento que dibuja; si ese
 * es una pieza suelta en el origen y la obra está en coordenadas UTM, la obra queda a miles de
 * kilómetros, donde Float32 ya no distingue un metro. Se usa la posición de la mayoría.
 * Lo que sigue a más de LEJOS son piezas sueltas: se suben muy por encima de la obra, cada grupo en su
 * sitio. Así se miden bien (importa a qué tocan, no dónde están) y sus coordenadas caben en la petición.
 */
const LEJOS = 50_000, GRUPO = 1000, ALTURA = 7000;   // m. Más arriba, Float32 no llega al medio milímetro
function acercar(elementos) {
  const cuerpos = elementos.flatMap((e) => e.cuerpos);
  if (!cuerpos.length) return;
  const centro = [0, 1, 2].map((k) => {
    const m = cuerpos.map((c) => c.base[k]).sort((a, b) => a - b)[cuerpos.length >> 1];
    return Math.abs(m) > 1000 ? m : 0;
  });
  const grupos = [];   // dónde está la primera pieza de cada grupo lejano
  for (const e of elementos) for (const c of e.cuerpos) {
    let d = c.base.map((b, k) => b - centro[k]);
    if (d.some((x) => Math.abs(x) > A_LA_VISTA)) e.lejos = true;
    if (d.some((x) => Math.abs(x) > LEJOS)) {
      let g = grupos.findIndex((p) => p.every((x, k) => Math.abs(x - d[k]) < GRUPO));
      if (g < 0) g = grupos.push(d) - 1;
      d = d.map((x, k) => x - grupos[g][k] + [3 * GRUPO * g, 0, ALTURA][k]);
    }
    if (d.some(Boolean)) for (let i = 0; i < c.v.length; i++) c.v[i] += d[i % 3];
    delete c.base;
  }
}

/**
 * @param api web-ifc iniciado · @param modelo lo que devolvió OpenModel
 * @param avance (0..1) => void
 * @param saltar ids de piezas que no se dibujan, porque la librería no termina con ellas
 * @param alEmpezar (id) => void antes de dibujar cada pieza, para saber cuál se atasca
 * @returns {{ elementos, sinForma (columnas, muros… que no se pudieron dibujar), plantas: {nombre, cota}[], acero: {barras: {diametroMm, largoMm, planta, cantidad}[], sinLargo, mallas} }} Cada elemento:
 *   { id, nombre, tipo, material, planta (índice o -1), categoria ('' = solo se dibuja), cuerpos: [{v: Float32Array, t: Uint32Array}], color }
 *   en metros y con Z hacia arriba. `lejos`: pieza suelta, a kilómetros de la obra. `ajeno`: qué parte de su volumen son capas que no son concreto. `lamina`: losa vaciada sobre una lámina de acero. `suelo`: lo que era («losas», «vigas») si parece apoyado en el terreno.
 */
export function leerIfc(api, modelo, avance = () => {}, { saltar = [], alEmpezar = () => {} } = {}) {
  const ids = (tipo) => { const v = api.GetLineIDsWithType(modelo, tipo, true); return Array.from({ length: v.size() }, (_, i) => v.get(i)); };
  const memoria = new Map();
  const sinGuardar = (id) => { try { return api.GetLine(modelo, id); } catch { return null; } };   // referencia rota
  const linea = (id) => {
    if (id == null) return null;
    if (!memoria.has(id)) memoria.set(id, sinGuardar(id));
    return memoria.get(id);
  };
  const lista = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(valor);
  /** Cuánto mide una unidad del IFC en metros o en radianes. */
  const metrosDe = (u) => {
    const m = linea(valor(u?.ConversionFactor));   // pies, pulgadas…
    if (m) return valor(m.ValueComponent) * metrosDe(linea(valor(m.UnitComponent)));
    return { MILLI: 1e-3, CENTI: 1e-2, DECI: 0.1, KILO: 1e3 }[valor(u?.Prefix)] ?? 1;
  };

  // ── Qué es cada elemento ──
  const identidad = (l, tipo) => {
    // Revit repite el tipo dentro del nombre: no se dice dos veces.
    const propio = texto(l?.Name), deTipo = texto(l?.ObjectType).replace(/^_[\w$-]{20,}$/, '');   // Tekla pone ahí un código interno
    return { nombre: propio.includes(deTipo) ? propio : [propio, deTipo].filter(Boolean).join(' · '), tipo: api.GetNameFromTypeCode(l?.type ?? tipo) };
  };
  const ficha = new Map();
  for (const [tipo, categoria] of TIPOS) {
    for (const id of ids(tipo)) {
      const l = linea(id);
      const predefinido = String(valor(l?.PredefinedType) ?? '');
      const yo = identidad(l, tipo), { nombre } = yo;
      let c = categoria;
      if (c === 'losas' && (predefinido === 'BASESLAB' || DE_CIMENTACION.test(nombre))) c = 'cimentacion';
      else if (c === 'losas' && predefinido === 'LANDING') c = 'escaleras';
      ficha.set(id, { ...yo, categoria: c });
    }
  }

  const unidades = lista(linea(valor(linea(ids(IFCPROJECT)[0])?.UnitsInContext))?.Units).map(linea), unidad = (cual) => metrosDe(unidades.find((u) => valor(u?.UnitType) === cual));

  // ── Material: el propio o el de su tipo; en las capas, la de concreto o, si no hay, la más gruesa ──
  const metro = unidad('LENGTHUNIT');
  const capasDe = (l, hondo = 0) => lista(l.MaterialLayers).map(linea).filter(Boolean).map((c) => ({ nombre: c.Material ? nombreMaterial(valor(c.Material), hondo + 1) : '', grueso: (valor(c.LayerThickness) || 0) * metro }));
  function capaPrincipal(capas) {
    const concreto = capas.filter((c) => c.grueso >= CAPA_ESTRUCTURAL && pareceConcreto(c.nombre));
    return (concreto.length ? concreto : capas).reduce((a, b) => (b.grueso > a.grueso ? b : a), { nombre: '', grueso: -1 });
  }
  /** Si solo una parte del espesor es concreto: cuánto es y cuánto hay en total. */
  function espesores(id) {
    const l = linea(id), juego = l?.ForLayerSet ? linea(valor(l.ForLayerSet)) : l;
    if (!juego?.MaterialLayers) return undefined;
    const capas = capasDe(juego), { nombre } = capaPrincipal(capas), suma = (c) => c.reduce((s, x) => s + x.grueso, 0);
    const total = suma(capas), concreto = suma(capas.filter((c) => c.nombre === nombre || pareceConcreto(c.nombre)));
    return nombre && concreto < total - 1e-6 ? { concreto, total, nombres: capas.map((c) => c.nombre).join(' · ') } : undefined;
  }
  function nombreMaterial(id, hondo = 0) {
    const l = linea(id);
    if (!l || hondo > 4) return '';
    if (l.MaterialLayers) return capaPrincipal(capasDe(l, hondo)).nombre;
    for (const k of ['ForLayerSet', 'ForProfileSet', 'Material']) if (l[k]) return nombreMaterial(valor(l[k]), hondo + 1);
    for (const k of ['MaterialProfiles', 'MaterialConstituents', 'Materials']) {
      const nombres = lista(l[k]).map((x) => nombreMaterial(x, hondo + 1)).filter(Boolean);
      if (nombres.length) return nombres.find(pareceConcreto) || nombres[0];
    }
    return texto(l.Name).replace(/\s\d{5,}$/, '');   // ArchiCAD añade su número interno: «Stahlbeton 2747937872»
  }
  const material = new Map(), porCapas = new Map();
  for (const id of ids(IFCRELASSOCIATESMATERIAL)) {
    const l = linea(id);
    const n = l?.RelatingMaterial ? nombreMaterial(valor(l.RelatingMaterial)) : '';
    const capas = n && espesores(valor(l.RelatingMaterial));
    if (n) for (const o of lista(l.RelatedObjects)) { material.set(o, n); if (capas) porCapas.set(o, capas); }
  }
  const tipoDe = new Map();
  for (const id of ids(IFCRELDEFINESBYTYPE)) {
    const l = linea(id), suTipo = valor(l?.RelatingType), n = material.get(suTipo);
    for (const o of lista(l?.RelatedObjects)) {
      tipoDe.set(o, suTipo);
      if (n && !material.has(o)) { material.set(o, n); if (porCapas.has(suTipo)) porCapas.set(o, porCapas.get(suTipo)); }
    }
  }

  // ── Planta: directa o la del conjunto al que pertenece ──
  const padre = new Map(), plantaDe = new Map();
  for (const id of ids(IFCRELAGGREGATES)) { const l = linea(id); for (const o of lista(l?.RelatedObjects)) padre.set(o, valor(l.RelatingObject)); }
  // Un saliente (ménsula, diente) es geometría que se suma a su pieza: va en la planta, el material y la categoría de ella.
  for (const id of ids(IFCRELPROJECTSELEMENT)) { const l = linea(id); if (l) padre.set(valor(l.RelatedFeatureElement), valor(l.RelatingElement)); }
  // El descanso de una escalera es una losa dentro de ella, lo diga o no su tipo.
  for (const [id, f] of ficha) if (f.categoria === 'losas' && linea(padre.get(id))?.type === IFCSTAIR) f.categoria = 'escaleras';
  for (const id of ids(IFCRELCONTAINEDINSPATIALSTRUCTURE)) { const l = linea(id); for (const o of lista(l?.RelatedElements)) plantaDe.set(o, valor(l.RelatingStructure)); }
  const plantas = ids(IFCBUILDINGSTOREY).map((id) => ({ id, nombre: texto(linea(id)?.Name) || `#${id}`, cota: valor(linea(id)?.Elevation) || 0 })).sort((a, b) => a.cota - b.cota);
  const numero = new Map(plantas.map((p, i) => [p.id, i]));
  const subir = (id, f) => { for (let n = 0; id !== undefined && n < 8; n++, id = padre.get(id)) { const r = f(id); if (r !== undefined) return r; } return undefined; };

  const plantaNumero = (id) => numero.get(subir(id, (x) => plantaDe.get(x))) ?? -1;

  // ── Acero: el diámetro y el largo escritos en cada barra o en su tipo; si faltan, los del dibujo ──
  const mm = 1000 * metro, medirBarras = medidorDeBarras(api, modelo, unidad('PLANEANGLEUNIT'));
  const grupos = new Map();
  let sinLargo = 0;
  for (const id of ids(IFCREINFORCINGBAR)) {
    const l = sinGuardar(id), t = linea(tipoDe.get(id)), dato = (k) => valor(l?.[k]) || valor(t?.[k]) || 0;
    const dibujo = medirBarras(l), largos = largosDe(dato('BarLength'), mm, dibujo?.map((b) => b.largo * mm));
    const diametroMm = Math.round((dato('NominalDiameter') || dibujo?.[0].diametro || 0) * mm * 100) / 100;
    if (!(diametroMm > 0 && largos.length)) { sinLargo++; continue; }
    const planta = plantaNumero(id);
    for (const largoMm of largos.map(Math.round)) {
      const clave = `${diametroMm}|${largoMm}|${planta}`;
      if (!grupos.has(clave)) grupos.set(clave, { diametroMm, largoMm, planta, cantidad: 0 });
      grupos.get(clave).cantidad++;
    }
  }

  // ── Geometría. web-ifc la da con Y hacia arriba ──
  const elementos = [];
  const tipos = api.GetAllTypesOfModel(modelo).map((t) => t.typeID).filter((t) => api.IsIfcElement(t) && !SIN_DIBUJAR.has(t));
  const dibujar = (malla) => {
    const f = ficha.get(malla.expressID) || identidad(linea(malla.expressID)), cuerpos = [];
    let color = [0.75, 0.75, 0.75, 1];
    for (let g = 0; g < malla.geometries.size(); g++) {
      const pieza = malla.geometries.get(g);
      if (pieza.geomType) continue;   // líneas y puntos
      const geo = api.GetGeometry(modelo, pieza.geometryExpressID);
      const crudo = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
      const t = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize()).slice();
      // `base` es el sitio de la pieza en metros enteros; los vértices van respecto a ella (ver `acercar`).
      const m = pieza.flatTransformation, v = new Float32Array(crudo.length / 2), base = [Math.round(m[12]), -Math.round(m[14]), Math.round(m[13])];
      for (let a = 0, b = 0; a < crudo.length; a += 6, b += 3) {
        const x = crudo[a], y = crudo[a + 1], z = crudo[a + 2];
        v[b] = m[0] * x + m[4] * y + m[8] * z + m[12] - base[0];
        v[b + 1] = -(m[2] * x + m[6] * y + m[10] * z + m[14]) - base[1];
        v[b + 2] = m[1] * x + m[5] * y + m[9] * z + m[13] - base[2];
      }
      if (t.length) cuerpos.push({ v, t, base });
      color = [pieza.color.x, pieza.color.y, pieza.color.z, pieza.color.w];
      geo.delete();
    }
    // Una sola coordenada inválida dejaría en blanco la vista y el cálculo de todo el modelo.
    if (cuerpos.length && cuerpos.every((c) => c.base.every(Number.isFinite) && c.v.every(Number.isFinite))) {
      elementos.push({
        id: malla.expressID, nombre: f.nombre, tipo: f.tipo || '', categoria: f.categoria || '', cuerpos, color,
        material: subir(malla.expressID, (x) => material.get(x)) || '', planta: plantaNumero(malla.expressID),
      });
    }
  };
  const piezas = tipos.flatMap((t) => { const v = api.GetLineIDsWithType(modelo, t); return Array.from({ length: v.size() }, (_, k) => v.get(k)); });
  for (const [i, id] of piezas.entries()) {
    if (i % 50 === 0) avance(i / piezas.length);
    if (saltar.includes(id)) continue;
    alEmpezar(id);
    api.StreamMeshes(modelo, [id], dibujar, true);
  }
  avance(1);
  // Un muro o una losa exportados por partes: se miden las partes, salvo que el conjunto también esté dibujado.
  const dibujados = new Set(elementos.map((e) => e.id));
  for (const e of elementos) {
    const saliente = /^IfcProjectionElement$/i.test(e.tipo);
    if (!saliente && !/^IfcBuildingElementPart$/i.test(e.tipo)) continue;
    const de = subir(padre.get(e.id), (x) => (ficha.has(x) ? x : undefined));
    if (de === undefined || (!saliente && dibujados.has(de))) continue;
    e.categoria = ficha.get(de).categoria;
    e.nombre = [ficha.get(de).nombre, e.nombre].filter(Boolean).join(' · ');
  }
  // Una forma que web-ifc no entiende no se dibuja ni se mide: hay que decirlo. Una escalera por tramos sí está.
  const conPartes = new Set();
  for (const { id } of elementos) for (let n = 0, x = padre.get(id); x !== undefined && n < 8; n++, x = padre.get(x)) conPartes.add(x);
  const sinForma = [...ficha.keys()].filter((id) => !dibujados.has(id) && !conPartes.has(id) && linea(id)?.Representation).length;
  acercar(elementos);
  for (const e of elementos) if (ES_TABLERO.test(e.nombre) && !pareceConcreto(e.material)) e.categoria = '';
  for (const e of elementos) if (e.categoria && porCapas.has(e.id)) { const ajeno = parteAjena(e, porCapas.get(e.id)); if (ajeno) e.ajeno = ajeno; }
  for (const e of elementos) if (e.categoria === 'losas' && SOBRE_LAMINA.test(`${e.nombre} ${porCapas.get(e.id)?.nombres}`)) e.lamina = true;
  const enSuelo = sobreElTerreno(elementos);
  for (const e of elementos) if (enSuelo.has(e.id) || (e.categoria === 'vigas' && VIGA_DE_CIMENTACION.test(e.nombre))) { e.suelo = e.categoria; e.categoria = 'cimentacion'; }
  return { elementos, sinForma, plantas: plantas.map(({ nombre, cota }) => ({ nombre, cota })), acero: { barras: [...grupos.values()], sinLargo, mallas: ids(IFCREINFORCINGMESH).length } };
}
