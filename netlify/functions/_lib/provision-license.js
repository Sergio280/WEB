// ── _lib/provision-license.js ─────────────────────────────────────────────────
// Provisión/renovación de licencias en Firebase, AGNÓSTICA de pasarela.
// La usa lemonsqueezy-webhook.js (y en el futuro podría migrarse culqi-webhook a
// ella). Replica la lógica probada de culqi-webhook `activateLicense`:
//   - busca/crea el usuario en Firebase Auth
//   - deduplica webhooks reintentados (por externalId o subscriptionId)
//   - calcula el vencimiento SIN acumular días de Trial gratuito
//   - escribe la licencia + registro de pago/suscripción
//   - envía email de activación (password reset) a usuarios nuevos / primer pago
//
// NO se modifica culqi-webhook.js para no arriesgar los pagos en vivo; esta es
// una implementación paralela y limpia para la nueva pasarela internacional.
// ─────────────────────────────────────────────────────────────────────────────

const crypto = require('crypto');
const admin  = require('firebase-admin');

// Suma de meses que no desborda al mes siguiente cuando el día no existe en el
// destino (31 de enero + 1 mes → 28 de febrero, no 3 de marzo).
const { sumarMeses } = require('./fechas');
const { isCorporateDomain } = require('./personal-email-domains');
const { sendEmail } = require('./mailer');

// ── Firebase Admin (singleton, idéntico al resto de functions) ───────────────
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

const PLAN_MAX_DEVICES = { individual: 1, profesional: 3 };

const DIA_MS = 86400 * 1000;

// ¿Llegó este evento DESPUÉS de otro más nuevo? LS reintenta webhooks con el
// contenido original, así que un «active» viejo puede entrar tras un «past_due».
function esEventoViejo(sub, eventAt) {
    return !!(eventAt && sub?.lastEventAt && Date.parse(eventAt) < Date.parse(sub.lastEventAt));
}

// ¿La fecha de la licencia la puso esta suscripción? Si no coincide, la cambió
// un admin u otra pasarela, y no nos toca recortarla ni alargarla. Los registros
// anteriores a `licenseUntil` guardaban la misma fecha en `nextBilling`.
function fechaPuestaPorSuscripcion(lic) {
    const puesta = lic.subscription?.licenseUntil || lic.subscription?.nextBilling;
    return !!(puesta && lic.expirationDate && Date.parse(puesta) === Date.parse(lic.expirationDate));
}

// Licencia del correo, solo si su suscripción vigente es de Lemon Squeezy y (si
// se indica) es esa misma. Así una suscripción antigua no toca la nueva.
async function leerLicenciaLs(email, subscriptionId) {
    if (!email) return null;
    let uid;
    try {
        uid = (await auth.getUserByEmail(email)).uid;
    } catch (err) {
        if (err?.code !== 'auth/user-not-found') throw err; // fallo temporal → 500 → LS reintenta
        console.warn(`[provision] sin cuenta para ${email}`);
        return null;
    }
    const ref = db.ref(`users_v2/${uid}`);
    const lic = (await ref.once('value')).val();
    const sub = lic?.subscription;
    if (sub?.gateway !== 'lemonsqueezy') return null;
    if (subscriptionId && String(sub.subscriptionId) !== String(subscriptionId)) {
        console.log(`[provision] sub ${subscriptionId} no es la vigente de ${email} — ignorado`);
        return null;
    }
    return { ref, lic, sub };
}

