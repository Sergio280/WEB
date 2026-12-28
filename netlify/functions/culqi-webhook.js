// ── culqi-webhook.js ──────────────────────────────────────────────────────────
// Recibe los avisos de Culqi y activa/renueva licencias en Firebase.
//
// REGLA DE ORO: Culqi no firma los avisos, así que el cuerpo NO es de fiar. Solo
// se usan sus identificadores; correo, plan, meses e importe se leen de la API de
// Culqi (ver _lib/culqi-api.js). Antes se comprobaba que el cargo existiera pero
// se creía el resto del aviso: con un cargo propio de un mes se podía pedir una
// licencia de años para cualquier correo.
//
// SIN COBRO NO HAY LICENCIA: cada mes de suscripción exige un cargo aprobado, y
// cada cargo cuenta UNA sola vez. El registro está en culqi_cargos/{cargo}, fuera
// de la cuenta: si dependiera de ella, bastaría cambiar el correo o borrar la
// cuenta para volver a usar un cargo ya contado.
//
// Eventos a marcar en CulqiPanel → Eventos → Webhooks:
//   charge.creation.succeeded, charge.capture.succeeded,
//   subscription.creation.succeeded, subscription.charge.succeeded,
//   subscription.charge.failed, subscription.cancel.succeeded,
//   refund.creation.succeeded, refund.update.succeeded
// ─────────────────────────────────────────────────────────────────────────────

const crypto = require('crypto');
const admin  = require('firebase-admin');

// Precios, meses y equipos de cada plan, y desglose de IGV: fuente única.
const { desglosarIgv, itemCobrable, PLAN_MAX_DEVICES } = require('./_lib/pricing');

// Suma de meses que no desborda al mes siguiente cuando el día no existe en el
// destino (31 de enero + 1 mes → 28 de febrero, no 3 de marzo).
const { sumarMeses } = require('./_lib/fechas');

const culqi = require('./_lib/culqi-api');

// Bienvenida al cliente y aviso a soporte, comunes con Lemon Squeezy.
const { esPrimerPago, enviarAvisosPrimerPago, enviarAvisoCancelacion, escaparHtml } = require('./_lib/avisos-compra');

// ── Firebase Admin (singleton) ────────────────────────────────────────────────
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

const DIA_MS = 86400 * 1000;

// Un cargo más antiguo que esto no activa nada: ya se consumió.
const ANTIGUEDAD_MAX_MS = 40 * DIA_MS;
function esCargoAntiguo(cargo) {
    const fecha = culqi.aMilisegundos(cargo.creation_date);
    return !!fecha && Date.now() - fecha > ANTIGUEDAD_MAX_MS;
}

// Un cargo reservado y sin terminar pasado este tiempo se puede retomar (la
// función se cortó a medias). La licencia y el pago se escriben juntos, así que
// retomarlo nunca lo cuenta dos veces.
const RESERVA_MS = 2 * 60 * 1000;

const OK = { statusCode: 200, body: '' };

// ── Handler principal ─────────────────────────────────────────────────────────
exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') return OK;

    let body;
    try { body = JSON.parse(event.body || '{}'); } catch { return OK; }

    const tipo = String(body?.type || '');
    const ids  = culqi.idsDelAviso(body);
    console.log(`[culqi-webhook] Evento: "${tipo}" | ${JSON.stringify(ids)}`);

    if (!process.env.CULQI_SECRET_KEY) {
        console.error('[culqi-webhook] CULQI_SECRET_KEY no configurado — no se puede comprobar el aviso');
        return { statusCode: 500, body: '' };
    }

    try {
        if (ids.devoluciones.length)       for (const id of ids.devoluciones) await procesarDevolucion(id);
        else if (ids.suscripciones.length) await procesarSuscripcion(ids.suscripciones[0], ids.cargos, tipo, body);
        else if (ids.cargos.length)        await procesarCargo(ids.cargos[0]);
        else console.warn(`[culqi-webhook] Aviso sin identificadores: type="${tipo}"`);
    } catch (err) {
        // 500 y no 200: el pago puede ser real y no ha quedado registrado.
        // Repetir el aviso es inofensivo, cada cargo cuenta una sola vez.
        console.error('[culqi-webhook] Error procesando el aviso:', err?.message || err);
        return { statusCode: 500, body: '' };
    }
    return OK;
};

