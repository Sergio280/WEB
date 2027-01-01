// Lo que el cliente escribe en las herramientas se guarda en SU navegador, para no
// perderlo al recargar. Nunca se envía: el servidor recibe los datos solo al calcular.
import { useEffect, useState } from 'react';

const PREFIJO = 'bims_borrador_';

export function leerGuardado(clave) {
  try { return JSON.parse(localStorage.getItem(clave)); } catch { return null; }
}
export function guardar(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* modo privado o sin sitio: no se recuerda */ }
}

/** useState que sobrevive a una recarga. Lo que falte o no sea del tipo esperado sale de `inicial`. */
export function useBorrador(clave, inicial) {
  const [valor, setValor] = useState(() => {
    const g = leerGuardado(PREFIJO + clave);
    if (g === null || typeof g !== typeof inicial) return inicial;
    return typeof g === 'object' ? { ...inicial, ...g } : g;
  });
  useEffect(() => guardar(PREFIJO + clave, valor), [clave, valor]);
  return [valor, setValor];
}

/** Si en este navegador entra otra persona, no hereda el proyecto de la anterior. */
export function borradoresDe(correo) {
  if (leerGuardado(`${PREFIJO}de`) !== correo) olvidarBorradores();
  guardar(`${PREFIJO}de`, correo);
}
/** Al cerrar sesión: en un equipo compartido, el siguiente no debe ver el proyecto. */
export function olvidarBorradores() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIJO)) localStorage.removeItem(k); } catch { /* sin almacenamiento */ }
}