// ── Provisiona / extiende una licencia ────────────────────────────────────────
// email: correo del comprador (viene del payload de la pasarela).
// info: {
//   gateway:        'lemonsqueezy' | 'culqi' | ...   (para el registro)
//   licenseType:    'Monthly' | 'Annual'
//   plan:           'individual' | 'profesional'
//   maxDevices:     number
//   paymentType:    'subscription' | 'onetime'
//   externalId:     id único de pago/orden/invoice (dedup)  [opcional]
//   subscriptionId: id de la suscripción (nodo subscription) [opcional]
//   expiresAt:      ISO exacto del vencimiento (ej. renews_at de LS) [opcional]
//   months:         nº de meses a sumar si NO se pasa expiresAt   [opcional]
//   eventAt:        ISO `updated_at` del evento, para descartar atrasados [opcional]
//   amount, currency
// }
async function provisionLicense(email, info) {
    if (!email) { console.warn('[provision] sin email — abortado'); return; }

    const maxDevices = info.maxDevices || PLAN_MAX_DEVICES[info.plan] || 1;

    // 1) Buscar o crear el usuario de Firebase Auth
    let uid, isNewUser = false;
    try {
        uid = (await auth.getUserByEmail(email)).uid;
    } catch (e) {
        const newUser = await auth.createUser({
            email,
            password:      crypto.randomBytes(14).toString('base64url'),
            emailVerified: false,
            displayName:   email.split('@')[0],
        });
        uid = newUser.uid;
        isNewUser = true;
        console.log(`[provision] usuario creado: ${email} | uid=${uid}`);
    }
    if (!uid) { console.error(`[provision] uid vacío para ${email}`); return; }

    const now = new Date();

    // 2) Deduplicación de webhooks reintentados
    if (info.externalId) {
        const dup = await db.ref(`users_v2/${uid}/payments/${info.externalId}`).once('value');
        if (dup.val()) {
            console.log(`[provision] pago ${info.externalId} ya procesado — ignorado (dup)`);
            return;
        }
    }
    if (info.subscriptionId && !info.externalId) {
        const subSnap = await db.ref(`users_v2/${uid}/subscription`).once('value');
        const subData = subSnap.val();
        if (subData?.subscriptionId === String(info.subscriptionId)) {
            // LS fecha con precisión de segundos: ante un empate manda el fallo.
            const empateConFallo = subData.status === 'past_due' && !!info.eventAt
                && Date.parse(info.eventAt) === Date.parse(subData.lastEventAt);
            if (esEventoViejo(subData, info.eventAt) || empateConFallo) {
                console.log(`[provision] sub ${info.subscriptionId}: evento atrasado — ignorado`);
                return;
            }
            const mismoPeriodo = !!info.expiresAt
                && Date.parse(subData.nextBilling) === Date.parse(info.expiresAt);
            // Reembolsar no cancela la suscripción en LS: sigue «active» y sus
            // avisos devolverían la licencia. Solo un período nuevo la reactiva.
            if (subData.status === 'refunded' && mismoPeriodo) {
                console.log(`[provision] sub ${info.subscriptionId}: período reembolsado — ignorado`);
                return;
            }
            // Dedup por tiempo, solo si no cambia nada: un cobro recuperado
            // minutos después de fallar SÍ tiene que procesarse.
            const diffMs = now - new Date(subData.lastWebhookAt || 0);
            if (subData.status === 'active' && (mismoPeriodo || !info.expiresAt) && diffMs < 5 * 60 * 1000) {
                console.log(`[provision] sub ${info.subscriptionId} procesada hace ${Math.round(diffMs/1000)}s — ignorado (dup)`);
                return;
            }
        }
    }

    // 3) Calcular el vencimiento
    //    - Preferimos expiresAt explícito (ej. LS renews_at: fecha exacta del
    //      próximo cobro → alinea la licencia con la facturación real).
    //    - Si no, sumamos meses a la base, SIN acumular el Trial gratuito
    //      (un Trial no extiende; una licencia paga vigente sí).
    //
    // La licencia previa se lee SIEMPRE, tanto si hace falta para calcular la
    // fecha como si no: el paso 6 la necesita para saber si este es el primer
    // pago de esta persona y decidir si le manda el correo de activación.
    const [expSnap, licTypeSnap] = await Promise.all([
        db.ref(`users_v2/${uid}/expirationDate`).once('value'),
        db.ref(`users_v2/${uid}/licenseType`).once('value'),
    ]);
    const currentExp = expSnap.val();
    const existingLicType = licTypeSnap.val();

    let newExpDate;
    if (info.expiresAt && !isNaN(Date.parse(info.expiresAt))) {
        newExpDate = new Date(info.expiresAt).toISOString();
    } else {
        let baseDate = new Date();
        if (currentExp && existingLicType !== 'Trial') {
            const existing = new Date(currentExp);
            if (existing > now) baseDate = existing;
        }
        // Recorta el día al final del mes en vez de desbordarlo: 31 de enero
        // + 1 mes es 28 de febrero, no 3 de marzo. Ver _lib/fechas.js.
        newExpDate = sumarMeses(baseDate, info.months || 1).toISOString();
    }

    // 4) Escribir licencia
    const updates = {
        userId:         uid,
        email,
        isActive:       true,
        licenseType:    info.licenseType,
        expirationDate: newExpDate,
        maxDevices,
        maxActivations: maxDevices,
        updatedAt:      now.toISOString(),
        ...(isNewUser && { createdAt: now.toISOString(), validationCount: 0, activations: {} }),
        // Canal de empresa: si el correo es de un dominio corporativo, marcarlo
        // para el seguimiento comercial (planes por asientos). No afecta la licencia.
        ...(isCorporateDomain(email) && { accountType: 'corporate', company: email.split('@')[1] }),
    };
    await db.ref(`users_v2/${uid}`).update(updates);

    // 5) Registro de pago / suscripción
    if (info.externalId) {
        await db.ref(`users_v2/${uid}/payments/${info.externalId}`).set({
            gateway: info.gateway || 'lemonsqueezy',
            plan:    info.plan,
            amount:  info.amount || 0,
            currency: info.currency || 'USD',
            date:    now.toISOString(),
            type:    info.paymentType || 'subscription',
        });
    }
    if (info.subscriptionId) {
        await db.ref(`users_v2/${uid}/subscription`).set({
            gateway:        info.gateway || 'lemonsqueezy',
            subscriptionId: String(info.subscriptionId),
            plan:           info.plan,
            status:         'active',
            lastRenewal:    now.toISOString(),
            lastWebhookAt:  now.toISOString(),
            nextBilling:    newExpDate,
            licenseUntil:   newExpDate, // fecha que ESTA suscripción puso en la licencia
            lastEventAt:    info.eventAt || null,
        });
    }

    // 6) Email de activación al usuario nuevo O en su primer pago
    //
    // Antes bastaba con `isNewUser`, y eso dejaba fuera un caso real: la cuenta
    // de un comprador puede existir ya con una CONTRASEÑA ALEATORIA que él
    // nunca vio — la crea este mismo archivo (y culqi-webhook) con
    // crypto.randomBytes cuando llega un pago de alguien sin cuenta. Si aquel
    // correo de activación se perdió y ahora compra por la vía internacional,
    // no recibía nada: licencia activa y sin poder entrar a su cuenta.
    //
    // Mismo criterio que culqi-webhook. Mandar un correo de más aquí es barato;
    // no mandarlo deja a un cliente que ya pagó sin forma de entrar.
    if (isNewUser || !currentExp) await sendActivationEmail(email);

    // 7) Canal de empresa: avisar a soporte cuando COMPRA alguien de un dominio
    // corporativo (lead de mayor valor que un trial: ya pagó → oportunidad de
    // vender asientos para el resto del equipo). Solo en el primer pago.
    if (isCorporateDomain(email) && (isNewUser || !currentExp)) {
        await sendEmail({
            to:      'soporte@bimsaddin.com',
            subject: `💰🏢 Compra corporativa en BIMS: @${email.split('@')[1]}`,
            html:    `<!DOCTYPE html><html><body style="font-family:Segoe UI,system-ui,sans-serif;color:#1f2937;line-height:1.6;">
<p><strong>Un correo corporativo acaba de COMPRAR una licencia.</strong></p>
<ul>
  <li>Correo: <strong>${email}</strong></li>
  <li>Dominio: <strong>@${email.split('@')[1]}</strong></li>
  <li>Plan: <strong>${info.licenseType} / ${info.plan || '—'}</strong> · ${info.gateway || ''}</li>
</ul>
<p>Es el mejor momento para ofrecer un <strong>plan de equipo</strong> (más asientos para su oficina).</p>
</body></html>`,
            replyTo: email,
        }).catch(e => console.warn('[provision] aviso compra corporativa falló:', e.message));
    }

    console.log(`✅ [provision] licencia ${info.gateway}: ${email} | ${info.licenseType} | vence ${newExpDate}`);
}

