// Prepara lo que viaja al servidor: solo la geometría del concreto que se mide y la de
// sus vecinos de otras plantas. Ni el archivo, ni nombres, ni materiales.
import { CATEGORIAS } from './concreto.js';

/** La función de Netlify no admite más de 6 MB por petición. */
export const MAX_BYTES = 5_500_000;
const UNIDADES = 1e4;      // 0,1 mm
const TOQUE = 0.02;        // m

const caja = (e) => {
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { v } of e.cuerpos) for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < c[k]) c[k] = v[i]; if (v[i] > c[k + 3]) c[k + 3] = v[i]; }
  return c;
};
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

/**
 * @param elementos los del modelo, con su categoría ya revisada por el cliente
 * @param esConcreto (e) => bool · @param medir (e) => bool, p. ej. por planta
 * @returns {{ datos, medidos }} `medidos[i]` es el elemento de `datos.elementos[i]`
 */
export function prepararEnvio(elementos, esConcreto, medir) {
  const concreto = elementos.filter((e) => CATEGORIAS.includes(e.categoria) && esConcreto(e));
  const dentro = concreto.filter(medir), fuera = concreto.filter((e) => !medir(e));
  let vecinos = [];
  if (dentro.length && fuera.length) {
    // Los de otras plantas que tocan lo medido tapan caras: van como contexto.
    const orden = dentro.map(caja).sort((a, b) => a[2] - b[2]);
    vecinos = fuera.filter((e) => { const c = caja(e); for (const o of orden) { if (o[2] > c[5] + TOQUE) return false; if (tocan(o, c)) return true; } return false; });
  }
  const medidos = [...dentro, ...vecinos];
  return { medidos, datos: { elementos: medidos.map((e, i) => ({ c: e.categoria, ...(i >= dentro.length && { x: true }), m: e.cuerpos.map(compactar) })) } };
}
