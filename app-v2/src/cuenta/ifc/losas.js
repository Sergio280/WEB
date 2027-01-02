// Losas que no son una placa maciza sobre tablero.
// Aligeradas: el modelo suele dibujarlas macizas, y entonces el concreto cuenta también el sitio de los ladrillos;
// si dibuja las nervaduras, se miden los costados de las viguetas, que van contra el ladrillo. Se avisa de lo uno y lo otro.
import { solido } from './solido.js';

const ES_ALIGERADA = /aligerad|nerv(?:ad|urad)|(?:en)?casetonad|reticular|\bribbed\b|waffle|joist slab|hollow.?block|rippendecke/i;
// El aligerado más común en Perú: ladrillo de 30 cm, viguetas de 10 cm y 5 cm de losa encima.
const LADRILLO = 0.3, VIGUETA = 0.1, ENCIMA = 0.05;
const ESPESORES = [0.15, 0.35];   // m: fuera de ahí no es ese aligerado

/**
 * @param losas las que se miden como losas
 * @returns {{ macizas: number, nervadas: number, volumen: number, real: number }} cuántas hay de cada clase, los m³ de las macizas y
 *          los que tendrían con ladrillo (0 si alguna no es de ese espesor)
 */
export function aligeradas(losas) {
  const r = { macizas: 0, nervadas: 0, volumen: 0, real: 0 };
  let conocido = true;
  for (const e of losas) {
    if (!ES_ALIGERADA.test(e.nombre)) continue;
    const { maciza, ...x } = solido(e), concreto = 1 - (e.ajeno || 0), volumen = x.volumen * concreto, h = x.espesor * concreto;
    if (!(volumen > 0)) continue;
    if (!maciza) { r.nervadas++; continue; }
    r.macizas++; r.volumen += volumen;
    r.real += volumen * (ENCIMA + (h - ENCIMA) * VIGUETA / (LADRILLO + VIGUETA)) / h;
    conocido &&= /aligerad/i.test(e.nombre) && h > ESPESORES[0] - 0.005 && h < ESPESORES[1] + 0.005;
  }
  return conocido ? r : { ...r, real: 0 };
}

/**
 * Losas vaciadas sobre lámina de acero: la lámina hace de molde y el fondo no lleva tablero.
 * @param salida lo que devuelve medirModelo(). Sin las medidas de cada elemento, el fondo se estima con su superficie.
 */
export function sobreLamina({ medidos, elementos }) {
  const suyas = medidos.map((e, i) => [e, i]).filter(([e]) => e.lamina && e.categoria === 'losas');
  return { cuantas: suyas.length, fondoM2: suyas.reduce((s, [e, i]) => s + (elementos ? elementos[i].fondosM2 : solido(e).arriba), 0) };
}
