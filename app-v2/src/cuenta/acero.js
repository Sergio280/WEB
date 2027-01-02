import { ambiguo, numero } from './numero.js';
import { comoSeCompra, diametro, nombreBarra } from './leerTabla.js';

// Lo que el despiece pasa al presupuesto: el peso de las piezas y cuánto más hay que
// pagar (chatarra sobre lo colocado, no sobre lo comprado). Los retazos útiles no cuentan.
export const aceroDe = (plan) => ({
  kg: Math.round(plan.kg * 10) / 10,
  desperdicio: Math.round(plan.diametros.reduce((s, x) => s + x.chatarraM * x.kgPorMetro, 0) / plan.kg * 1e4) / 100,
});

/** Diámetros que no estaban en la tabla de pesos: van con el teórico y hay que decirlo, como hace BIMS. */
export const sinPeso = (planes) => [...new Set(planes.flatMap((p) => p.diametros.filter((x) => x.fuentePeso === 'teorico').map((x) => x.diametroMm)))].sort((a, b) => a - b);

/** De dónde salen los pesos, en una frase. @param mm cómo se escribe un diámetro */
export const pesosUsados = (salida, d, mm) => `${d.catalogoUsado}: ${salida.catalogo}.${salida.sinPeso?.length ? ` ${d.sinPeso.replace('{lista}', salida.sinPeso.map((x) => `Ø ${mm(x)}`).join(', '))}` : ''}`;

/** Lo que pesan las varillas enteras: es como cotiza el proveedor. */
export const kgCompra = (x, barraM) => x.barras * barraM * x.kgPorMetro;

/** Cuantías: kg de acero y m² de encofrado por m³ de concreto. Delatan un metrado en otra unidad. null si aún no se puede. */
export function cuantias(metrados) {
  const total = (inicio) => Object.entries(metrados).filter(([k, v]) => k.startsWith(inicio) && String(v).trim()).reduce((s, [, v]) => s + (ambiguo(v) ? NaN : numero(v)), 0);
  const m3 = total('con_'), por = (v) => (v > 0 && m3 > 0 ? v / m3 : null);
  const r = { acero: por(total('ace_')), encofrado: por(total('enc_')) };
  return r.acero || r.encofrado ? r : null;
}

/** Las piezas más largas que la varilla quedan fuera del plan: cuántos metros suman y cuáles son. */
export function faltanEn(plan, f, rotulos, max = 6) {
  const filas = [...plan.noCaben].sort((a, b) => b.longitudM * b.cantidad - a.longitudM * a.cantidad);
  return {
    m: f(filas.reduce((s, x) => s + x.cantidad * x.longitudM, 0), 1), v: f(plan.barraM, Number.isInteger(plan.barraM) ? 0 : 2),
    lista: filas.slice(0, max).map((x) => `${f(x.cantidad, 0)} × Ø ${nombreBarra(rotulos, x.diametroMm) || `${f(x.diametroMm, Number.isInteger(x.diametroMm) ? 0 : 1)} mm`} × ${f(x.longitudM, 2)} m`).join('; ') + (filas.length > max ? '…' : ''),
  };
}

/** Los cortes de una varilla: «6 × 1.420» se lee mejor que seis veces lo mismo. */
export function cortesTexto(cortesM, f) {
  const grupos = [];
  for (const c of cortesM) { const g = grupos.at(-1); if (g?.c === c) g.n++; else grupos.push({ c, n: 1 }); }
  return grupos.map(({ c, n }) => `${n > 1 ? `${n} × ` : ''}${f(c, 3)}`).join(' + ');
}

/** El nombre del proyecto al traer un modelo: se renueva si lo puso otro modelo, y se respeta si lo escribió el cliente. */
export const nombreTras = (escrito, delModelo, traido) => (!traido || (escrito.trim() && escrito !== delModelo) ? {} : { nombre: traido, delModelo: traido });

/** Las barras de un IFC como lista para el despiece, en mm. @param planta índice, o '' para todas */
export function listaDeBarras(barras, planta, cabecera) {
  const suma = new Map();
  for (const b of barras) {
    if (planta !== '' && b.planta !== Number(planta)) continue;
    const k = `${comoSeCompra(b.diametroMm)}\t${b.largoMm}`;
    suma.set(k, (suma.get(k) || 0) + b.cantidad);
  }
  const filas = [...suma].sort(([a], [b]) => { const [d, l] = a.split('\t'), [e, m] = b.split('\t'); return diametro(d) - diametro(e) || m - l; });
  return { cantidad: filas.reduce((s, [, n]) => s + n, 0), lista: [cabecera, ...filas.map(([k, n]) => `${k}\t${n}`)].join('\n') };
}
