// Prepara lo que viaja al servidor: solo la geometría del concreto que se mide, la de sus
// vecinos de otras plantas y la de lo ya puesto que toca. Ni el archivo, ni nombres, ni materiales.
import { CATEGORIAS } from './concreto.js';
import { solido } from './solido.js';
import { cajaDe } from './terreno.js';

/** La función de Netlify no admite más de 6 MB por petición. */
const MAX_BYTES = 5_500_000;
const UNIDADES = 1e4;      // 0,1 mm
const TOQUE = 0.02;        // m

const tocan = (a, b) => [0, 1, 2].every((k) => a[k] <= b[k + 3] + TOQUE && b[k] <= a[k + 3] + TOQUE);

/** Une vértices repetidos y guarda enteros: el primero entero y los demás, relativos a él. */
function compactar({ v, t }) {
  const indice = new Map(), vertices = [], nuevo = new Int32Array(v.length / 3);
  let o = null;
  for (let i = 0; i < nuevo.length; i++) {
    const p = [0, 1, 2].map((k) => Math.round(v[3 * i + k] * UNIDADES)), clave = `${p[0]},${p[1]},${p[2]}`;
    let n = indice.get(clave);
    if (n === undefined) {
      n = indice.size; indice.set(clave, n);
      if (o) vertices.push(p[0] - o[0], p[1] - o[1], p[2] - o[2]); else { o = p; vertices.push(...p); }
    }
    nuevo[i] = n;
  }
  const tris = [];
  for (let i = 0; i < t.length; i += 3) {
    const a = nuevo[t[i]], b = nuevo[t[i + 1]], c = nuevo[t[i + 2]];
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return { v: vertices, t: tris };
}

// Un edificio entero no cabe en una petición: se mide por trozos, cada uno con los vecinos que lo tapan.
const TROZO = { elementos: 2000, bytes: 1_500_000 };
/** Los que admite calculo.js por cada cálculo del día. */
const MAX_TROZOS = 20;
const MAX_NUMEROS_PANOS = 2_500_000;   // más no se dibuja con soltura
const grande = () => Object.assign(new Error('modelo_grande'), { codigo: 'modelo_grande' });

const preparar = (elementos, esConcreto, medir, yaPuesto) => elementos.filter((e) => yaPuesto(e) || (CATEGORIAS.includes(e.categoria) && esConcreto(e))).map((e, orden) => {
  let malla;
  const concreto = esConcreto(e);
  return { e, orden, clase: concreto ? e.categoria : 'previo', mide: concreto && medir(e), caja: cajaDe(e), malla: () => (malla ??= e.cuerpos.map(compactar)) };
});

/** Corta por alturas y, dentro de cada una, de izquierda a derecha: así cada trozo toca a pocos vecinos. */
function cortar(piezas, limites) {
  const trozos = [], piso = (x) => Math.floor(x.caja[2] / 3);
  let bytes = Infinity;
  for (const x of [...piezas].sort((a, b) => piso(a) - piso(b) || a.caja[0] - b.caja[0])) {
    const suyos = JSON.stringify(x.malla()).length;
    if (bytes + suyos > limites.bytes || trozos.at(-1).length >= limites.elementos) { trozos.push([]); bytes = 0; }
    trozos.at(-1).push(x); bytes += suyos;
  }
  return trozos;
}

/** Lo que viaja para medir un trozo. En el orden del modelo: entre iguales que se cruzan, el servidor da el volumen al primero. */
function armar(concreto, trozo) {
  const propio = new Set(trozo), marco = [0, 1, 2, 3, 4, 5].map((k) => trozo.reduce((m, x) => (k < 3 ? Math.min : Math.max)(m, x.caja[k]), k < 3 ? Infinity : -Infinity));
  const porAltura = trozo.map((x) => x.caja).sort((a, b) => a[2] - b[2]);
  const toca = ({ caja: c }) => {
    if (!tocan(marco, c)) return false;
    for (const o of porAltura) { if (o[2] > c[5] + TOQUE) return false; if (tocan(o, c)) return true; }
    return false;
  };
  const van = concreto.filter((x) => propio.has(x) || toca(x));
  return { van, datos: { elementos: van.map((x) => ({ c: x.clase, ...(!propio.has(x) && { x: true }), m: x.malla() })) } };
}

/**
 * Suma los trozos como si fuera un solo cálculo y quita del concreto las capas que no lo son: el servidor mide el elemento entero. `medidos[i]` es el elemento del modelo de `elementos[i]`, de `abiertos` y de cada paño. */
function unir(partes) {
  const propios = partes.flatMap(({ van }) => van.filter((x) => !x.contexto)).sort((a, b) => a.x.orden - b.x.orden);
  const lugar = new Map(propios.map(({ x }, i) => [x, i])), suma = (f) => partes.reduce((s, { r }) => s + f(r), 0);
  const medida = new Map();
  for (const { r, van } of partes) van.filter((x) => !x.contexto).forEach(({ x }, i) => medida.set(x, r.elementos?.[i]));
  const categorias = CATEGORIAS.map((c) => partes.flatMap(({ r }) => r.categorias.filter((g) => g.categoria === c)).reduce((a, g) => (a ? {
    categoria: c, elementos: a.elementos + g.elementos, costadosM2: a.costadosM2 + g.costadosM2, fondosM2: a.fondosM2 + g.fondosM2, volumenM3: a.volumenM3 + g.volumenM3,
  } : { ...g }), null)).filter(Boolean);
  const completo = partes.every(({ r }) => r.completo), conElementos = partes.every(({ r }) => r.elementos);
  let ajenoM3 = 0, ajenos = 0;
  for (const { x } of propios) {
    if (!x.e.ajeno) continue;
    const suya = conElementos && medida.get(x), sobra = (suya ? suya.volumenM3 : solido(x.e).volumen) * x.e.ajeno, g = categorias.find((c) => c.categoria === x.clase);
    if (suya) medida.set(x, { ...suya, volumenM3: suya.volumenM3 - sobra });
    if (g) { g.volumenM3 = Math.max(0, g.volumenM3 - sobra); ajenoM3 += sobra; ajenos++; }
  }
  const dibujables = partes.every(({ r }) => r.panos) && suma((r) => r.panos.reduce((s, p) => s + p.p.reduce((q, c) => q + c.length, 0), 0)) <= MAX_NUMEROS_PANOS;
  return {
    completo, categorias, ajenos, ajenoM3, areaM2: suma((r) => r.areaM2), volumenM3: Math.max(0, suma((r) => r.volumenM3) - ajenoM3), volumenCompartidoM3: suma((r) => r.volumenCompartidoM3),
    elementos: conElementos ? propios.map(({ x }) => medida.get(x)) : null,
    abiertos: partes.flatMap(({ r, van }) => r.abiertos.map((i) => lugar.get(van[i].x))).sort((a, b) => a - b),
    panos: dibujables ? partes.flatMap(({ r, van }) => r.panos.map((p) => ({ ...p, e: lugar.get(van[p.e].x) }))) : null,
    medidos: propios.map(({ x }) => x.e),
  };
}

/**
 * Mide el concreto elegido, en los trozos que haga falta.
 * @param elementos los del modelo, con su categoría ya revisada por el cliente
 * @param esConcreto (e) => bool · @param medir (e) => bool, p. ej. por planta
 * @param pedir (datos, sigue) => respuesta. `sigue`: es otro trozo del mismo cálculo
 * @param alAvanzar (trozo, total)
 * @param yaPuesto (e) => bool: no es concreto, pero está ahí cuando se vacía (ladrillo, prefabricados) y hace de encofrado
 */
export async function medirModelo(elementos, esConcreto, medir, pedir, alAvanzar = () => {}, limites = TROZO, yaPuesto = () => false) {
  const concreto = preparar(elementos, esConcreto, medir, yaPuesto), partes = [];
  const pendientes = cortar(concreto.filter((x) => x.mide), limites);
  if (pendientes.length > MAX_TROZOS) throw grande();
  while (pendientes.length) {
    const trozo = pendientes.shift(), { van, datos } = armar(concreto, trozo);
    alAvanzar(partes.length + 1, partes.length + 1 + pendientes.length);
    try {
      if (JSON.stringify(datos).length > MAX_BYTES) throw grande();
      const propio = new Set(trozo);
      partes.push({ r: await pedir(datos, partes.length > 0), van: van.map((x) => ({ x, contexto: !propio.has(x) })) });
    } catch (e) {
      // Pocas piezas muy detalladas: el servidor no llega a tiempo y se prueba con la mitad.
      if (e.codigo !== 'modelo_grande' || trozo.length < 2 || partes.length + pendientes.length + 2 > MAX_TROZOS) throw e;
      pendientes.unshift(trozo.slice(0, trozo.length >> 1), trozo.slice(trozo.length >> 1));
    }
  }
  return unir(partes);
}