// ── Renovación fallida (past_due) ─────────────────────────────────────────────
// Sin pago no hay acceso: la licencia termina donde acabó el período pagado, sin
// margen. LS adelanta `renews_at` aunque el cobro falle, así que esa fecha NO
// prueba un pago; si ya se había escrito, se recorta a este momento.
// LS sigue reintentando el cobro unas dos semanas. Si uno entra, la suscripción
// vuelve a «active» y provisionLicense reactiva la licencia sola.
async function markPastDue(email, { subscriptionId, eventAt } = {}) {
    const r = await leerLicenciaLs(email, subscriptionId);
    if (!r || esEventoViejo(r.sub, eventAt)) return;
    if (r.sub.status === 'refunded') return;

    const ahora = new Date().toISOString();
    const cambios = {
        'subscription/status':       'past_due',
        'subscription/pastDueSince': r.sub.pastDueSince || ahora,
        'subscription/lastEventAt':  eventAt || r.sub.lastEventAt || null,
        updatedAt:                   ahora,
    };
    if (fechaPuestaPorSuscripcion(r.lic) && Date.parse(r.lic.expirationDate) > Date.now()) {
        cambios.expirationDate = ahora;
        cambios['subscription/licenseUntil'] = ahora;
    }
    await r.ref.update(cambios);
    console.warn(`[provision] renovación fallida: ${email} | sin acceso hasta que se cobre`);
}

