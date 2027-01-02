// ── vigilar-calculo.js ───────────────────────────────────────────────────────
// Cada hora pide al servidor de cálculo un despiece de resultado conocido. Avisa a
// soporte cuando deja de responder bien y cuando vuelve, no en cada intento.
//
// Por qué existe: un fallo ahí solo lo ve el cliente. Con Culqi pasó lo mismo y los
// pagos estuvieron diez semanas rotos sin que nadie lo supiera.
// ─────────────────────────────────────────────────────────────────────────────
const { db } = require('./_lib/sesion');
const { configurado, pedirCalculo } = require('./_lib/servidor-calculo');
const { sendEmail } = require('./_lib/mailer');

// 4 piezas de 3 m salen de una varilla de 12 m.
const PRUEBA = { piezas: [{ marca: '', diametroMm: 12.7, longitudM: 3, cantidad: 4 }], barrasM: [12], retazoUtilM: 1, catalogo: 'peru' };
const ENTRE_INTENTOS_MS = 5_000;   // dos intentos de 8 s y la espera caben en los 30 s de una función programada

/** '' si todo va bien; si no, qué pasa. */
async function probar() {
    try {
        const { r, salida } = await pedirCalculo('/v1/despiece', PRUEBA);
        if (r.status === 401) return 'Rechaza la firma: CALCULO_SECRETO de Netlify no es el mismo que el del servidor.';
        if (r.status === 403) return 'Google no deja entrar desde fuera (error 403): vuelve a publicarlo con <code>desplegar.ps1</code>.';
        if (r.status === 404) return 'En esa dirección no hay ningún servidor (error 404): revisa CALCULO_URL en Netlify.';
        if (!r.ok) return `Responde con un error ${r.status}.`;
        return salida.planes?.[0]?.barras === 1 ? '' : 'Responde, pero el cálculo de prueba sale mal.';
    } catch (e) {
        return e.name === 'TimeoutError' ? 'No contesta a tiempo.' : 'No se puede conectar con él o su respuesta no se entiende.';
    }
}

const correo = (asunto, parrafos) => sendEmail({
    to: 'soporte@bimsaddin.com', subject: asunto,
    html: `<!DOCTYPE html><html><body style="font-family:Segoe UI,system-ui,sans-serif;color:#1f2937;line-height:1.6;">${parrafos.map((p) => `<p>${p}</p>`).join('')}</body></html>`,
});

exports.handler = async () => {
    if (!configurado()) return { statusCode: 200, body: 'sin configurar' };
    let motivo = await probar();
    if (motivo) { await new Promise((si) => setTimeout(si, ENTRE_INTENTOS_MS)); motivo = await probar(); }

    // Junto a los cálculos de cada cuenta: así lo cubre la misma regla de Firebase.
    const ref = db.ref('calculo_uso/_servidor'), caida = (await ref.once('value')).val();
    if (motivo && !caida) {
        const { ok } = await correo('BIMS: el servidor de cálculo no funciona', [
            `Los clientes no pueden calcular despieces, encofrados ni presupuestos en la web. <strong>${motivo}</strong>`,
            'Mira en Google Cloud que el proyecto tenga la facturación activa y el servicio <code>bims-calculo</code> en marcha. Para volver a publicarlo: <code>servidor\\desplegar.ps1</code>.',
            'Te avisaremos cuando vuelva.',
        ]);
        if (ok) await ref.set({ desde: new Date().toISOString(), motivo });   // si el correo falla, se repite en una hora
    } else if (!motivo && caida) {
        const { ok } = await correo('BIMS: el servidor de cálculo ya funciona', [`Falló desde ${caida.desde}. Motivo: ${caida.motivo}`]);
        if (ok) await ref.remove();
    }
    if (motivo) console.error('[vigilar-calculo]', motivo);
    return { statusCode: 200, body: motivo || 'ok' };
};
