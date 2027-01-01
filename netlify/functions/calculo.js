// ── calculo.js ───────────────────────────────────────────────────────────────
// Puerta de entrada al servidor privado de cálculo. Los motores de BIMS NO están
// en este repositorio: aquí solo se comprueba quién pide, cuánto ha usado y qué
// parte del resultado le corresponde, y se firma la petición.
//
// Variables en Netlify (sin ellas responde «no disponible»):
//   CALCULO_URL      dirección del servidor, sin barra final
//   CALCULO_SECRETO  el mismo valor que en el servidor (32 caracteres o más)
// ─────────────────────────────────────────────────────────────────────────────
const crypto = require('crypto');
const { db, origenPermitido, responder, leerSesion } = require('./_lib/sesion');
const { leerLicencia } = require('./_lib/licencia');
const { limiteDe, contar, vistaCupo } = require('./_lib/cupo');

// La geometría del concreto pesa; una función de Netlify admite 6 MB, de ida y de vuelta.
const MAX_NETLIFY = 5_800_000;

// gratis: no gasta cupo · soloPago: 403 sin licencia de pago · recortar: lo que se
// quita de la respuesta sin licencia de pago · max: tamaño de la petición · porTrozos:
// admite seguir un cálculo ya contado.
const TIPOS = {
    despiece:             { ruta: '/v1/despiece', recortar },
    presupuesto_catalogo: { ruta: '/v1/presupuesto/catalogo', gratis: true },
    presupuesto:          { ruta: '/v1/presupuesto' },
    presupuesto_excel:    { ruta: '/v1/presupuesto/excel', soloPago: true },
    encofrado:            { ruta: '/v1/encofrado', max: MAX_NETLIFY, porTrozos: true, recortar: (s) => ({ ...s, elementos: null }) },
};
const MAX_CUERPO = 1024 * 1024;
// Por debajo del límite de una función de Netlify (10 s en algunos planes): si lo
// corta Netlify, no da tiempo a devolver el cupo ni a responder con un error claro.
const PLAZO_MS = 8_000;
const PATRONES_MUESTRA = 2;

function firmar(secreto, fecha, ruta, cuerpo) {
    return crypto.createHmac('sha256', secreto).update(`${fecha}\n${ruta}\n`).update(cuerpo).digest('hex');
}

// El recorte se hace AQUÍ: lo que no se envía al navegador no se puede copiar.
function recortar(salida) {
    for (const plan of salida.planes) {
        for (const d of plan.diametros) {
            d.patronesTotal = d.patrones.length;
            d.patrones = d.patrones.slice(0, PATRONES_MUESTRA);
        }
    }
    return salida;
}

exports.firmar = firmar;
exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') return responder(405, { error: 'metodo' });
    if (!origenPermitido(event)) return responder(403, { error: 'origen' });

    const url = (process.env.CALCULO_URL || '').replace(/\/+$/, '');
    const secreto = (process.env.CALCULO_SECRETO || '').trim();
    if (!url || !secreto) return responder(503, { error: 'no_disponible' });
    const largo = (event.body || '').length;
    if (largo > MAX_NETLIFY) return responder(413, { error: 'modelo_grande' });

    try {
        // Antes de leer nada: un cuerpo de 6 MB sin sesión no merece ni abrirse.
        const uid = await leerSesion(event);
        if (!uid) return responder(401, { error: 'sesion' });

        let b;
        try { b = JSON.parse(event.body || '{}') || {}; } catch { return responder(400, { error: 'datos' }); }
        const tipo = Object.hasOwn(TIPOS, b.tipo) ? TIPOS[b.tipo] : null;
        if (!tipo || !b.datos) return responder(400, { error: 'datos' });
        if (largo > (tipo.max || MAX_CUERPO)) return responder(413, { error: 'demasiadas_filas' });
        const { ruta } = tipo;

        const u = (await db.ref(`users_v2/${uid}`).once('value')).val() || {};
        const licencia = leerLicencia(u), completo = licencia.dePago, limite = limiteDe(licencia);
        if (tipo.soloPago && !completo) return responder(403, { error: 'licencia' });
        const uso = tipo.gratis ? null : await contar(uid, limite, b.sigue === true && tipo.porTrozos);
        if (!uso && !tipo.gratis) return responder(429, { error: 'limite_dia', limite });

        const cuerpo = JSON.stringify(b.datos);
        const fecha = String(Math.floor(Date.now() / 1000));
        let r, salida;
        try {
            r = await fetch(url + ruta, {
                method:  'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Bims-Fecha': fecha, 'X-Bims-Firma': firmar(secreto, fecha, ruta, cuerpo),
                },
                body:   cuerpo,
                signal: AbortSignal.timeout(PLAZO_MS),
            });
            salida = await r.json();
        } catch (e) {
            console.error('[calculo] servidor sin respuesta:', e.name);
            r = null;
        }
        if (!r?.ok) {
            await uso?.devolver(); // un fallo no gasta el cupo
            // 422 = dato del cliente, con su código y su fila. El resto es nuestro.
            if (r?.status === 422) return responder(422, { error: salida.error, fila: salida.fila ?? null });
            if (r) console.error('[calculo] el servidor respondió', r.status);
            return responder(502, { error: 'servidor' });
        }
        const respuesta = responder(200, {
            completo, ...(uso && { cupo: vistaCupo(uso.n, limite) }),
            ...(completo || !tipo.recortar ? salida : tipo.recortar(salida)),
        });
        if (Buffer.byteLength(respuesta.body) > MAX_NETLIFY) {   // la web lo parte en dos y repite
            await uso?.devolver();
            return responder(413, { error: 'modelo_grande' });
        }
        return respuesta;
    } catch (e) {
        console.error('[calculo]', e.code || e.message);
        return responder(500, { error: 'interno' });
    }
};