function leerComprobante(meta) {
    // Un JSON corrupto NO impide activar: el cobro ya ocurrió y el comprobante
    // se completa después a mano.
    if (!meta?.comprobante) return null;
    try { return JSON.parse(meta.comprobante); }
    catch (e) { console.warn('[culqi-webhook] comprobante ilegible en metadata:', e?.message || e); return null; }
}

// Desglose base/IGV: se prefiere el congelado el día del cobro; si falta, se
// recalcula desde el total, que YA incluye IGV.
function leerDesglose(meta, centimos) {
    const respaldo = desglosarIgv((centimos || 0) / 100);
    return {
        baseImponible: meta?.baseImponible != null ? Number(meta.baseImponible) : respaldo.base,
        igv:           meta?.igv           != null ? Number(meta.igv)           : respaldo.igv,
    };
}

// ── Cobro único ───────────────────────────────────────────────────────────────
async function procesarCargo(chargeId) {
    const cargo = await culqi.obtenerCargo(chargeId);
    if (!cargo) { console.warn(`[culqi-webhook] ${chargeId} no existe en Culqi — descartado`); return; }
    if (!culqi.cargoPagado(cargo)) {
        console.warn(`[culqi-webhook] ${chargeId} sin cobrar o devuelto (${cargo.outcome?.type}) — descartado`);
        return;
    }

    if (esCargoAntiguo(cargo)) { console.warn(`[culqi-webhook] ${chargeId} demasiado antiguo — descartado`); return; }

    // La metadata la escribió culqi-charge.js con la llave secreta. Meses y
    // equipos salen de la tabla de precios, no de lo que diga la metadata.
    const meta  = cargo.metadata || {};
    const item  = itemCobrable(meta.plan, meta.duration);
    const email = meta.email || cargo.email;
    if (!item || !email) {
        // Renovación de suscripción (la cubre su propio evento) o un cobro hecho
        // fuera de la web, por ejemplo un CulqiLink: ese se activa a mano.
        console.error(`[culqi-webhook] ${chargeId} pagado pero sin plan de la web — no se activa licencia`);
        return;
    }

    await activateLicense(email, {
        licenseType: item.months >= 12 ? 'Annual' : 'Monthly',
        months:      item.months,
        maxDevices:  item.maxDevices,
        chargeId,
        plan:        meta.plan,
        duration:    meta.duration,
        amount:      cargo.amount,
        currency:    cargo.currency_code || 'PEN',
        ...leerDesglose(meta, cargo.amount),
        comprobante: leerComprobante(meta),
        paymentType: 'onetime',
    });
}

// ── Suscripción: alta, renovación, cobro fallido y cancelación ────────────────
function planDeSuscripcion(sub) {
    const id = sub.plan?.plan_id || sub.plan?.id || sub.plan_id;
    if (id && id === process.env.CULQI_PLAN_PROFESIONAL) return 'profesional';
    if (id && id === process.env.CULQI_PLAN_INDIVIDUAL)  return 'individual';
    return PLAN_MAX_DEVICES[sub.metadata?.plan] ? sub.metadata.plan : 'individual';
}

