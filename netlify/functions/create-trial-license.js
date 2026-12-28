// ── create-trial-license.js ──────────────────────────────────────────────────
// Endpoint público que crea una licencia TRIAL de 14 días en Firebase.
// POST /api/trial
// Body: { email, name?, company?, password, honeypot?, turnstileToken? }
//
// Reutiliza el mismo schema users_v2/{uid} que admin-create-license.js,
// con licenseType: "Trial" y expirationDate: now + 14 días.
// El validador del plugin (LicensedCommand) lo trata exactamente igual que
// una licencia pagada, solo que vence en 14 días.
//
// CAPAS DE SEGURIDAD (en orden de evaluación):
//   0. Origin/Referer allowlist (bloquea curl/script externo)
//   1. Honeypot: campo oculto que solo bots llenan → falla silenciosamente
//   2. Validación de formato de email
//   3. Blocklist de dominios desechables (yopmail, tempmail, etc.)
//   4. Validación de contraseña (min 8 chars, max 128)
//   5. Cloudflare Turnstile (si TURNSTILE_SECRET está configurado)
//   6. Rate limit por hash de IP (atómico via transaction, IP NO spoofable
//      tomada de x-nf-client-connection-ip)
//   7. Unicidad de email exacta + normalizada (bloquea Gmail "+", puntos, etc.)
//   8. maxActivations=1 (hardware único — manejado por el plugin)
//
// PII en logs: emails se enmascaran (ju***n@gmail.com). IPs solo se hashean.
// ─────────────────────────────────────────────────────────────────────────────

const crypto = require('crypto');
const admin  = require('firebase-admin');
const { isDisposable } = require('./_lib/disposable-emails');
const { sendEmail }     = require('./_lib/mailer');
const { getTrialEmail } = require('./_lib/trial-emails');
const { isCorporateDomain } = require('./_lib/personal-email-domains');
const { resolveLang }   = require('./_lib/spanish-countries');

// ── Inicialización Firebase Admin (singleton) ────────────────────────────────
if (!admin.apps.length) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId,
            clientEmail: `firebase-adminsdk-fbsvc@${projectId}.iam.gserviceaccount.com`,
            privateKey:  (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
        }),
        databaseURL: `https://${projectId}-default-rtdb.firebaseio.com`,
    });
}

const db   = admin.database();
const auth = admin.auth();

// ── Constantes de configuración ──────────────────────────────────────────────
const TRIAL_DAYS         = 14;
const MAX_TRIALS_PER_IP  = 2;
const IP_WINDOW_DAYS     = 30;
const MAX_NAME_LENGTH    = 80;
const MAX_COMPANY_LENGTH = 120;
const MIN_PASSWORD_LEN   = 8;
const MAX_PASSWORD_LEN   = 128;

// ── Allowlist de orígenes ────────────────────────────────────────────────────
// Producción + cualquier Deploy Preview del mismo proyecto Netlify. NO usar '*':
// si alguien borra SITE_URL por accidente, no queremos quedar abiertos al mundo.
// Se permiten AMBOS dominios de producción de forma EXPLÍCITA: los plugins ya
// distribuidos mandan Origin: https://bimsapp.netlify.app compilado en la DLL,
// y la web nueva vive en https://bimsaddin.com. Eliminar el subdominio netlify
// rompería el trial/licencia de los usuarios ya instalados, por eso se conserva
// para siempre además de SITE_URL.
const SITE_URL = process.env.SITE_URL || 'https://bimsaddin.com';
const ALLOWED_ORIGIN_PATTERNS = [
    SITE_URL,
    'https://bimsaddin.com',
    'https://www.bimsaddin.com',
    'https://bimsapp.netlify.app',                     // plugins ya instalados; NO eliminar
    /^https:\/\/deploy-preview-\d+--bimsapp\.netlify\.app$/,
    /^https:\/\/[a-z0-9-]+--bimsapp\.netlify\.app$/,   // branch deploys
];

