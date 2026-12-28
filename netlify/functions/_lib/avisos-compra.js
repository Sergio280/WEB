// ── _lib/avisos-compra.js ────────────────────────────────────────────────────
// Correos del PRIMER pago de cada persona, comunes a las dos pasarelas
// (Lemon Squeezy vía provision-license.js y Culqi vía culqi-webhook.js):
//   1) bienvenida al cliente (ver correo-bienvenida.js);
//   2) aviso a soporte@ para que Sergio le escriba ese mismo día y, si es un
//      pago en Perú, emita el comprobante.
//
// Por qué: hasta dic-2026 solo se avisaba de compras corporativas y con la
// condición `!currentExp`, falsa para quien viene de la prueba gratuita (la
// prueba ya tiene fecha). Las dos ventas a desconocidos de oct-nov 2026 no
// generaron ningún aviso, nadie les escribió y ninguna siguió usando BIMS.
//
// Nunca lanza: un correo que falla no debe tumbar la activación de la licencia.
// ─────────────────────────────────────────────────────────────────────────────

const { sendEmail } = require('./mailer');
const { isCorporateDomain } = require('./personal-email-domains');
const { construirCorreoBienvenida } = require('./correo-bienvenida');

const SOPORTE = 'soporte@bimsaddin.com';

// ¿Es el primer pago de esta persona? La prueba gratuita no cuenta como pago.
function esPrimerPago({ isNewUser, currentExp, existingLicType }) {
    return Boolean(isNewUser || !currentExp || existingLicType === 'Trial');
}

// Los datos vienen del payload de la pasarela: se escapan antes de meterlos en HTML.
function escaparHtml(texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// datos: { email, licenseType, plan, gateway, existingLicType, isNewUser, extra }
// `extra` es una línea opcional ya escapada (p. ej. el comprobante pedido en Culqi).
async function enviarAvisosPrimerPago(datos) {
    const { email, licenseType, plan, gateway, existingLicType, isNewUser, extra } = datos;
    if (!email) return;

    // 1) Bienvenida al cliente.
    try {
        const { asunto, html } = construirCorreoBienvenida();
        await sendEmail({ to: email, subject: asunto, html, replyTo: SOPORTE });
    } catch (e) {
        console.warn('[avisos-compra] bienvenida falló:', e.message);
    }

    // 2) Aviso a soporte.
    try {
        const corporativo = isCorporateDomain(email);
        const dominio = email.split('@')[1] || '';
        const origen = existingLicType === 'Trial'
            ? 'prueba gratuita'
            : (isNewUser ? 'compra directa, sin cuenta previa' : escaparHtml(existingLicType || '—'));

        await sendEmail({
            to:      SOPORTE,
            subject: corporativo
                ? `💰🏢 Compra corporativa en BIMS: @${dominio}`
                : `💰 Nueva compra en BIMS: ${email}`,
            html:    `<!DOCTYPE html><html><body style="font-family:Segoe UI,system-ui,sans-serif;color:#1f2937;line-height:1.6;">
<p><strong>${corporativo ? 'Un correo corporativo' : 'Una persona'} acaba de COMPRAR una licencia.</strong></p>
<ul>
  <li>Correo: <strong>${escaparHtml(email)}</strong></li>
  <li>Plan: <strong>${escaparHtml(licenseType)} / ${escaparHtml(plan || '—')}</strong> · ${escaparHtml(gateway || '')}</li>
  <li>Venía de: <strong>${origen}</strong></li>
  ${extra ? `<li>${extra}</li>` : ''}
</ul>
<p>Ya recibió el correo de bienvenida. Escríbele hoy: pregúntale qué quiere resolver con BIMS y ofrécele una llamada corta para dejarlo funcionando en su proyecto.${corporativo ? ' Es también el mejor momento para ofrecer un <strong>plan de equipo</strong>.' : ''}</p>
</body></html>`,
            replyTo: email,
        });
    } catch (e) {
        console.warn('[avisos-compra] aviso a soporte falló:', e.message);
    }
}

// Aviso a soporte cuando un cliente cancela su suscripción.
async function enviarAvisoCancelacion(email) {
    if (!email) return;
    try {
        await sendEmail({
            to:      SOPORTE,
            subject: `⚠️ Canceló su suscripción: ${email}`,
            html:    `<!DOCTYPE html><html><body style="font-family:Segoe UI,system-ui,sans-serif;color:#1f2937;line-height:1.6;">
<p><strong>${escaparHtml(email)}</strong> canceló su suscripción a BIMS. Conserva el acceso hasta el vencimiento ya pagado.</p>
<p>Escríbele para preguntarle qué esperaba y qué no encontró: todavía está a tiempo de quedarse.</p>
</body></html>`,
            replyTo: email,
        });
    } catch (e) {
        console.warn('[avisos-compra] aviso de cancelación falló:', e.message);
    }
}

module.exports = { esPrimerPago, enviarAvisosPrimerPago, enviarAvisoCancelacion, escaparHtml };
