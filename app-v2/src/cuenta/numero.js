// Números como los escribe la gente: «1,25» · «1.25» · «1.234,5» · «1,234.5» · «1 234,5».
// «1,500» es mil quinientos en Perú y uno y medio en España: leerlo mal multiplica o
// divide por mil sin que nadie lo note. Quien llama decide qué hacer con esos.

const limpio = (s) => String(s ?? '').trim();

/** «1,500» o «9.000»: no se sabe si el separador es de miles o decimal. */
export const ambiguo = (s) => /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(limpio(s));

/** @param decimal ',' o '.' si se sabe cuál usa quien escribe; decide los ambiguos. NaN si no es un número. */
export function numero(s, decimal) {
  let t = limpio(s);
  // El espacio solo separa miles: «3 5» no es treinta y cinco.
  if (/\s/.test(t)) { if (!/^[+-]?\d{1,3}(\s\d{3})+([.,]\d+)?$/.test(t)) return NaN; t = t.replace(/\s/g, ''); }
  const coma = t.lastIndexOf(','), punto = t.lastIndexOf('.');
  if (coma >= 0 && punto >= 0) {
    const [miles, dec] = coma > punto ? ['.', ','] : [',', '.'];
    if (!new RegExp(`^[+-]?\\d{1,3}(\\${miles}\\d{3})+\\${dec}\\d*$`).test(t)) return NaN;
    t = t.replaceAll(miles, '').replace(dec, '.');
  } else if (/^[+-]?\d{1,3}(?:(?:,\d{3}){2,}|(?:\.\d{3}){2,})$/.test(t)) t = t.replace(/[.,]/g, '');
  else if (decimal && ambiguo(t) && !t.includes(decimal)) t = t.replace(/[.,]/, '');
  else t = t.replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

/** El separador decimal que delatan otros números escritos por la misma mano, o undefined si no se sabe. */
export function decimalDe(textos) {
  const votos = new Set();
  for (const s of textos) {
    const t = limpio(s).replace(/\s/g, '');
    if (Number.isNaN(numero(t)) || ambiguo(t)) continue;
    const signos = t.match(/[.,]/g) || [], ultimo = signos.at(-1);
    if (!ultimo) continue;
    const repetido = signos.length > 1 && signos.every((x) => x === ultimo);
    votos.add(repetido ? (ultimo === ',' ? '.' : ',') : ultimo);
  }
  return votos.size === 1 ? [...votos][0] : undefined;
}

/** Cómo escribir un número ambiguo para que no lo sea: «1,500» → ['1500', '1,50']. */
export const opciones = (s) => {
  const t = limpio(s), sep = t.match(/[.,]/)[0];
  return [t.replace(sep, ''), Number(t.replace(sep, '.')).toFixed(2).replace('.', sep)];
};
