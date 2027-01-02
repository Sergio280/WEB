// ── _lib/servidor-calculo.js ─────────────────────────────────────────────────
// Peticiones firmadas al servidor privado de cálculo. Las usan calculo.js (lo que
// pide el cliente) y vigilar-calculo.js (la prueba de cada hora).
// ─────────────────────────────────────────────────────────────────────────────
const crypto = require('crypto');

// Por debajo del límite de una función de Netlify (10 s en algunos planes): si lo
// corta Netlify, no da tiempo a devolver el cupo ni a responder con un error claro.
const PLAZO_MS = 8_000;

const ajustes = () => ({
    url:     (process.env.CALCULO_URL || '').replace(/\/+$/, ''),
    secreto: (process.env.CALCULO_SECRETO || '').trim(),
});
const configurado = () => { const { url, secreto } = ajustes(); return !!(url && secreto); };

function firmar(secreto, fecha, ruta, cuerpo) {
    return crypto.createHmac('sha256', secreto).update(`${fecha}\n${ruta}\n`).update(cuerpo).digest('hex');
}

/** @returns {{ r: Response, salida: Object }}. Lanza si no contesta a tiempo o no se entiende. */
async function pedirCalculo(ruta, datos) {
    const { url, secreto } = ajustes();
    const cuerpo = JSON.stringify(datos), fecha = String(Math.floor(Date.now() / 1000));
    const r = await fetch(url + ruta, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bims-Fecha': fecha, 'X-Bims-Firma': firmar(secreto, fecha, ruta, cuerpo) },
        body:    cuerpo,
        signal:  AbortSignal.timeout(PLAZO_MS),
    });
    // Los errores de Google (sin permiso, sin instancias libres) llegan como página, no como
    // JSON: lo que dice qué pasa es el estado.
    const salida = await r.json().catch((e) => { if (r.ok) throw e; return {}; });
    return { r, salida };
}

module.exports = { configurado, firmar, pedirCalculo };
