// Lee la lista de barras que el cliente pega desde Excel o escribe a mano.
// Columnas: diámetro · longitud · cantidad · marca (opcional).
import { ambiguo, numero } from './numero.js';

// Diámetro NOMINAL de las barras en pulgadas, por octavos. Las mayores de 1" no
// miden su fracción: la de 1 1/4" (#10) mide 32,26 mm, no 31,75, y pesa un 3 % más.
const OCTAVOS = { 2: 6.35, 3: 9.53, 4: 12.7, 5: 15.88, 6: 19.05, 7: 22.23, 8: 25.4, 9: 28.65, 10: 32.26, 11: 35.81, 14: 43, 18: 57.33 };
const enPulgadas = (pulg) => OCTAVOS[pulg * 8] ?? Math.round(pulg * 2540) / 100;
const DIAMETRO_MIN = 4;
const LARGO_MAX = 100;   // m: más es una unidad mal elegida

/** Diámetro en mm: «12», «Ø12 mm», «1/2"», «1 3/8"», «#4». NaN si no se entiende. */
export function diametro(s) {
  const t = String(s ?? '').trim().replace(/^[øØφΦ]\s*/, '').replace(/[”″]|''/g, '"');
  let m = t.match(/^#\s*(\d+)$/);
  if (m) return enPulgadas(Number(m[1]) / 8);
  m = t.match(/^(?:(\d+)[\s-]+)?(\d+)\/(\d+)\s*(?:"|in|pulg\.?)?$/i);
  if (m) return Number(m[3]) ? enPulgadas(Number(m[1] || 0) + Number(m[2]) / Number(m[3])) : NaN;
  m = t.match(/^([\d.,]+)\s*(?:"|in|pulg\.?)$/i);
  if (m) return enPulgadas(numero(m[1]));
  const mm = numero(t.replace(/\s*mm$/i, ''));
  // Un «1» suelto es casi seguro una barra de 1" sin las comillas, no 1 mm.
  return mm >= DIAMETRO_MIN ? mm : NaN;
}

/** Cómo llama el cliente a la barra, si no es por sus milímetros: «1/2"», «1 3/8"», «#4». '' si es en mm. */
function rotulo(s) {
  const t = String(s ?? '').trim().replace(/^[øØφΦ]\s*/, '').replace(/[”″]|''/g, '"').replace(/\s*(?:"|in|pulg\.?)$/i, '"');
  if (/^#\s*\d+$/.test(t)) return t.replace(/\s/g, '');
  return /\d\/\d/.test(t) || t.endsWith('"') ? t.replace(/"?$/, '"').replace(/^(\d+)[\s-]+/, '$1 ') : '';
}

/** El diámetro de una barra del modelo como se pide al comprarla: 9,5 mm es una de 3/8"; 10 o 16 mm son milímetros. */
export function comoSeCompra(mm) {
  const o = Object.keys(OCTAVOS).find((k) => Math.abs(OCTAVOS[k] - mm) < 0.08);
  if (!o) return String(mm);
  const de = o % 8 === 0 ? 1 : o % 4 === 0 ? 2 : o % 2 === 0 ? 4 : 8, resto = (o % 8) / (8 / de);
  return `${[Math.floor(o / 8) || '', resto ? `${resto}/${de}` : ''].filter(Boolean).join(' ')}"`;
}

/** «1/2"» para 12,7 si el cliente la llamó así. */
export const nombreBarra = (rotulos, mm) => Object.entries(rotulos || {}).find(([k]) => Math.abs(k - mm) < 0.06)?.[1] || '';

/** De qué marcas son los cortes de una varilla: [[3.2, 'V-101, V-102'], …]. */
export function marcasDe(piezas, diametroMm, cortesM) {
  return [...new Set(cortesM)].flatMap((c) => {
    const marcas = [...new Set((piezas || []).filter((p) => p.marca && Math.abs(p.diametroMm - diametroMm) < 0.06 && Math.abs(p.longitudM - c) < 0.0011).map((p) => p.marca))];
    return marcas.length ? [[c, marcas.join(', ')]] : [];
  });
}

// Excel y Word cambian solos «1/2» por «½»: «1¼"» → «1 1/4"».
export const sinFracciones = (s) => s.replace(/(\d?)[ ]?([¼½¾⅛⅜⅝⅞])/g, (_, entero, f) => (entero ? `${entero} ` : _[0] === ' ' ? ' ' : '') + f.normalize('NFKC').replace('⁄', '/'));

const METROS = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048 };
export const UNIDADES = Object.keys(METROS);

/** Una longitud en metros. Si la celda trae su unidad, como en las tablas de Revit («3200 mm», «10' - 6 1/2"»), manda esa. */
function enMetros(s, unidad) {
  const t = String(s ?? '').trim().replace(/[’′]/g, "'").replace(/[”″]|''/g, '"');
  const p = /['"]$/.test(t) && t.match(/^(?:(\d+)\s*'\s*-?\s*)?(?:(\d+(?:\.\d+)?)?\s*(?:(\d+)\/(\d+))?\s*")?$/);
  if (p) return (Number(p[1] || 0) * 12 + Number(p[2] || 0) + (p[3] ? Number(p[3]) / Number(p[4]) : 0)) * 0.0254;
  const [, cifra, suya = unidad] = t.match(/^(.*?\d)\s*(mm|cm|m|ft)$/i) || [null, t];
  const u = suya.toLowerCase();
  // «3,200» en mm son 3200, no 3,2: ahí el separador es de millares.
  return numero(/^(mm|cm)$/.test(u) && /^[1-9]\d{0,2}[.,]\d{3}$/.test(cifra) ? cifra.replace(/[.,]/, '') : cifra) * METROS[u];
}

/** Una celda copiada entre comillas, con las suyas dobladas: se devuelve como estaba. */
export const sinComillas = (x) => { const t = x.trim(); return /^"([^"]|"")*"$/.test(t) ? t.slice(1, -1).replace(/""/g, '"').trim() : t; };

/**
 * El texto pegado, en líneas. Excel copia una celda con saltos de línea entre comillas y en varias líneas:
 * se junta en la primera y las demás quedan vacías, para que los números de fila sigan siendo los que ve el cliente.
 */
export function lineasDe(texto) {
  const l = String(texto || '').split(/\r?\n/), salida = [];
  const impares = (x) => (x.match(/"/g) || []).length % 2 === 1;
  for (let i = 0; i < l.length; i++) {
    const inicio = i;
    let linea = l[i];
    for (;;) {
      const ultima = linea.split('\t').at(-1);
      // Una celda con solo «"» es un «ídem», no el principio de una en varias líneas.
      if (ultima.length < 2 || ultima[0] !== '"' || !impares(ultima)) break;
      let j = i + 1;
      while (j < l.length && j - i < 20 && !l[j].includes('\t') && !impares(l[j])) j++;
      const cierre = l[j]?.split('\t')[0];
      if (!cierre?.endsWith('"') || !impares(cierre)) break;
      linea = [linea, ...l.slice(i + 1, j + 1)].join(' ');
      i = j;
    }
    salida.push(linea, ...Array(i - inicio).fill(''));
  }
  // Columnas vacías a la izquierda de toda la hoja: son su margen.
  const margen = salida.reduce((m, x) => (x.trim() ? Math.min(m, x.match(/^\t*/)[0].length) : m), Infinity);
  return margen > 0 && margen < Infinity ? salida.map((x) => x.slice(margen)) : salida;
}

function separar(linea) {
  for (const s of ['\t', ';', '|']) if (linea.includes(s)) return linea.split(s);
  // Comas: solo si separan columnas («12.7,3.5,4»), no decimales («12,7 3,5 4»).
  if (!/\s/.test(linea.trim()) && (linea.match(/,/g) || []).length >= 2) return linea.split(',');
  // Espacios: «1 3/8"», «Ø 12», «12 mm» o «1/2 in» son un solo dato.
  const m = linea.trim().match(/^((?:[øØφΦ#]\s+)?(?:\d+\s+\d+\/\d+\S*|\S+)(?:\s+(?:mm|in|pulg\.?))?)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/i);
  return m ? m.slice(1).map((x) => x ?? '') : [linea];
}

// Cómo se titula cada columna en las listas de barras, sin tildes y en minúsculas.
const ES = {
  diametro: /[øφ]|\b(diam|bitola|calibre|bar size)|\bdia\b/,
  longitud: /\b(long|largo|length|len\b|l\b|comp(r|\b))/,
  cantidad: /\b(cant|qty|quant|count|pcs|pza?s|piezas|unidades|und?s?\b)|\b(n|no|num|numero|total)\b\W*((de|of)\s)?(barras|varillas|piezas|fierros|bars)/,
  // Un multiplicador: la cantidad de al lado es la de un solo elemento.
  veces: /\b(n|no|num|numero)\b\W*((de|of)\s)?(elem|miembro|member|estruct|veces)|\bveces\b|\brepet/,
  marca: /\b(marca|mark|posicion|pos|codigo|tag|id|elemento|element|descripcion|description)\b/,
};

/** Un título de columna, sin tildes y en minúsculas. */
export const tituloLimpio = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[°º]/g, ' ').trim();

/** Qué columna es cada dato según el encabezado: [diámetro, longitud, cantidad, marca, «Por grupo»]; null si no dice nada; 'dudoso' si no basta para saberlo. */
function ordenDe(titulos) {
  const t = titulos.map(tituloLimpio);
  const cuales = (r, no) => t.flatMap((x, i) => (r.test(x) && !no?.test(x) ? [i] : []));
  const una = (c, mejor) => (c.length === 1 ? c : c.filter((i) => mejor.test(t[i])));
  const d = cuales(ES.diametro).slice(0, 1), largos = cuales(ES.longitud, /total|parcial/), cantidades = cuales(ES.cantidad, ES.veces);
  const l = una(largos, /corte|cut/), totales = cantidades.filter((i) => /total/.test(t[i]));
  // La planilla de BIMS: «Por grupo», «Veces» y «Total». Sin «Por grupo» al lado, un «Total» a secas pueden ser metros.
  const porGrupo = t.findIndex((x) => /^(por grupo|per group)$/.test(x));
  if (porGrupo >= 0) totales.push(...cuales(/^total$/));
  const n = totales.length || cuales(ES.veces).length ? totales : una(cantidades, /total/);
  if (d.length && l.length === 1 && n.length === 1) return [d[0], l[0], n[0], cuales(ES.marca).find((i) => ![d[0], l[0], n[0]].includes(i)) ?? -1, porGrupo];
  const enSuSitio = [d, largos, cantidades].every((c, k) => c.every((i) => i === k));
  return enSuSitio && !cuales(ES.veces).length ? null : 'dudoso';
}

// Hasta dónde se busca el encabezado: por encima van el título, el proyecto, la fecha…
const MAX_TITULOS = 40;

/**
 * Los títulos de las columnas de una fila: lo que devuelve ordenDe(), o undefined si la fila no es un encabezado.
 * Una sola celda es el título de la hoja («PIEZAS REQUERIDAS»), no sus columnas.
 */
function encabezado(celdas) {
  if (celdas.filter((x) => x).length < 2 || celdas.some((x) => !Number.isNaN(numero(x)) || !Number.isNaN(diametro(x)))) return undefined;
  return ordenDe(celdas);
}

/**
 * Las columnas van en el orden que diga el encabezado; sin él: diámetro, longitud, cantidad y marca.
 * @returns {{ piezas: {diametroMm, longitudM, cantidad, marca}[], filas: number[], errores: {fila, codigo, unidad?}[], rotulos: Object }}
 *          `filas[i]` es la línea del texto de la que sale `piezas[i]`; `rotulos`, cómo llama a cada diámetro.
 */
export function leerTabla(texto, unidad = 'm') {
  const piezas = [], filas = [], rotulos = {};
  let errores = [];
  const lineas = lineasDe(sinFracciones(String(texto || '')));
  // «1,500» barras son mil quinientas: no las hay de una y media. «1,000» podría ser 1 con tres decimales,
  // salvo que otra fila lleve una cantidad sin ellos («350»).
  let sinDecimales, orden = null;
  const tabla = lineas.map((l) => (l.trim() ? separar(l).map(sinComillas) : null));
  const esPieza = (c) => c && !Number.isNaN(diametro(c[0])) && enMetros(c[1], unidad) > 0 && numero(c[2]) > 0;
  // Lo que hay encima del encabezado no son barras, aunque lleve números («Losa 1», «Proyecto: 2024»).
  // Sin encabezado, se saltan las primeras filas mientras ninguna celda sea un dato.
  const arriba = tabla.slice(0, MAX_TITULOS).map((c) => c && encabezado(c));
  let inicio = arriba.findIndex((x) => Array.isArray(x));
  if (inicio < 0) inicio = arriba.findIndex((x) => x);
  if (inicio < 0 || tabla.slice(0, inicio).some(esPieza)) inicio = tabla.findIndex((c) => c?.some((x) => !Number.isNaN(numero(x)) || !Number.isNaN(diametro(x))));
  if (inicio < 0) inicio = tabla.length;
  for (const [i, celdas] of tabla.entries()) {
    if (!celdas || i < inicio) continue;
    // Al pegar varias hojas seguidas, cada encabezado manda sobre las filas que lleva debajo.
    const suyo = encabezado(celdas);
    if (suyo) {
      const enTitulo = celdas[suyo[1]]?.match(/\b(mm|cm|m|ft)\b/i)?.[1].toLowerCase();
      const codigo = suyo === 'dudoso' ? 'orden_columnas' : enTitulo && enTitulo !== unidad ? 'unidad_columna' : null;
      if (codigo) return { piezas: [], filas: [], errores: [{ fila: i + 1, codigo, ...(codigo === 'unidad_columna' && { unidad: enTitulo }) }], rotulos };
      orden = suyo;
      // Lo que había justo encima sin un solo dato de barra es el título de esta hoja («Losa 2», la fecha…).
      errores = errores.filter((e) => !e.titulo || e.fila < (filas.at(-1) ?? 0));
      continue;
    }
    const [d, l, cuantas, ...resto] = orden ? orden.slice(0, 4).map((k) => celdas[k] ?? '') : celdas;
    // BIMS deja sin cantidad las barras por metros corridos: una línea con todo su largo.
    const corrida = !cuantas && orden?.[4] >= 0 && !celdas[orden[4]], n = corrida ? '1' : cuantas;
    if (orden && !d && !l) continue;   // un total o un subtítulo: no dice ni barra ni largo
    sinDecimales ??= tabla.some((x) => /^\d{1,3}$/.test(x?.[orden ? orden[2] : 2] ?? ''));

    const diametroMm = diametro(d);
    const longitudM = Math.round(enMetros(l, unidad) * 1e4) / 1e4;
    const miles = ambiguo(n), cantidad = numero(miles ? n.replace(/[.,]/, '') : n);
    const codigo = Number.isNaN(diametroMm) ? 'diametro_invalido'
      : !(longitudM > 0 && longitudM <= (corrida ? Infinity : LARGO_MAX)) ? 'longitud_invalida'
      : !(Number.isInteger(cantidad) && cantidad > 0) ? 'cantidad_invalida'
      : miles && /000$/.test(n.trim()) && !sinDecimales ? 'numero_ambiguo' : null;
    if (codigo) errores.push({ fila: i + 1, codigo, titulo: Number.isNaN(diametroMm) && !(longitudM > 0) && !(cantidad > 0) });
    else {
      piezas.push({ diametroMm, longitudM, cantidad, marca: resto.join(' ').trim() });
      filas.push(i + 1);
      const r = rotulo(d);
      if (r) rotulos[diametroMm] ??= r;
    }
  }
  return { piezas, filas, errores: errores.map(({ fila, codigo }) => ({ fila, codigo })), rotulos };
}