async function procesarSuscripcion(subId, cargosDelAviso, tipo, body) {
    const sub = await culqi.obtenerSuscripcion(subId);
    if (!sub) {
        // Culqi puede dejar de devolver una suscripción cancelada. El correo del
        // aviso solo sirve para poner la etiqueta, y si el id coincide.
        if (tipo === 'subscription.cancel.succeeded') {
            let d = body.data;
            if (typeof d === 'string') { try { d = JSON.parse(d); } catch { d = null; } }
            await marcarSuscripcion(d?.metadata?.email || d?.customer?.email || d?.email, subId, 'canceled');
        } else console.warn(`[culqi-webhook] ${subId} no existe en Culqi — descartado`);
        return;
    }

    const meta  = sub.metadata || {};
    const email = meta.email || sub.customer?.email;
    if (!email) { console.error(`[culqi-webhook] ${subId} sin correo — no se puede activar`); return; }

    const plan    = planDeSuscripcion(sub);
    const propios = culqi.cargosDeSuscripcion(sub);
    let activados = 0;

    for (const chargeId of new Set([...propios, ...cargosDelAviso])) {
        const cargo = await culqi.obtenerCargo(chargeId);
        if (!cargo || !culqi.cargoPagado(cargo)) continue;
        if (cargo.metadata?.duration) continue; // pago único: va por su evento
        if (esCargoAntiguo(cargo)) continue;
        // Un cargo que solo aparece en el aviso tiene que cuadrar con la suscripción.
        if (!propios.includes(chargeId)) {
            const mismoCorreo = String(cargo.email || '').toLowerCase() === String(sub.customer?.email || email).toLowerCase();
            if (!mismoCorreo || Number(cargo.amount) !== Number(sub.plan?.amount)) {
                console.warn(`[culqi-webhook] ${chargeId} no corresponde a ${subId} — ignorado`);
                continue;
            }
        }
        const nuevo = await activateLicense(email, {
            licenseType:    'Monthly',
            months:         1,
            maxDevices:     PLAN_MAX_DEVICES[plan] || 1,
            chargeId,
            subscriptionId: subId,
            plan,
            amount:         cargo.amount,
            currency:       cargo.currency_code || 'PEN',
            ...leerDesglose(meta, cargo.amount),
            comprobante:    leerComprobante(meta),
            paymentType:    'subscription',
        });
        if (nuevo) activados++;
    }

    if (culqi.SUB_CANCELADA.includes(sub.status))    await marcarSuscripcion(email, subId, 'canceled');
    else if (culqi.SUB_VENCIDA.includes(sub.status)) await marcarSuscripcion(email, subId, 'expired');
    else if (!activados && tipo === 'subscription.charge.failed') await marcarSuscripcion(email, subId, 'past_due');
    else if (!activados) console.log(`[culqi-webhook] ${subId}: ningún cobro nuevo, licencia sin cambios`);
}

// Solo cambia la etiqueta. El acceso termina en el vencimiento ya pagado, como
// prometen los términos («permanecerá activa hasta el final del período pagado»).
async function marcarSuscripcion(email, subId, status) {
    const uid = await buscarUid(email);
    if (!uid) return;
    const ref = db.ref(`users_v2/${uid}/subscription`);
    const guardada = (await ref.once('value')).val();
    if (guardada?.subscriptionId !== subId || guardada.status === status) return;
    await ref.update({ status });
    console.log(`[culqi-webhook] Suscripción ${status}: ${email}`);
    if (status === 'canceled') await enviarAvisoCancelacion(email);
}

// ── Devolución total ──────────────────────────────────────────────────────────
async function procesarDevolucion(refundId) {
    const devolucion = await culqi.obtenerDevolucion(refundId);
    const chargeId   = devolucion?.charge_id;
    const cargo      = chargeId && await culqi.obtenerCargo(chargeId);
    if (!cargo) { console.warn(`[culqi-webhook] ${refundId} no existe en Culqi — descartado`); return; }
    if (!culqi.devueltoPorCompleto(cargo)) { console.log(`[culqi-webhook] ${refundId}: devolución parcial — sin cambios`); return; }

    // La cuenta se toma del registro del cargo: el correo pudo cambiar después.
    const registroRef = db.ref(`culqi_cargos/${chargeId}`);
    const registro    = (await registroRef.once('value')).val();
    if (registro?.estado !== 'aplicado') return;

    const ahora = new Date().toISOString();
    const marca = await db.ref(`culqi_cargos/${chargeId}/refundedAt`).transaction((v) => (v ? undefined : ahora));
    if (!marca.committed) return; // ya aplicada

    try {
        const ref  = db.ref(`users_v2/${registro.uid}`);
        const lic  = (await ref.once('value')).val();
        const pago = lic?.payments?.[chargeId];
        if (!pago) { console.error(`[culqi-webhook] Devolución de ${chargeId}: la cuenta ya no existe`); return; }

        // Se resta justo el tiempo que compró ese pago, aunque después haya otros.
        const tramo   = Date.parse(pago.licenseUntil) - Date.parse(pago.licenseFrom);
        const cambios = {
            [`payments/${chargeId}/refundedAt`]: ahora,
            expirationDate: new Date(Date.parse(lic.expirationDate) - tramo).toISOString(),
            updatedAt: ahora,
        };
        if (pago.subscriptionId && pago.subscriptionId === lic.subscription?.subscriptionId
            && pago.licenseUntil === lic.expirationDate) cambios['subscription/status'] = 'refunded';
        await ref.update(cambios);
        console.log(`[culqi-webhook] Devolución aplicada: ${chargeId}`);
    } catch (err) {
        await db.ref(`culqi_cargos/${chargeId}/refundedAt`).remove().catch(() => {});
        throw err;
    }
}

