// Lo que el despiece pasa al presupuesto: el peso de las piezas y cuánto más hay que
// pagar (chatarra sobre lo colocado, no sobre lo comprado). Los retazos útiles no cuentan.
export const aceroDe = (plan) => ({
  kg: Math.round(plan.kg * 10) / 10,
  desperdicio: Math.round(plan.diametros.reduce((s, x) => s + x.chatarraM * x.kgPorMetro, 0) / plan.kg * 1e4) / 100,
});

/** Las barras de un IFC como lista para el despiece, en mm. @param planta índice, o '' para todas */
export function listaDeBarras(barras, planta, cabecera) {
  const suma = new Map();
  for (const b of barras) {
    if (planta !== '' && b.planta !== Number(planta)) continue;
    const k = `${b.diametroMm}\t${b.largoMm}`;
    suma.set(k, (suma.get(k) || 0) + b.cantidad);
  }
  const filas = [...suma].sort(([a], [b]) => { const [d, l] = a.split('\t').map(Number), [e, m] = b.split('\t').map(Number); return d - e || m - l; });
  return { cantidad: filas.reduce((s, [, n]) => s + n, 0), lista: [cabecera, ...filas.map(([k, n]) => `${k}\t${n}`)].join('\n') };
}
