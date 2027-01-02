// Losas aligeradas. El modelo suele dibujarlas macizas, y entonces el concreto cuenta también el sitio de los ladrillos;
// si dibuja las nervaduras, se miden los costados de las viguetas, que van contra el ladrillo. Se avisa de lo uno y lo otro.

const ES_ALIGERADA = /aligerad|nerv(?:ad|urad)|(?:en)?casetonad|reticular|\bribbed\b|waffle|joist slab|hollow.?block|rippendecke/i;
// El aligerado más común en Perú: ladrillo de 30 cm, viguetas de 10 cm y 5 cm de losa encima.
const LADRILLO = 0.3, VIGUETA = 0.1, ENCIMA = 0.05;
const ESPESORES = [0.15, 0.35];   // m: fuera de ahí no es ese aligerado

/** Volumen, espesor y si está maciza: lo que ocupa frente a lo que ocuparía una placa lisa de su espesor, aunque esté inclinada. */
export function macizo(e) {
  let volumen = 0;
  const n = [0, 0, 0], de = (c, i) => [0, 1, 2].map((k) => c.v[3 * c.t[i] + k] - e.cuerpos[0].v[k]);
  for (const c of e.cuerpos) {
    for (let i = 0; i < c.t.length; i += 3) {
      const a = de(c, i), b = de(c, i + 1), d = de(c, i + 2), u = b.map((x, k) => x - a[k]), w = d.map((x, k) => x - a[k]);
      const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      volumen += (a[0] * x[0] + a[1] * x[1] + a[2] * x[2]) / 6;
      if (x[2] > 0) for (const k of [0, 1, 2]) n[k] += x[k] / 2;   // las caras que miran arriba
    }
  }
  const area = Math.hypot(...n);
  let min = Infinity, max = -Infinity;
  for (const { v } of e.cuerpos) for (let i = 0; i < v.length; i += 3) { const h = (v[i] * n[0] + v[i + 1] * n[1] + v[i + 2] * n[2]) / area; min = Math.min(min, h); max = Math.max(max, h); }
  const espesor = max - min;
  return { volumen: Math.abs(volumen), espesor, maciza: Math.abs(volumen) > 0.85 * area * espesor };
}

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
    const { volumen, espesor: h, maciza } = macizo(e);
    if (!(volumen > 0)) continue;
    if (!maciza) { r.nervadas++; continue; }
    r.macizas++; r.volumen += volumen;
    r.real += volumen * (ENCIMA + (h - ENCIMA) * VIGUETA / (LADRILLO + VIGUETA)) / h;
    conocido &&= /aligerad/i.test(e.nombre) && h > ESPESORES[0] - 0.005 && h < ESPESORES[1] + 0.005;
  }
  return conocido ? r : { ...r, real: 0 };
}