async function buscarUid(email) {
    if (!email) return null;
    try { return (await auth.getUserByEmail(email)).uid; }
    catch (err) {
        if (err?.code === 'auth/user-not-found') return null;
        throw err; // fallo temporal → 500
    }
}

// ── Activar / extender licencia en Firebase ───────────────────────────────────
// Devuelve true si este cargo sumó tiempo y false si ya estaba contado.
async function activateLicense(email, info) {
    // Reserva atómica del cargo, ANTES de buscar o crear la cuenta: Culqi manda
    // varios avisos del mismo cobro y pueden llegar a la vez.
    const cargoRef = db.ref(`culqi_cargos/${info.chargeId}`);
    const reserva = await cargoRef.transaction((actual) => {
        if (actual && !(actual.estado === 'procesando' && Date.now() - actual.reservadoAt > RESERVA_MS)) return undefined;
        return { estado: 'procesando', reservadoAt: Date.now() };
    });
    if (!reserva.committed) {
        console.log(`[culqi-webhook] Cobro ${info.chargeId} ya contado — ignorado`);
        return false;
    }

    let uid, isNewUser = false, currentExp, existingLicType;
    try {
        uid = await buscarUid(email);
        if (!uid) {
            const newUser = await auth.createUser({
                email,
                password:      crypto.randomBytes(14).toString('base64url'),
                emailVerified: false,
                displayName:   email.split('@')[0],
            });
            uid = newUser.uid;
            isNewUser = true;
            console.log(`[culqi-webhook] Usuario creado: ${email} | uid: ${uid}`);
        }

        const now = new Date();
        // Pagos contados antes de existir culqi_cargos: se anotan y no suman.
        if ((await db.ref(`users_v2/${uid}/payments/${info.chargeId}`).once('value')).val()) {
            await cargoRef.set({ estado: 'aplicado', uid, fecha: now.toISOString() });
            return false;
        }
        currentExp      = (await db.ref(`users_v2/${uid}/expirationDate`).once('value')).val();
        existingLicType = (await db.ref(`users_v2/${uid}/licenseType`).once('value')).val();

        // Una licencia PAGADA y vigente se extiende desde su vencimiento; una
        // prueba gratuita no suma días: el pago cuenta desde hoy.
        let baseDate = now;
        if (currentExp && existingLicType !== 'Trial' && new Date(currentExp) > now) baseDate = new Date(currentExp);
        // Recorta el día al final del mes en vez de desbordarlo. Ver _lib/fechas.js.
        const newExpDate = sumarMeses(baseDate, info.months).toISOString();

        // Todo en UNA escritura: o queda la licencia con su pago, o no queda nada.
        const licencia = {
            userId:         uid,
            email,
            isActive:       true,
            licenseType:    info.licenseType,
            expirationDate: newExpDate,
            maxDevices:     info.maxDevices,
            maxActivations: info.maxDevices,
            updatedAt:      now.toISOString(),
            ...(isNewUser && { createdAt: now.toISOString(), validationCount: 0 }),
            [`payments/${info.chargeId}`]: {
                gateway: 'culqi',
                plan: info.plan, duration: info.duration || null,
                amount: info.amount || 0, currency: info.currency,
                // Desglose en SOLES (`amount` va en céntimos). SUNAT exige base e
                // IGV separados, y `base + igv` debe cuadrar con el total.
                baseImponible: info.baseImponible ?? null,
                igv:           info.igv ?? null,
                igvIncluido:   true, // el precio de lista ya lleva el IGV dentro
                // A quién se le emite: { tipo, docTipo, docNumero, razonSocial }.
                // Null si el comprador no dejó datos.
                comprobante:   info.comprobante ?? null,
                // Se marca a mano al emitirlo en SUNAT.
                comprobanteEmitido: false,
                date: now.toISOString(), type: info.paymentType,
                subscriptionId: info.subscriptionId || null,
                // Tramo que compró este pago: permite deshacerlo si se devuelve.
                licenseFrom: baseDate.toISOString(),
                licenseUntil: newExpDate,
            },
            ...(info.subscriptionId && {
                subscription: {
                    gateway:        'culqi',
                    subscriptionId: info.subscriptionId,
                    plan:           info.plan,
                    status:         'active',
                    lastRenewal:    now.toISOString(),
                    lastWebhookAt:  now.toISOString(),
                    nextBilling:    newExpDate,
                    baseImponible:  info.baseImponible ?? null,
                    igv:            info.igv ?? null,
                    igvIncluido:    true,
                    comprobante:    info.comprobante ?? null,
                },
            }),
        };
        await db.ref().update({
            ...Object.fromEntries(Object.entries(licencia).map(([k, v]) => [`users_v2/${uid}/${k}`, v])),
            [`culqi_cargos/${info.chargeId}`]: { estado: 'aplicado', uid, fecha: now.toISOString() },
        });
        console.log(`✅ Licencia activada: ${email} | ${info.licenseType} | vence: ${newExpDate}`);
    } catch (err) {
        await cargoRef.remove().catch(() => {}); // suelta la reserva para el reintento
        throw err;
    }

    // Correo si es usuario nuevo o no tenía licencia previa
    if (isNewUser || !currentExp) await sendActivationEmail(email);

    // Primer pago (la prueba gratuita no cuenta): bienvenida al cliente + aviso a
    // soporte con el comprobante pedido, para emitirlo en SEE-SOL. Nunca lanza.
    if (esPrimerPago({ isNewUser, currentExp, existingLicType })) {
        const cp = info.comprobante;
        await enviarAvisosPrimerPago({
            email, licenseType: info.licenseType, plan: info.plan, gateway: 'culqi', existingLicType, isNewUser,
            extra: cp
                ? `Comprobante pedido: <strong>${escaparHtml(cp.tipo)}</strong> · ${escaparHtml(cp.docTipo)} ${escaparHtml(cp.docNumero)}${cp.razonSocial ? ' · ' + escaparHtml(cp.razonSocial) : ''}`
                : 'Comprobante pedido: <strong>boleta sin datos del comprador</strong>',
        });
    }
    return true;
}

// ── Email de activación ───────────────────────────────────────────────────────
async function sendActivationEmail(email) {
    // FIREBASE_API_KEY es la misma clave pública usada en el frontend.
    // Fail-fast si no está configurada — evita reintroducir un fallback hardcoded
    // que sobreviva silenciosamente a rotaciones de credenciales.
    const apiKey = process.env.FIREBASE_API_KEY;
    if (!apiKey) {
        console.warn('[culqi-webhook] FIREBASE_API_KEY no configurado — email no enviado');
        return;
    }

    try {
        const res = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`,
            {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
            }
        );

        const resData = await res.json();
        if (res.ok) {
            console.log(`[culqi-webhook] Email de activación enviado a: ${email}`);
        } else {
            console.warn(`[culqi-webhook] Error email Firebase (${res.status}):`, JSON.stringify(resData?.error));
        }
    } catch (err) {
        console.warn('[culqi-webhook] sendActivationEmail error:', err?.message);
    }
}
