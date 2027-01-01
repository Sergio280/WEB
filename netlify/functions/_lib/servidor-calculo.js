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

/** @returns {{ r: Response, salida: Object }}. Lanza si el servidor no contesta a tiempo. */
async function pedirCalculo(ruta, datos) {
    const { url, secreto } = ajustes();
    const cuerpo = JSON.stringify(datos), fecha = String(Math.floor(Date.now() / 1000));
    const r = await fetch(url + ruta, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bims-Fecha': fecha, 'X-Bims-Firma': firmar(secreto, fecha, ruta, cuerpo) },
        body:    cuerpo,
        signal:  AbortSignal.timeout(PLAZO_MS),
    });
    return { r, salida: await r.json() };
}

module.exports = { configurado, firmar, pedirCalculo };
