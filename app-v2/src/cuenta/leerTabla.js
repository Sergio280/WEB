// Lee la lista de barras que el cliente pega desde Excel o escribe a mano.
// Columnas: diámetro · longitud · cantidad · marca (opcional).

// Diámetro NOMINAL de las barras en pulgadas, por octavos. Las mayores de 1" no
// miden su fracción: la de 1 1/4" (#10) mide 32,26 mm, no 31,75, y pesa un 3 % más.
const OCTAVOS = { 2: 6.35, 3: 9.53, 4: 12.7, 5: 15.88, 6: 19.05, 7: 22.23, 8: 25.4, 9: 28.65, 10: 32.26, 11: 35.81, 14: 43, 18: 57.33 };
const enPulgadas = (pulg) => OCTAVOS[pulg * 8] ?? Math.round(pulg * 2540) / 100;
const DIAMETRO_MIN = 4;

/** Número con coma o punto decimal: «1,25» · «1.25» · «1.234,5» · «1,234.5». NaN si no lo es. */
export function numero(s) {
  let t = String(s ?? '').trim().replace(/\s/g, '');
  const coma = t.lastIndexOf(','), punto = t.lastIndexOf('.');
  if (coma >= 0 && punto >= 0) t = coma > punto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (coma >= 0) t = t.replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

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

const METROS = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048 };
export const UNIDADES = Object.keys(METROS);

function separar(linea) {
  for (const s of ['\t', ';', '|']) if (linea.includes(s)) return linea.split(s);
  // Comas: solo si separan columnas («12.7,3.5,4»), no decimales («12,7 3,5 4»).
  if (!/\s/.test(linea.trim()) && (linea.match(/,/g) || []).length >= 2) return linea.split(',');
  // Espacios: «1 3/8"» es un solo dato.
  const m = linea.trim().match(/^(\d+\s+\d+\/\d+\S*|\S+(?:\s+mm)?)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/i);
  return m ? m.slice(1).map((x) => x ?? '') : [linea];
}

/**
 * @returns {{ piezas: {diametroMm, longitudM, cantidad, marca}[], filas: number[], errores: {fila, codigo}[] }}
 *          `filas[i]` es la línea del texto de la que sale `piezas[i]`.
 */
export function leerTabla(texto, unidad = 'm') {
  const piezas = [], filas = [], errores = [];
  const lineas = String(texto || '').split(/\r?\n/);
  let primera = true;
  lineas.forEach((linea, i) => {
    if (!linea.trim()) return;
    const [d, l, n, ...resto] = separar(linea).map((x) => x.trim());
    const eraPrimera = primera;
    primera = false;
    // Encabezado: la primera línea no tiene ningún número donde van los datos.
    if (eraPrimera && Number.isNaN(numero(l)) && Number.isNaN(numero(n)) && Number.isNaN(diametro(d))) return;

    const diametroMm = diametro(d);
    // «3,200» en mm son 3200, no 3,2: ahí el separador es de millares.
    const largo = /^(mm|cm)$/.test(unidad) && /^[1-9]\d{0,2}[.,]\d{3}$/.test(l) ? l.replace(/[.,]/, '') : l;
    const longitudM = Math.round(numero(largo) * METROS[unidad] * 1e4) / 1e4;
    const cantidad = numero(n);
    const codigo = Number.isNaN(diametroMm) ? 'diametro_invalido'
      : !(longitudM > 0) ? 'longitud_invalida'
      : !(Number.isInteger(cantidad) && cantidad > 0) ? 'cantidad_invalida' : null;
    if (codigo) errores.push({ fila: i + 1, codigo });
    else {
      piezas.push({ diametroMm, longitudM, cantidad, marca: resto.join(' ').trim() });
      filas.push(i + 1);
    }
  });
  return { piezas, filas, errores };
}
