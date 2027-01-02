// Losas y vigas que parecen apoyadas en el terreno: contra el suelo no hay tablero, y el fondo no se cuenta.
// El IFC rara vez lo dice, así que solo se sugiere: lo decide el cliente.

/** m: por debajo de esto no cabe una planta, y casi nunca un encofrado con sus puntales. */
const ALTO_LIBRE = 1.9;
const CERCA = 1, ENCIMA = 1, TOQUE = 0.05;   // m
const POCOS = 0.1, PARTE = 0.3;     // de los apoyos y de la losa: lo que puede ser un foso
const SOSTIENEN = new Set(['columnas', 'muros', 'cimentacion', 'pilotes']);

export const cajaDe = (e) => {
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { v } of e.cuerpos) for (let i = 0; i < v.length; i++) { const k = i % 3; if (v[i] < c[k]) c[k] = v[i]; if (v[i] > c[k + 3]) c[k + 3] = v[i]; }
  return c;
};
const sobre = (a, b, margen) => a[0] < b[3] + margen && b[0] < a[3] + margen && a[1] < b[4] + margen && b[1] < a[4] + margen;
const planta = (c) => (c[3] - c[0]) * (c[4] - c[1]);
const comun = (a, b) => Math.max(0, Math.min(a[3], b[3]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[4], b[4]) - Math.max(a[1], b[1]));

/**
 * Una losa está en el suelo si es el piso de algo (hay columnas o muros que siguen por encima) y debajo no cabe una planta:
 * ni otra losa, ni columnas o muros que bajen lo bastante. Una zapata cuenta por su cara de arriba.
 * Un foso de ascensor baja más que el resto: lo que solo está bajo una parte pequeña de la losa no cambia nada.
 * Una viga, si toca una losa de esas o una zapata y no sobresale por encima: es de cimentación.
 * @returns {Set<number>} ids de losas y vigas
 */
export function sobreElTerreno(elementos) {
  const cajas = elementos.filter((e) => e.categoria && !e.lejos).map((e) => ({ e, c: cajaDe(e) }));
  const de = (...cuales) => cajas.filter(({ e }) => cuales.includes(e.categoria));
  const apoyos = cajas.filter(({ e }) => SOSTIENEN.has(e.categoria)), losas = de('losas');
  const bases = de('losas', 'cimentacion').filter(({ e, c }) => {
    const suyos = apoyos.filter((x) => x.e !== e && sobre(c, x.c, CERCA));
    if (!suyos.some((x) => x.e.categoria !== 'cimentacion' && x.c[5] > c[5] + ENCIMA)) return false;
    const hondos = suyos.filter((x) => c[2] - (x.e.categoria === 'cimentacion' ? x.c[5] : x.c[2]) >= ALTO_LIBRE);
    const marco = hondos.reduce((m, x) => m.map((v, k) => (k < 3 ? Math.min : Math.max)(v, x.c[k])), [Infinity, Infinity, 0, -Infinity, -Infinity, 0]);
    // Cuántos: descarta los balcones, con medio apoyo en la planta de abajo. Dónde: descarta una azotea con muchos parapetos.
    if (hondos.length > suyos.length * POCOS || (hondos.length && comun(c, marco) > planta(c) * PARTE)) return false;
    const debajo = losas.reduce((s, x) => (x.e !== e && x.c[5] < c[2] - 0.05 ? s + comun(c, x.c) : s), 0);
    return debajo <= planta(c) * PARTE;
  });
  const vigas = de('vigas').filter(({ c }) => bases.some((b) => sobre(c, b.c, TOQUE) && c[5] <= b.c[5] + TOQUE && c[5] > b.c[2] - ALTO_LIBRE));
  return new Set([...bases.filter(({ e }) => e.categoria === 'losas'), ...vigas].map(({ e }) => e.id));
}
