// Medidas rápidas de un elemento a partir de su malla, sin pedir nada al servidor. Son para avisar y comprobar, no para metrar.

/**
 * @returns {{ volumen: number, arriba: number, espesor: number, ancho: number, maciza: boolean }} m³, m² de las caras que miran hacia arriba,
 *          espesor en esa dirección, ancho en la de sus caras verticales más grandes, y si es una placa lisa de ese espesor, aunque esté inclinada
 */
export function solido(e) {
  let volumen = 0, lado = 0;
  const verticales = new Map();   // grados → m²
  const n = [0, 0, 0], o = e.cuerpos[0].v, de = (c, i) => [0, 1, 2].map((k) => c.v[3 * c.t[i] + k] - o[k]);
  for (const c of e.cuerpos) {
    for (let i = 0; i < c.t.length; i += 3) {
      const a = de(c, i), b = de(c, i + 1), d = de(c, i + 2), u = b.map((x, k) => x - a[k]), w = d.map((x, k) => x - a[k]);
      const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], doble = Math.hypot(...x);
      volumen += (a[0] * x[0] + a[1] * x[1] + a[2] * x[2]) / 6;
      if (Math.abs(x[2]) < doble / 2) {
        const g = (Math.round((Math.atan2(x[1], x[0]) * 180) / Math.PI) + 360) % 180;
        verticales.set(g, (verticales.get(g) || 0) + doble / 2); lado += doble / 2;
      }
      else if (x[2] > 0) for (const k of [0, 1, 2]) n[k] += x[k] / 2;
    }
  }
  volumen = Math.abs(volumen);
  const arriba = Math.hypot(...n);
  const entre = ([a, b, c]) => {
    let min = Infinity, max = -Infinity;
    for (const { v } of e.cuerpos) for (let i = 0; i < v.length; i += 3) { const h = v[i] * a + v[i + 1] * b + v[i + 2] * c; min = Math.min(min, h); max = Math.max(max, h); }
    return max - min;
  };
  const espesor = entre(n.map((x) => x / arriba)), [grados] = [...verticales].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]), r = (grados * Math.PI) / 180;
  // En un muro curvo o en L no hay una dirección: se estima con sus dos caras, y un margen por los cantos.
  const ancho = Math.min(entre([Math.cos(r), Math.sin(r), 0]), (2.6 * volumen) / lado);
  return { volumen, arriba, espesor, ancho, maciza: volumen > 0.85 * arriba * espesor };
}

/**
 * Qué parte del volumen dibujado no es concreto, según los espesores de las capas (tarrajeo, contrapiso, aislamiento).
 * Hay programas que exportan solo el núcleo: si el espesor dibujado se parece más al del concreto, no se descuenta nada.
 * @param capas {{ concreto: number, total: number }} en metros
 */
export function parteAjena(e, { concreto, total }) {
  if (!['muros', 'losas', 'cimentacion'].includes(e.categoria)) return 0;
  const { volumen, arriba, ancho } = solido(e);
  return (e.categoria === 'muros' ? ancho : volumen / arriba) > Math.sqrt(concreto * total) ? 1 - concreto / total : 0;
}