function isOriginAllowed(origin) {
    if (!origin) return false;
    for (const p of ALLOWED_ORIGIN_PATTERNS) {
        if (typeof p === 'string' && p === origin) return true;
        if (p instanceof RegExp && p.test(origin)) return true;
    }
    return false;
}

function corsHeadersFor(origin) {
    // Reflejar el Origin solo si pasa la allowlist. Si no, no incluir el header
    // (el browser bloqueará la respuesta — opción más segura que '*' o SITE_URL fija).
    const headers = {
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Vary': 'Origin',
    };
    if (isOriginAllowed(origin)) headers['Access-Control-Allow-Origin'] = origin;
    return headers;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function resp(statusCode, body, origin) {
    return {
        statusCode,
        headers: { ...corsHeadersFor(origin), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    };
}

function sanitize(str, maxLen) {
    if (!str || typeof str !== 'string') return '';
    return str.trim().slice(0, maxLen).replace(/[\x00-\x1f\x7f]/g, '');
}

// Sanitiza el gclid (Google Click ID) que captura la landing al venir del
// anuncio. Solo permitimos caracteres URL-safe propios del id (alfanuméricos,
// '-', '_', '.'); cualquier otra cosa la descartamos para no almacenar basura.
// Vacío si no aplica (tráfico orgánico/directo). Sirve también para gbraid/wbraid.
function sanitizeGclid(str) {
    if (!str || typeof str !== 'string') return '';
    const clean = str.trim().slice(0, 200);
    return /^[A-Za-z0-9._-]+$/.test(clean) ? clean : '';
}

// Canal de llegada (app-v2/src/lib/origen.js): utm, dominio de procedencia y
// página de entrada. Lo manda el navegador: solo sirve para estadística.
function sanitizeOrigen(o) {
    if (!o || typeof o !== 'object') return null;
    const campo = (v) => sanitize(v, 80).replace(/[^\w./:+-]/g, '');
    const r = { source: campo(o.s), medium: campo(o.m), campaign: campo(o.c), referrer: campo(o.r), landing: campo(o.p) };
    return Object.values(r).some(Boolean) ? r : null;
}

function hashIp(ip) {
    const salt = process.env.IP_SALT || 'bims-trial-default-salt';
    return crypto.createHash('sha256').update(ip + salt).digest('hex').slice(0, 24);
}

// ── Obtención SEGURA de IP del cliente ───────────────────────────────────────
// Netlify provee 'x-nf-client-connection-ip' que SIEMPRE es la IP real del
// cliente y NO es modificable por el cliente (la setea el edge de Netlify
// después de procesar el request, sobrescribiendo cualquier header del cliente).
// 'x-forwarded-for' es spoofable porque el cliente puede agregar elementos antes
// del IP real cuando Netlify hace prepend. Lo usamos solo como fallback.
function getClientIp(headers) {
    const nfIp = headers['x-nf-client-connection-ip'];
    if (nfIp && typeof nfIp === 'string') return nfIp.trim();
    const xff = headers['x-forwarded-for'];
    if (xff && typeof xff === 'string') {
        // Netlify prepend la IP real al inicio, pero si el header falta o cambia
        // el comportamiento, esto es spoofable. Por eso es solo fallback.
        return xff.split(',')[0].trim();
    }
    return 'unknown';
}

// ── País del visitante (para reconciliar conversión por país en analítica) ───
// Fuente autoritativa: header 'x-nf-geo' que Netlify inyecta en el edge (JSON
// en base64, NO falsificable por el cliente). Respaldo: el país que el frontend
// ya resolvió vía /api/geo y envía en el body. Devuelve ISO-3166 alpha-2 en
// mayúsculas o '' si no se puede determinar. Solo se usa para métricas (no para
// seguridad), así que el respaldo del cliente es aceptable.
function sanitizeCountry(str) {
    if (!str || typeof str !== 'string') return '';
    const cc = str.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(cc) ? cc : '';
}

function getClientCountry(headers, clientCountry) {
    const geoHeader = headers['x-nf-geo'];
    if (geoHeader && typeof geoHeader === 'string') {
        try {
            const geo = JSON.parse(Buffer.from(geoHeader, 'base64').toString('utf8'));
            const cc = sanitizeCountry(geo && geo.country && geo.country.code);
            if (cc) return cc;
        } catch { /* header ausente o no parseable → usar respaldo del cliente */ }
    }
    return sanitizeCountry(clientCountry);
}

// ── Normalización de email contra Gmail/Outlook "+" y "." tricks ─────────────
// Gmail, Outlook y otros tratan "user+anything@gmail.com" como "user@gmail.com".
// Gmail también ignora puntos en el local-part. Para impedir múltiples trials
// con el mismo email real, comparamos contra una versión normalizada.
const ALIAS_PROVIDERS = new Set([
    'gmail.com', 'googlemail.com',
    'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
    'yahoo.com', 'yahoo.es', 'yahoo.com.ar', 'yahoo.com.mx',
    'icloud.com', 'me.com', 'mac.com',
    'proton.me', 'protonmail.com',
]);

function normalizeEmailForUniqueness(email) {
    const at = email.lastIndexOf('@');
    if (at < 0) return email;
    let local  = email.slice(0, at).toLowerCase();
    const dom  = email.slice(at + 1).toLowerCase();
    if (ALIAS_PROVIDERS.has(dom)) {
        local = local.split('+')[0];           // ignorar alias "user+foo"
        if (dom === 'gmail.com' || dom === 'googlemail.com') {
            local = local.replace(/\./g, '');  // gmail ignora puntos
        }
    }
    return local + '@' + dom;
}

// ── Sanitización de PII para logs ────────────────────────────────────────────
// Mantiene un mínimo de info para debugging sin exponer el email completo.
function logSafeEmail(email) {
    const at = email.indexOf('@');
    if (at < 2) return '***@***';
    const local = email.slice(0, at);
    const dom   = email.slice(at + 1);
    const masked = local.length <= 3
        ? local[0] + '**'
        : local.slice(0, 2) + '***' + local.slice(-1);
    return masked + '@' + dom;
}

// ⚠️ TURNSTILE_SECRET NO SE PUEDE ACTIVAR SOLO.
// Va en pareja con VITE_TURNSTILE_SITE_KEY (la clave pública, que lee el widget
// en app-v2/src/components/ui/Turnstile.jsx al compilar). Si se pone el secreto
// aquí y la web se despliega SIN la clave pública, el formulario no manda token
// y esta función rechaza el 100 % de los registros — con un error genérico, sin
// más síntoma. Durante un tiempo el widget no existía en ninguna de las dos
// webs, así que esa era la única consecuencia posible de activar el secreto.
// Al añadir o rotar una, revisar la otra.
async function verifyTurnstile(token, ip) {
    if (!process.env.TURNSTILE_SECRET) return true;  // no configurado → skip
    if (!token) {
        // Se registra aparte de «token inválido» porque el motivo es otro y la
        // solución también: casi siempre es la clave pública sin desplegar, no
        // un bot. Si esto aparece para todo el mundo, falta VITE_TURNSTILE_SITE_KEY.
        console.warn('[trial] Turnstile activo pero la petición no trae token — ¿falta VITE_TURNSTILE_SITE_KEY en el build de la web?');
        return false;
    }
    try {
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: token, remoteip: ip || '' }),
        });
        const data = await r.json();
        return data.success === true;
    } catch (e) {
        console.warn('[trial] Turnstile verify failed:', e.message);
        return false;
    }
}

