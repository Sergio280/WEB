// Lee las partidas propias que el cliente pega en el presupuesto.
// Columnas: las que diga el encabezado; sin él, descripción · unidad · cantidad · precio unitario.
import { ambiguo, decimalDe, numero } from './numero.js';
import { lineasDe, sinComillas, tituloLimpio } from './leerTabla.js';

const separar = (l) => { const s = ['\t', ';', '|'].find((x) => l.includes(x)); return s ? l.split(s) : [l]; };
// De una celda con formato de moneda: «S/ 35.50», «$ 1.200», «US$ 3», «35 €».
const sinMoneda = (s) => s?.replace(/^(?:[A-Z]{1,3}\s?[/$.]{1,2}|[$€₡₲]|[A-Z]{3}\s)\s*/, '').replace(/\s*[$€₡₲]$/, '');

const TITULOS = [
  [/descrip|descric/, /\b(partida|concepto|actividad|rubro|nombre|detalle|resumen|servico)/, /\bitem/],
  [/^(unidad(es)?( de medida)?|unid|und|uds?|un|u|u\.?m|unit|uom)\.?$/],
  [/^(cant|canpres|metrado|medicion|volumen|qty|quant)/],
  [/\b(precio|costo|valor|price|rate|cost|preco|custo|prpres|p\W{0,2}u)(\b|nit)/],
];
const TOTAL = /parcial|total|importe|amount/;
const CODIGO = /^\d{1,4}([.\-]\d{1,4})*\.?$/;
// Hasta dónde se busca el encabezado: por encima van el código del presupuesto, el cliente, la fecha…
const MAX_TITULOS = 40;

/** Dónde está cada dato: lista de índices, 'dudoso', o null si el encabezado no dice nada. */
function ordenDe(titulos) {
  const t = titulos.map(tituloLimpio);
  const orden = TITULOS.map((reglas) => { for (const r of reglas) { const i = t.findIndex((x) => r.test(x) && !TOTAL.test(x)); if (i >= 0) return i; } return -1; });
  if (orden.every((i) => i >= 0) && new Set(orden).size === 4) return orden;
  return orden.some((i, k) => i >= 0 && i !== k) ? 'dudoso' : null;
}

const esDato = (x) => !Number.isNaN(numero(sinMoneda(x)));
/** El orden de las columnas si la fila es un encabezado: varias celdas y ningún número. */
const encabezado = (f) => (f.length > 1 && !f.some(esDato) ? ordenDe(f) : null);
const conImporte = ([, , c, p]) => numero(c) > 0 && numero(sinMoneda(p)) >= 0;

/**
 * @param sinDecimales la moneda no los usa (CLP, PYG, COP): «9.000» solo puede ser nueve mil
 * @returns {{ partidas: {descripcion, unidad, cantidad, precio}[], filas: number[], errores: {fila, codigo}[] }}
 */
export function leerPartidas(texto, sinDecimales = false) {
  const partidas = [], filas = [];
  let errores = [];
  const tabla = lineasDe(texto).map((l) => separar(l).map(sinComillas));
  // S10 repite el encabezado en cada página, con el código del presupuesto y la fecha encima.
  const ordenes = tabla.map((f) => { const o = encabezado(f); return Array.isArray(o) ? o : null; });
  let primero = ordenes.slice(0, MAX_TITULOS).findIndex((o) => o);
  if (primero >= 0 && tabla.slice(0, primero).some(conImporte)) primero = -1;   // ya había partidas encima: no se pierden
  if (primero < 0) {
    const primerDato = tabla.findIndex((f) => f.some(esDato));
    const dudoso = tabla.slice(0, primerDato < 0 ? undefined : primerDato).findLastIndex((f) => encabezado(f) === 'dudoso');
    if (dudoso >= 0) return { partidas, filas, errores: [{ fila: dudoso + 1, codigo: 'orden_partidas' }] };
  }
  // Sin encabezado, una hoja de S10 o similar se reconoce por su columna de ítem: «01.02».
  const conItem = primero < 0 && tabla.some((f) => f.length > 4) && tabla.every((f) => !f[0] || f.length < 2 || (CODIGO.test(f[0]) && f[1]));
  let orden = conItem ? [1, 2, 3, 4] : null;
  const lineas = tabla.map((f, i) => {
    if (ordenes[i]) { orden = ordenes[i]; return null; }
    if (i < primero) return null;
    const [d = '', u = '', c, p] = orden ? orden.map((k) => f[k] ?? '') : f;
    return { orden, celdas: [d, u, c, sinMoneda(p)] };
  });
  // Los demás números de la tabla suelen aclarar si «1,500» son mil quinientos o uno y medio.
  const decimal = decimalDe(lineas.flatMap((l) => (l ? l.celdas.slice(2) : [])));
  let primera = true;
  lineas.forEach((linea, i) => {
    // Al llegar otro encabezado, lo que había justo encima sin unidad, cantidad ni precio era el rótulo de la página.
    if (ordenes[i]) { errores = errores.filter((e) => e.fila <= (filas.at(-1) ?? 0) || !e.rotulo); return; }
    if (!linea) return;
    const [descripcion, unidad, c, p] = linea.celdas;
    if (!descripcion && !unidad && !c && !p) return;
    if (linea.orden && !unidad && !c && !p) return;   // título de capítulo o total
    const cantidad = numero(c, decimal), precio = sinDecimales && ambiguo(p) ? numero(p.replace(/[.,]/, '')) : numero(p, decimal);
    const eraPrimera = primera;
    primera = false;
    // Encabezado: tiene las cuatro columnas y ningún número.
    if (eraPrimera && c && p && Number.isNaN(cantidad) && Number.isNaN(precio)) return;
    const codigo = p === undefined ? 'columnas_partida' : !descripcion ? 'descripcion_partida' : !(cantidad > 0) ? 'cantidad_partida' : !(precio >= 0) ? 'precio_partida'
      : !decimal && (ambiguo(c) || (ambiguo(p) && !sinDecimales)) ? 'numero_ambiguo' : null;
    const sinCantidad = Number.isNaN(cantidad), sinPrecio = Number.isNaN(precio), conUnidad = /^\D{1,2}[\d²³]?$|^(und|glb|pza|est)\.?$/i.test(unidad);
    if (codigo) errores.push({ fila: i + 1, codigo, rotulo: descripcion ? sinCantidad && sinPrecio && !conUnidad : sinCantidad || sinPrecio });
    else { partidas.push({ descripcion, unidad, cantidad, precio }); filas.push(i + 1); }
  });
  return { partidas, filas, errores: errores.map(({ fila, codigo }) => ({ fila, codigo })) };
}
