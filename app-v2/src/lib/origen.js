// Primer origen de la visita (utm, dominio de procedencia y página de entrada).
// Se guarda en el navegador y viaja con el formulario de prueba, para saber qué
// canal trae clientes. scripts/paginas.mjs hace lo mismo en las páginas por
// tarea. Mandan los datos de la PRIMERA visita, durante 90 días.
const KEY = 'bims_origen';
const TTL_MS = 90 * 24 * 60 * 60 * 1000;

function leer() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    return o && Date.now() - o.at < TTL_MS ? o : null;
  } catch {
    return null;
  }
}

export function captureOrigen() {
  try {
    if (leer()) return;
    const q = new URLSearchParams(window.location.search);
    let r = '';
    try { r = new URL(document.referrer).hostname; } catch { /* visita directa */ }
    if (r === window.location.hostname) r = '';
    localStorage.setItem(KEY, JSON.stringify({
      s: q.get('utm_source') || '',
      m: q.get('utm_medium') || '',
      c: q.get('utm_campaign') || '',
      r,
      p: window.location.pathname,
      at: Date.now(),
    }));
  } catch {
    /* modo privado: sin origen, pero la web funciona igual */
  }
}

export function getOrigen() {
  const o = leer();
  return o ? { s: o.s, m: o.m, c: o.c, r: o.r, p: o.p } : null;
}