// ── Cambio de estado sin pago: canceled | paused | unpaid | expired ───────────
// canceled/paused: conserva el acceso ya pagado, sin extenderlo.
// unpaid/expired:  ya no habrá cobro; la licencia no puede pasar del fin de la
//                  suscripción.
async function closeSubscription(email, { subscriptionId, status, endsAt, eventAt } = {}) {
    const r = await leerLicenciaLs(email, subscriptionId);
    if (!r || esEventoViejo(r.sub, eventAt)) return;

    const cambios = {
        'subscription/status':      status,
        'subscription/lastEventAt': eventAt || r.sub.lastEventAt || null,
        updatedAt:                  new Date().toISOString(),
    };
    if (['unpaid', 'expired'].includes(status) && fechaPuestaPorSuscripcion(r.lic)) {
        const tope = Date.parse(endsAt || '') || Date.now();
        if (Date.parse(r.lic.expirationDate) > tope) {
            const iso = new Date(tope).toISOString();
            cambios.expirationDate = iso;
            cambios['subscription/licenseUntil'] = iso;
        }
    }
    await r.ref.update(cambios);
    console.log(`[provision] suscripción ${status}: ${email}`);
}

// ── Reembolso total ───────────────────────────────────────────────────────────
// Retira la licencia si lo devuelto es el cobro del período vigente. Devolver un
// mes antiguo no debe quitar el mes actual, que sí está pagado.
async function revokeRefunded(email, { subscriptionId, paidAt } = {}) {
    const r = await leerLicenciaLs(email, subscriptionId);
    if (!r || r.sub.status === 'refunded') return;

    const meses  = r.lic.licenseType === 'Annual' ? 12 : 1;
    const inicio = sumarMeses(new Date(r.sub.nextBilling), -meses).getTime();
    // 3 días de holgura: sumar meses recorta el día a fin de mes (31 → 28).
    if (!paidAt || !(Date.parse(paidAt) >= inicio - 3 * DIA_MS)) {
        console.warn(`[provision] reembolso de otro período: ${email} — licencia sin cambios`);
        return;
    }
    const ahora = new Date().toISOString();
    const cambios = { 'subscription/status': 'refunded', 'subscription/refundedAt': ahora, updatedAt: ahora };
    if (fechaPuestaPorSuscripcion(r.lic)) {
        if (Date.parse(r.lic.expirationDate) > Date.now()) {
            cambios.expirationDate = ahora;
            cambios['subscription/licenseUntil'] = ahora;
        }
    } else {
        console.warn(`[provision] reembolso de ${email}: fecha puesta a mano, revisar en el panel`);
    }
    await r.ref.update(cambios);
    console.log(`[provision] reembolso aplicado: ${email}`);
}

// ── Email de activación (password reset vía Identity Toolkit) ─────────────────
async function sendActivationEmail(email) {
    const apiKey = process.env.FIREBASE_API_KEY;
    if (!apiKey) { console.warn('[provision] FIREBASE_API_KEY no configurada — email no enviado'); return; }
    try {
        const res = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`,
            {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
            }
        );
        if (res.ok) console.log(`[provision] email de activación enviado: ${email}`);
        else console.warn(`[provision] email Firebase HTTP ${res.status}`);
    } catch (err) {
        console.warn('[provision] sendActivationEmail:', err?.message);
    }
}

module.exports = { provisionLicense, markPastDue, closeSubscription, revokeRefunded };