// ── Handler principal ────────────────────────────────────────────────────────
exports.handler = async function (event) {
    const origin = event.headers.origin || event.headers.Origin || '';

    // Preflight
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers: corsHeadersFor(origin), body: '' };
    }
    if (event.httpMethod !== 'POST') return resp(405, { error: 'Método no permitido' }, origin);

    // ── CAPA 0: Validación de Origin/Referer ─────────────────────────────────
    // Bloquea requests que no vienen del propio sitio. No es protección CSRF
    // estricta (no usamos cookies/sesión) pero filtra abuso vía curl/script
    // externo que no setea Origin. Bots avanzados pueden fakear Origin pero
    // sube la barrera y nos da otra señal para logging.
    const referer = event.headers.referer || event.headers.Referer || '';
    const refOk   = referer && ALLOWED_ORIGIN_PATTERNS.some(p =>
        typeof p === 'string' ? referer.startsWith(p)
                              : p.test(referer.replace(/^(https:\/\/[^\/]+).*$/, '$1'))
    );
    if (!isOriginAllowed(origin) && !refOk) {
        console.warn('[trial] Origin/Referer no permitido. Origin:', origin, 'Referer:', referer);
        return resp(403, { error: 'Origen no autorizado' }, origin);
    }

    let body;
    try { body = JSON.parse(event.body || '{}'); }
    catch { return resp(400, { error: 'Body inválido' }, origin); }

    const { email: rawEmail, name: rawName, company: rawCompany, password: rawPassword, honeypot, turnstileToken, gclid: rawGclid, origen: rawOrigen, lang: rawLang, country: rawCountry } = body;

    // País del visitante (ISO alpha-2) para medir conversión por país (plan LatAm)
    // y para deducir el idioma cuando el cliente no lo envía. Autoritativo desde el
    // header de Netlify; respaldo el que envía el frontend. Se calcula ANTES que
    // `lang` porque `resolveLang` depende de él.
    const country = getClientCountry(event.headers, rawCountry);

    // Idioma de los correos del trial. La web envía `lang`; el PLUGIN de Revit no
    // (su payload es solo {email, password, name} y la DLL ya está distribuida),
    // así que ahí se deduce del país real. Sin esto, todo registro desde el plugin
    // caía en español — y con BIMS publicándose en el Autodesk App Store el
    // tráfico es global y mayormente anglófono.
    const lang = resolveLang(rawLang, country);

    // Origen del registro. La landing manda `lang` (y `country`) en el body; el
    // plugin de Revit no manda ninguno de los dos. Distinguirlos importa porque
    // el embudo es distinto: en la web el usuario se registra ANTES de instalar
    // (así que "registrado sin activar" mide la fuga de SmartScreen), mientras que
    // desde el plugin ya instaló antes de registrarse. Sin esta marca no se puede
    // medir el impacto del Autodesk App Store.
    const source = (rawLang || rawCountry) ? 'web-form' : 'plugin';

    // IP segura desde el inicio (la usamos en muchos lugares)
    const ip  = getClientIp(event.headers);
    const ipH = hashIp(ip);

    // ── CAPA 1: Honeypot ─────────────────────────────────────────────────────
    if (honeypot && honeypot.length > 0) {
        console.log('[trial] Honeypot triggered. IP hash:', ipH);
        return resp(200, { success: true }, origin);
    }

    // ── CAPA 2: Validación de email ──────────────────────────────────────────
    if (!rawEmail || typeof rawEmail !== 'string')
        return resp(400, { error: 'Email requerido' }, origin);

    const email = rawEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
        return resp(400, { error: 'Formato de email inválido' }, origin);

    const domain = email.split('@')[1];

    // ── CAPA 3: Blocklist de dominios desechables ────────────────────────────
    if (isDisposable(domain))
        return resp(400, { error: 'Por favor usa tu correo profesional o personal real (no temporal). Si tienes dudas, escríbenos a soporte@bimsaddin.com' }, origin);

    // ── Validación de contraseña (server-side) ───────────────────────────────
    if (!rawPassword || typeof rawPassword !== 'string')
        return resp(400, { error: 'Contraseña requerida' }, origin);
    if (rawPassword.length < MIN_PASSWORD_LEN)
        return resp(400, { error: `La contraseña debe tener al menos ${MIN_PASSWORD_LEN} caracteres` }, origin);
    if (rawPassword.length > MAX_PASSWORD_LEN)
        return resp(400, { error: 'Contraseña demasiado larga' }, origin);

    // ── CAPA 4: Turnstile (opcional) ─────────────────────────────────────────
    const turnstileOk = await verifyTurnstile(turnstileToken, ip);
    if (!turnstileOk)
        return resp(403, { error: 'Verificación de seguridad falló. Recarga la página e intenta de nuevo.' }, origin);

    // ── CAPA 5: Rate limit por hash de IP (con transaction atómico) ──────────
    const ipRef    = db.ref(`trials_by_ip_hash/${ipH}`);
    const windowMs = IP_WINDOW_DAYS * 86400 * 1000;
    const nowMs    = Date.now();

    let rateLimitHit = false;
    try {
        const txResult = await ipRef.transaction(current => {
            const existing = current || { count: 0, firstAt: nowMs };
            const windowExpired = nowMs - existing.firstAt > windowMs;

            if (!windowExpired && existing.count >= MAX_TRIALS_PER_IP) {
                rateLimitHit = true;
                return current;   // no modificar
            }
            return {
                count:   windowExpired ? 1 : (existing.count + 1),
                firstAt: windowExpired ? nowMs : existing.firstAt,
                lastAt:  nowMs,
            };
        });
        if (!txResult.committed || rateLimitHit) {
            console.log('[trial] Rate limit hit · ipHash:', ipH);
            return resp(429, { error: 'Se alcanzó el máximo de trials desde esta red. Si necesitas más licencias, escríbenos a soporte@bimsaddin.com' }, origin);
        }
    } catch (e) {
        console.warn('[trial] Rate limit transaction failed (no bloqueante):', e.message);
        // En caso de fallo de RTDB, no bloqueamos al usuario legítimo. Trade-off
        // consciente: priorizar disponibilidad sobre rate limit perfecto. Las
        // otras capas (unicidad email, disposable, honeypot) siguen activas.
    }

    // ── CAPA 6: Unicidad por email (normalizado contra "+" y "." tricks) ─────
    // Verificamos tanto el email tal cual como su forma normalizada para impedir
    // que la misma persona se registre múltiples veces con alias de Gmail.
    const emailNorm = normalizeEmailForUniqueness(email);
    const emailNormHash = crypto.createHash('sha256').update(emailNorm).digest('hex').slice(0, 24);
    const normIdxRef = db.ref(`trial_email_normalized_index/${emailNormHash}`);

    try {
        // Check 1: email tal cual ya tiene cuenta
        await auth.getUserByEmail(email);
        // Si llegamos aquí, existe — rechazar
        await rollbackRateLimit(ipRef, ipH);
        return resp(409, { error: 'Ya existe una cuenta con este email. Si nunca usaste BIMS o necesitas extender tu trial, escríbenos a soporte@bimsaddin.com' }, origin);
    } catch (e) {
        if (e.code !== 'auth/user-not-found') {
            console.error('[trial] Firebase auth lookup error:', e.message);
            await rollbackRateLimit(ipRef, ipH);
            return resp(500, { error: 'Error consultando usuarios. Intenta de nuevo.' }, origin);
        }
        // OK, no existe → seguir
    }

    // Check 2: alguna variante del email normalizado ya existe
    try {
        const normSnap = await normIdxRef.once('value');
        if (normSnap.exists()) {
            await rollbackRateLimit(ipRef, ipH);
            return resp(409, { error: 'Ya existe una cuenta para este email (o una variante con + o puntos). Escríbenos a soporte@bimsaddin.com si necesitas ayuda.' }, origin);
        }
    } catch (e) {
        console.warn('[trial] Normalized index check failed (no bloqueante):', e.message);
    }

    // ── Crear usuario + licencia Trial ───────────────────────────────────────
    const name    = sanitize(rawName, MAX_NAME_LENGTH);
    const company = sanitize(rawCompany, MAX_COMPANY_LENGTH);
    const gclid   = sanitizeGclid(rawGclid);
    const origen  = sanitizeOrigen(rawOrigen);

    let uid;
    try {
        const newUser = await auth.createUser({
            email,
            password:      rawPassword,
            emailVerified: false,
            displayName:   name || email.split('@')[0],
        });
        uid = newUser.uid;
    } catch (e) {
        console.error('[trial] createUser failed:', e.code || 'unknown', '·', logSafeEmail(email));
        await rollbackRateLimit(ipRef, ipH);
        if (e.code === 'auth/email-already-exists')
            return resp(409, { error: 'Ya existe una cuenta con este email.' }, origin);
        if (e.code === 'auth/weak-password')
            return resp(400, { error: 'Contraseña demasiado débil. Usa al menos 8 caracteres con letras y números.' }, origin);
        if (e.code === 'auth/invalid-email')
            return resp(400, { error: 'Formato de email inválido' }, origin);
        return resp(500, { error: 'No se pudo crear el usuario. Intenta de nuevo.' }, origin);
    }

    // Aviso a soporte de un registro con dominio de empresa. El objetivo es que
    // el correo baste para decidir si contactar sin abrir el panel: quién es, de
    // dónde, y por qué canal entró (el alta desde el plugin implica que ya
    // descargó e instaló, que es una señal mucho más fuerte que la web).
    async function avisarLeadCorporativo({ email, name, company, country, source }) {
        const dom = email.split('@')[1];
        const fila = (k, v) => v
            ? `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;">${k}</td><td style="padding:4px 0;color:#111827;"><strong>${v}</strong></td></tr>`
            : '';
        await sendEmail({
            to:      'soporte@bimsaddin.com',
            replyTo: email,
            subject: `🏢 Lead corporativo: @${dom}`,
            html: `<!DOCTYPE html><html><body style="font-family:Segoe UI,system-ui,sans-serif;color:#1f2937;line-height:1.6;">
<p><strong>Nueva prueba desde un dominio de empresa.</strong></p>
<table style="border-collapse:collapse;font-size:14px;margin:14px 0;">
${fila('Correo', email)}
${fila('Nombre', name)}
${fila('Dominio', '@' + dom)}
${fila('Empresa (declarada)', company)}
${fila('País', country)}
${fila('Origen', source === 'plugin' ? 'plugin — ya descargó e instaló' : source)}
${fila('Prueba vence', new Date(Date.now() + TRIAL_DAYS * 86400 * 1000).toISOString().slice(0, 10))}
</table>
<p>Puedes responder a este correo para escribirle directamente.</p>
<p style="color:#6b7280;font-size:13px;">Antes de darlo por lead: comprueba que el dominio
corresponde a una empresa real. La clasificación es automática por dominio y no verifica
quién hay detrás.</p>
</body></html>`,
        });
    }

    const now       = new Date();
    const expiresAt = new Date(now.getTime() + TRIAL_DAYS * 86400 * 1000);

    const licenseRecord = {
        userId:         uid,
        email,
        isActive:       true,
        licenseType:    'Trial',
        expirationDate: expiresAt.toISOString(),
        maxDevices:     1,
        maxActivations: 1,
        createdAt:      now.toISOString(),
        updatedAt:      now.toISOString(),
        validationCount: 0,
        trialMeta: {
            name, company,
            lang,          // idioma para la secuencia de correos del trial (ES/EN)
            ipHash:        ipH,
            emailNormHash, // permite admin queries sin exponer el email
            source,        // 'web-form' | 'plugin' — embudos distintos, ver arriba
            createdAt:     now.toISOString(),
            // País del visitante (ISO alpha-2) para segmentar conversión por país
            // en la analítica del plan LatAm. Solo se guarda si se pudo determinar.
            ...(country ? { country } : {}),
            // Marca de qué correos de la secuencia ya se enviaron (idempotencia
            // del cron trial-nurture). El welcome se marca aquí abajo tras enviarlo.
            nurture:       {},
            // gclid del anuncio (si vino de Google Ads). Lo usa report-activations
            // para atribuir la ACTIVACIÓN real como conversión offline. Solo se
            // guarda si existe, para no ensuciar el registro del tráfico orgánico.
            ...(gclid ? { gclid } : {}),
            ...(origen ? { origen } : {}),
        },
    };

    try {
        await db.ref(`users_v2/${uid}`).set(licenseRecord);
    } catch (e) {
        console.error('[trial] db write failed, rolling back:', e.message);
        // Rollback completo
        try { await auth.deleteUser(uid); } catch {}
        await rollbackRateLimit(ipRef, ipH);
        return resp(500, { error: 'No se pudo crear la licencia trial. Intenta de nuevo.' }, origin);
    }

    // Index del email normalizado para futuras verificaciones de unicidad
    try {
        await normIdxRef.set({ uid, createdAt: now.toISOString() });
    } catch (e) {
        console.warn('[trial] No se pudo escribir el indice normalizado (no critico):', e.message);
    }

    console.log(`[trial] OK · ${logSafeEmail(email)} · uid=${uid} · vence=${expiresAt.toISOString().slice(0,10)}`);

    // ── Canal de empresa: marcar corporativo + avisar a soporte ───────────────
    // Esta rama existía SOLO en verify-otp (camino passwordless). Como el OTP aún
    // no ha llegado a los clientes, todos los leads corporativos reales entraban
    // por aquí SIN dejar aviso: el caso de TMS (fabricante de encofrados, 24-ago)
    // pasó en silencio y se detectó a mano. No bloqueante: si algo falla, el trial
    // ya está creado y el usuario no se ve afectado.
    if (isCorporateDomain(email)) {
        try {
            // Solo accountType: `company` NO se toca porque en este camino lo
            // escribe el propio usuario en el formulario y su valor es mejor que
            // el dominio (en verify-otp no hay formulario, por eso allí sí se usa).
            await db.ref(`users_v2/${uid}`).update({ accountType: 'corporate' });
        } catch (e) {
            console.warn('[trial] no se pudo marcar corporativo (no crítico):', e.message);
        }
        try {
            await avisarLeadCorporativo({ email, name, company, country, source });
        } catch (e) {
            console.warn('[trial] aviso de lead corporativo falló (no crítico):', e.message);
        }
    }

    // ── Correo de bienvenida + ayuda SmartScreen (día 0) ─────────────────────
    // NO bloqueante: el trial ya está creado; si el email falla no revertimos
    // nada (el usuario igual puede descargar). Es el correo de mayor impacto:
    // guía a instalar pese al aviso de Windows, el motivo #1 de abandono.
    try {
        const mail = getTrialEmail('welcome', lang, { name });
        if (mail) {
            const sent = await sendEmail({ to: email, subject: mail.subject, html: mail.html, replyTo: 'soporte@bimsaddin.com' });
            if (sent && sent.ok) {
                // Marca el welcome como enviado para que el cron no lo repita.
                await db.ref(`users_v2/${uid}/trialMeta/nurture/welcome`).set(now.toISOString()).catch(() => {});
            }
        }
    } catch (e) {
        console.warn('[trial] Envío de correo de bienvenida falló (no bloqueante):', e.message);
    }

    return resp(200, {
        success:   true,
        expiresAt: expiresAt.toISOString(),
        message:   'Tu trial de 14 días está listo. Descarga BIMS e inicia sesión con tu email y contraseña.',
    }, origin);
};

// ── Rollback del rate limit cuando fallamos después de incrementarlo ─────────
async function rollbackRateLimit(ipRef, ipH) {
    try {
        await ipRef.transaction(current => {
            if (!current || current.count <= 0) return current;
            return { ...current, count: current.count - 1 };
        });
    } catch (e) {
        console.warn('[trial] Rollback de rate limit fallo (no critico):', e.message);
    }
}
