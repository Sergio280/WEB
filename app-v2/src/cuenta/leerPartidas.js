// Lee las partidas propias que el cliente pega en el presupuesto.
// Columnas: descripción · unidad · cantidad · precio unitario.
import { ambiguo, decimalDe, numero } from './numero.js';
import { sinComillas } from './leerTabla.js';

const separar = (l) => { const s = ['\t', ';', '|'].find((x) => l.includes(x)); return s ? l.split(s) : [l]; };
// De una celda con formato de moneda: «S/ 35.50», «$ 1.200», «US$ 3», «35 €».
const sinMoneda = (s) => s?.replace(/^(?:[A-Z]{1,3}\s?[/$.]{1,2}|[$€₡₲]|[A-Z]{3}\s)\s*/, '').replace(/\s*[$€₡₲]$/, '');

/**
 * @param sinDecimales la moneda no los usa (CLP, PYG, COP): «9.000» solo puede ser nueve mil
 * @returns {{ partidas: {descripcion, unidad, cantidad, precio}[], filas: number[], errores: {fila, codigo}[] }}
 */
export function leerPartidas(texto, sinDecimales = false) {
  const partidas = [], filas = [], errores = [];
  const lineas = String(texto || '').split(/\r?\n/).map((l) => separar(l).map(sinComillas)).map(([d = '', u = '', c, p]) => [d, u, c, sinMoneda(p)]);
  // Los demás números de la tabla suelen aclarar si «1,500» son mil quinientos o uno y medio.
  const decimal = decimalDe(lineas.flatMap(([, , c, p]) => [c, p]));
  let primera = true;
  lineas.forEach(([descripcion, unidad, c, p], i) => {
    if (!descripcion && !unidad && !c && !p) return;
    const cantidad = numero(c, decimal), precio = sinDecimales && ambiguo(p) ? numero(p.replace(/[.,]/, '')) : numero(p, decimal);
    const eraPrimera = primera;
    primera = false;
    // Encabezado: tiene las cuatro columnas y ningún número.
    if (eraPrimera && c && p && Number.isNaN(cantidad) && Number.isNaN(precio)) return;
    const codigo = p === undefined ? 'columnas_partida' : !descripcion ? 'descripcion_partida' : !(cantidad > 0) ? 'cantidad_partida' : !(precio >= 0) ? 'precio_partida'
      : !decimal && (ambiguo(c) || (ambiguo(p) && !sinDecimales)) ? 'numero_ambiguo' : null;
    if (codigo) errores.push({ fila: i + 1, codigo });
    else { partidas.push({ descripcion, unidad, cantidad, precio }); filas.push(i + 1); }
  });
  return { partidas, filas, errores };
}
