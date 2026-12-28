// ── _lib/correo-bienvenida.js ────────────────────────────────────────────────
// Correo de bienvenida al cliente en su PRIMER pago (no en las renovaciones).
//
// Por qué existe: hasta dic-2026 el cliente que pagaba solo recibía el recibo
// de la pasarela. Las dos primeras ventas a desconocidos se fueron sin que nadie
// les escribiera; una de ellas, con una versión vieja del plugin que nunca se
// actualizó. Este correo cubre lo mínimo para que el primer día salga bien:
// instalar la versión actual, saber qué hace cada módulo y tener a quién
// escribir. Va en texto sencillo, con firma personal y respuesta a soporte@.
//
// Español primero y, debajo, la misma información en inglés: las compras
// internacionales (Lemon Squeezy) vienen de India, Europa y LatAm.
// ─────────────────────────────────────────────────────────────────────────────

const URL_DESCARGA = 'https://bimsaddin.com/#descargar';

function construirCorreoBienvenida() {
    const asunto = 'Bienvenido a BIMS: 3 pasos para tu primer día / Welcome to BIMS';

    const html = `<!DOCTYPE html><html><body style="font-family:Segoe UI,system-ui,sans-serif;color:#1f2937;line-height:1.6;max-width:620px;">
<p>Hola,</p>
<p>Gracias por confiar en BIMS. Soy Sergio, quien lo desarrolla. Te dejo lo necesario para que hoy mismo te dé resultados:</p>
<ol>
  <li><strong>Instala la última versión</strong> desde <a href="${URL_DESCARGA}">${URL_DESCARGA}</a>, aunque ya tengas BIMS instalado: las versiones anteriores a la 1.3 no se actualizan solas. Cierra Revit antes de instalar.</li>
  <li><strong>Pruébalo en tu proyecto real.</strong> Con la licencia ya no hay tope de elementos. En <em>Encofrado automático</em> y <em>Tarrajeo desde Habitación</em> BIMS te avisa si la vista oculta lo que creó y te abre una vista 3D de control.</li>
  <li><strong>En Acero:</strong> <em>Acero Automático</em> propone la cuantía mínima de la norma para que la revises; no es un diseño por cargas. Para modelar <em>tu</em> diseño usa <em>Acero Columnas</em> o <em>Acero Vigas</em> e indica los diámetros y el número de barras: BIMS pone el detallado (confinamiento, ganchos, traslapes y anclajes).</li>
</ol>
<p>Si algo falla o no hace lo que esperabas, <strong>responde a este correo</strong> con una captura: lo leo yo y te contesto. Si prefieres, agendamos una videollamada de 15 minutos y lo dejamos funcionando en tu modelo.</p>
<p>Sergio Alejos<br>BIMS · bimsaddin.com</p>
<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
<p>Hi,</p>
<p>Thank you for choosing BIMS. I am Sergio, the developer. Three things to get results on day one:</p>
<ol>
  <li><strong>Install the latest version</strong> from <a href="${URL_DESCARGA}">${URL_DESCARGA}</a>, even if BIMS is already installed: versions older than 1.3 do not update themselves. Close Revit before installing.</li>
  <li><strong>Try it on your real project.</strong> With a licence there is no element limit. In <em>Automatic formwork</em> and <em>Plaster from Room</em>, BIMS tells you if the view hides what it created and opens a 3D check view.</li>
  <li><strong>Rebar:</strong> <em>Automatic Rebar</em> proposes the code minimum ratio for you to review; it is not a load-based design. To model <em>your</em> design use <em>Column Rebar</em> or <em>Beam Rebar</em> and enter the bar diameters and counts: BIMS adds the detailing (confinement, hooks, laps and anchorage).</li>
</ol>
<p>If anything fails or does not do what you expected, <strong>just reply to this email</strong> with a screenshot: I read every message myself. We can also book a 15-minute video call to get it working on your model.</p>
<p>Sergio Alejos<br>BIMS · bimsaddin.com</p>
</body></html>`;

    return { asunto, html };
}

module.exports = { construirCorreoBienvenida, URL_DESCARGA };
