// ── _lib/policy-update-email.js ──────────────────────────────────────────────
// Aviso de ACTUALIZACIÓN DE LA POLÍTICA DE PRIVACIDAD (enero de 2027: asistente
// de IA, medición de anuncios, Clarity y cuenta web). El de agosto de 2026 está en el historial.
//
// Enviarlo solo cuando la política, el cambio de report-activations.js y /cuenta/ ya
// estén publicados: los describe. Reutiliza la
// estética dark de trial-emails.js.
// ─────────────────────────────────────────────────────────────────────────────

const C = {
    bg:        '#060a14',
    card:      '#0e1525',
    cardEdge:  'rgba(255,255,255,.08)',
    head:      '#f2f6fc',
    text:      '#c4cfdf',
    muted:     '#7e8ba3',
    brand:     '#2d7dff',
    brandDk:   '#0f4d9e',
    brandSoft: '#7db3ff',
};

function esc(s) {
    return String(s || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function p(html, extra = '') {
    return `<p style="margin:0 0 15px;color:${C.text};font-size:15px;line-height:1.65;${extra}">${html}</p>`;
}

function h(text) {
    return `<p style="margin:0 0 16px;color:${C.head};font-size:20px;font-weight:700;line-height:1.35;">${text}</p>`;
}

function btn(href, label) {
    return `<a href="${href}" style="display:inline-block;background:linear-gradient(135deg,${C.brand},${C.brandDk});color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 30px;border-radius:11px;box-shadow:0 10px 26px -10px rgba(45,125,255,.6);">${label}</a>`;
}

// Lista de cambios en clave sobria (sin recuadro de alerta: no es una advertencia).
function changeList(items) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;">
<tr><td style="background:rgba(255,255,255,.03);border:1px solid ${C.cardEdge};border-radius:12px;padding:18px 20px;">
${items.map(i => `<p style="margin:0 0 10px;color:${C.text};font-size:14px;line-height:1.62;">
<span style="color:${C.brandSoft};font-weight:700;">·</span> ${i}</p>`).join('')}
</td></tr></table>`;
}

function shell(bodyHtml, footerNote) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${C.card};border:1px solid ${C.cardEdge};border-radius:18px;overflow:hidden;">
<tr><td style="height:3px;line-height:3px;font-size:0;background:linear-gradient(90deg,${C.brand},${C.brandSoft},${C.brandDk});">&nbsp;</td></tr>
<tr><td style="padding:26px 34px 6px;">
<span style="color:#ffffff;font-size:23px;font-weight:800;letter-spacing:.6px;">BIMS</span>
<span style="color:${C.muted};font-size:13px;"> · Add-in para Autodesk Revit</span>
</td></tr>
<tr><td style="padding:20px 34px 30px;">
${bodyHtml}
</td></tr>
<tr><td style="padding:18px 34px;background:rgba(255,255,255,.02);border-top:1px solid ${C.cardEdge};font-size:12px;line-height:1.6;color:${C.muted};">
${footerNote}
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

const ES = (nombre) => ({
    subject: 'Hemos actualizado la Política de Privacidad de BIMS',
    html: shell([
        h('Actualizamos nuestra política de privacidad'),
        p(`Hola${nombre ? ' ' + esc(nombre) : ''},`),
        p('Hemos actualizado la Política de Privacidad de BIMS para explicar el asistente de IA y la nueva cuenta web, y para corregir lo que decíamos sobre la medición de nuestros anuncios y de la web.'),
        p('<strong style="color:#f2f6fc;">Qué cambia</strong>'),
        changeList([
            '<strong style="color:#f2f6fc;">Asistente de IA (opcional).</strong> Si lo usas, lo que escribes y lo que la IA consulta de tu modelo se envía al proveedor que tú elijas, como Anthropic, Google u OpenAI. No pasa por nuestros servidores, y no recibimos tus conversaciones ni tu clave. Con un modelo local, todo se queda en tu equipo.',
            '<strong style="color:#f2f6fc;">Eventos de uso del asistente.</strong> Solo recibimos el nombre del proveedor y de la herramienta de BIMS utilizada, nunca el contenido.',
            '<strong style="color:#f2f6fc;">Mi cuenta (opcional).</strong> En bimsaddin.com puedes ver tu licencia y tus equipos, y calcular despieces, presupuestos y encofrados. Los datos de cada cálculo se envían a nuestro servidor, en Google Cloud, solo para devolverte el resultado: no los guardamos. Si abres un modelo IFC, el archivo no se sube; solo viaja lo que pides calcular, la forma del concreto y de lo que lo toca o la lista de barras, sin nombres.',
            '<strong style="color:#f2f6fc;">Publicidad: corregimos un error.</strong> La política decía que no enviábamos tu correo a Google, pero al activar BIMS le enviábamos un código (hash) de tu correo, nunca el correo en texto legible. Ya no lo hacemos. TikTok recibe ese código cuando alguien se registra en la web, para saber si nuestros anuncios funcionan.',
            '<strong style="color:#f2f6fc;">Microsoft Clarity.</strong> Ahora indicamos que la web usa esta herramienta, que graba la navegación para ayudarnos a corregir fallos.',
            '<strong style="color:#f2f6fc;">Términos y condiciones.</strong> Ahora cubren también las herramientas de tu cuenta web y dicen cómo cambiar de equipo. Están en <a href="https://bimsaddin.com/terminos.html" style="color:#7db3ff;text-decoration:none;">bimsaddin.com/terminos.html</a>.',
        ]),
        p('<strong style="color:#f2f6fc;">Qué NO cambia</strong>'),
        p('El programa de Revit sigue <strong style="color:#f2f6fc;">sin enviarnos tu modelo ni el contenido de tu trabajo</strong>. Si no usas el asistente, no se envía nada a ningún proveedor de IA. Tu licencia sigue igual.'),
        `<div style="margin:24px 0 8px;">${btn('https://bimsaddin.com/privacy-policy.html', 'Leer la política actualizada')}</div>`,
        p(`<a href="https://bimsaddin.com/asistente-ia-revit/" style="color:${C.brandSoft};text-decoration:none;">Conocer el asistente de IA →</a>`, 'font-size:14px;'),
        p('— Sergio, BIMS', 'margin-top:22px;'),
    ].join(''),
    `Recibes este correo porque tienes una cuenta en BIMS. Si tienes cualquier duda sobre estos cambios, responde a este mensaje o escribe a <a href="mailto:soporte@bimsaddin.com" style="color:${C.brandSoft};text-decoration:none;">soporte@bimsaddin.com</a>.`),
});

const EN = (nombre) => ({
    subject: 'We have updated the BIMS Privacy Policy',
    html: shell([
        h('We have updated our privacy policy'),
        p(`Hello${nombre ? ' ' + esc(nombre) : ''},`),
        p('We have updated the BIMS Privacy Policy to explain the AI assistant and the new web account, and to correct what we said about how we measure our ads and website.'),
        p('<strong style="color:#f2f6fc;">What changes</strong>'),
        changeList([
            '<strong style="color:#f2f6fc;">AI assistant (optional).</strong> If you use it, what you type and what the AI reads from your model is sent to the provider you choose, such as Anthropic, Google or OpenAI. It does not go through our servers, and we do not receive your conversations or your key. With a local model, everything stays on your computer.',
            '<strong style="color:#f2f6fc;">Assistant usage events.</strong> We only receive the name of the provider and of the BIMS tool used, never the content.',
            '<strong style="color:#f2f6fc;">My account (optional).</strong> At bimsaddin.com you can see your license and computers, and calculate cutting lists, budgets and formwork. The data for each calculation is sent to our server, on Google Cloud, only to return your result: we do not store it. If you open an IFC model, the file is not uploaded; only what you ask to calculate is sent, the shape of the concrete and of what touches it or the list of bars, without names.',
            '<strong style="color:#f2f6fc;">Advertising: we are correcting an error.</strong> The policy said we did not send your email to Google, but when you activated BIMS we sent Google a code (hash) of your email, never the email as readable text. We no longer do this. TikTok receives that code when someone signs up on the website, so we can tell whether our ads work.',
            '<strong style="color:#f2f6fc;">Microsoft Clarity.</strong> We now state that the website uses this tool, which records browsing to help us fix problems.',
            '<strong style="color:#f2f6fc;">Terms and conditions.</strong> They now also cover the tools in your web account and explain how to change computers. Read them at <a href="https://bimsaddin.com/terminos-en.html" style="color:#7db3ff;text-decoration:none;">bimsaddin.com/terminos-en.html</a>.',
        ]),
        p('<strong style="color:#f2f6fc;">What does NOT change</strong>'),
        p('The Revit add-in still <strong style="color:#f2f6fc;">does not send us your model or the content of your work</strong>. If you do not use the assistant, nothing is sent to any AI provider. Your license is unaffected.'),
        `<div style="margin:24px 0 8px;">${btn('https://bimsaddin.com/privacy-policy-en.html', 'Read the updated policy')}</div>`,
        p(`<a href="https://bimsaddin.com/en/revit-ai-assistant/" style="color:${C.brandSoft};text-decoration:none;">Learn about the AI assistant →</a>`, 'font-size:14px;'),
        p('— Sergio, BIMS', 'margin-top:22px;'),
    ].join(''),
    `You are receiving this email because you have a BIMS account. If you have any questions about these changes, reply to this message or write to <a href="mailto:soporte@bimsaddin.com" style="color:${C.brandSoft};text-decoration:none;">soporte@bimsaddin.com</a>.`),
});

function getPolicyUpdateEmail(lang, nombre) {
    return (String(lang || 'es').toLowerCase().startsWith('en') ? EN : ES)(nombre);
}

module.exports = { getPolicyUpdateEmail };
