import { fuerte, hoja, num, txt } from './libro.js';
import { CATEGORIAS } from './ifc/concreto.js';

const DEC = '#,##0.00';

/**
 * Hojas del libro.
 * @param medidos los elementos del modelo, en el orden de `salida.elementos`
 * @param titulo líneas que dicen de qué modelo, planta y día es
 */
export function hojasEncofrado(salida, medidos, plantas, m, titulo) {
  const c = m.cols, suma = (f) => salida.categorias.reduce((s, x) => s + f(x), 0);
  const medidas = (x) => [x.costadosM2, x.fondosM2, x.costadosM2 + x.fondosM2, x.volumenM3].map((v) => num(v, DEC));
  const colMedidas = [[c.costados, 14], [c.fondos, 14], [c.area, 15], [c.volumen, 14]];
  const resumen = [
    ...salida.categorias.map((x) => [txt(m.categorias[x.categoria]), num(x.elementos), ...medidas(x)]),
    [txt(m.total), num(suma((x) => x.elementos)), num(suma((x) => x.costadosM2), DEC), num(suma((x) => x.fondosM2), DEC), num(salida.areaM2, DEC), num(salida.volumenM3, DEC)].map(fuerte),
  ];
  const detalle = salida.elementos.map((x, i) => {
    const e = medidos[i];
    return [txt(e.nombre || e.tipo), txt(m.categorias[e.categoria]), txt(e.material), txt(plantas[e.planta]?.nombre), ...medidas(x)];
  });
  // Metrado por planta, de abajo arriba; lo que no está en ninguna, al final.
  const porPlanta = new Map();
  salida.elementos.forEach((x, i) => {
    const { planta, categoria } = medidos[i], clave = `${planta < 0 ? plantas.length : planta}|${CATEGORIAS.indexOf(categoria)}`;
    if (!porPlanta.has(clave)) porPlanta.set(clave, { planta, categoria, elementos: 0, costadosM2: 0, fondosM2: 0, volumenM3: 0 });
    const g = porPlanta.get(clave);
    g.elementos++; for (const k of ['costadosM2', 'fondosM2', 'volumenM3']) g[k] += x[k];
  });
  const grupos = [...porPlanta].sort(([a], [b]) => { const [p, c1] = a.split('|').map(Number), [q, c2] = b.split('|').map(Number); return p - q || c1 - c2; }).map(([, g]) => g);
  const pisos = grupos.map((g) => [txt(plantas[g.planta]?.nombre), txt(m.categorias[g.categoria]), num(g.elementos), ...medidas(g)]);
  return [
    hoja(m.hojas.resumen, titulo, [[c.categoria, 22], [c.elementos, 12], ...colMedidas], resumen, [[m.aviso]]),
    ...(new Set(grupos.map((g) => g.planta)).size > 1 ? [hoja(m.hojas.plantas, titulo, [[m.planta, 26], [c.categoria, 18], [c.elementos, 12], ...colMedidas], pisos)] : []),
    hoja(m.hojas.elementos, titulo, [[m.nombre, 44], [c.categoria, 16], [m.material, 28], [m.planta, 22], ...colMedidas], detalle),
  ];
}
