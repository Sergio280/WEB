// Lee las partidas propias que el cliente pega en el presupuesto.
// Columnas: las que diga el encabezado; sin él, descripción · unidad · cantidad · precio unitario.
import { ambiguo, decimalDe, numero } from './numero.js';
import { sinComillas, tituloLimpio } from './leerTabla.js';

const separar = (l) => { const s = ['\t', ';', '|'].find((x) => l.includes(x)); return s ? l.split(s) : [l]; };
// De una celda con formato de moneda: «S/ 35.50», «$ 1.200», «US$ 3», «35 €».
const sinMoneda = (s) => s?.replace(/^(?:[A-Z]{1,3}\s?[/$.]{1,2}|[$€₡₲]|[A-Z]{3}\s)\s*/, '').replace(/\s*[$€₡₲]$/, '');

const TITULOS = [
  [/descrip/, /\b(partida|concepto|actividad|rubro|nombre|detalle|servico)/, /\bitem/],
  [/^(unidad(es)?( de medida)?|unid|und|uds?|un|u|u\.?m|unit|uom)\.?$/],
  [/^(cant|metrado|medicion|volumen|qty|quant)/],
  [/\b(precio|costo|valor|price|rate|cost|p\W{0,2}u)(\b|nit)/],
];
const TOTAL = /parcial|total|importe|amount/;
const CODIGO = /^\d{1,4}([.\-]\d{1,4})*\.?$/;

/** Dónde está cada dato: lista de índices, 'dudoso', o null si el encabezado no dice nada. */
function ordenDe(titulos) {
  const t = titulos.map(tituloLimpio);
  const orden = TITULOS.map((reglas) => { for (const r of reglas) { const i = t.findIndex((x) => r.test(x) && !TOTAL.test(x)); if (i >= 0) return i; } return -1; });
  if (orden.every((i) => i >= 0) && new Set(orden).size === 4) return orden;
  return orden.some((i, k) => i >= 0 && i !== k) ? 'dudoso' : null;
}

/**
 * @param sinDecimales la moneda no los usa (CLP, PYG, COP): «9.000» solo puede ser nueve mil
 * @returns {{ partidas: {descripcion, unidad, cantidad, precio}[], filas: number[], errores: {fila, codigo}[] }}
 */
export function leerPartidas(texto, sinDecimales = false) {
  const partidas = [], filas = [], errores = [];
  const tabla = String(texto || '').split(/\r?\n/).map((l) => separar(l).map(sinComillas));
  // Encabezado: entre las primeras filas, la que no lleva ningún número y nombra las columnas.
  const esDato = (x) => !Number.isNaN(numero(sinMoneda(x))), primerDato = tabla.findIndex((f) => f.some(esDato));
  const titulos = tabla.slice(0, primerDato < 0 ? undefined : primerDato).map((f, i) => [i, f.length > 1 ? ordenDe(f) : null]).filter(([, o]) => o).at(-1);
  if (titulos?.[1] === 'dudoso') return { partidas, filas, errores: [{ fila: titulos[0] + 1, codigo: 'orden_partidas' }] };
  // Sin encabezado, una hoja de S10 o similar se reconoce por su columna de ítem: «01.02».
  const conItem = !titulos && tabla.some((f) => f.length > 4) && tabla.every((f) => !f[0] || f.length < 2 || (CODIGO.test(f[0]) && f[1]));
  const orden = titulos?.[1] ?? (conItem ? [1, 2, 3, 4] : null), desde = titulos ? titulos[0] + 1 : 0;
  const lineas = tabla.map((f) => (orden ? orden.map((k) => f[k] ?? '') : f)).map(([d = '', u = '', c, p]) => [d, u, c, sinMoneda(p)]);
  // Los demás números de la tabla suelen aclarar si «1,500» son mil quinientos o uno y medio.
  const decimal = decimalDe(lineas.flatMap(([, , c, p]) => [c, p]));
  let primera = true;
  lineas.forEach(([descripcion, unidad, c, p], i) => {
    if (i < desde || (!descripcion && !unidad && !c && !p)) return;
    if (orden && !unidad && !c && !p) return;   // título de capítulo o total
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
