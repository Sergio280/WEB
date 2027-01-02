// ── cuenta.js ────────────────────────────────────────────────────────────────
// Cuenta del cliente en la web (/cuenta/ y /en/account/).
// POST { accion, ... }:
//   entrar  { email, code }   → valida el código de send-otp y abre la sesión
//   salir                     → cierra la sesión
//   ver                       → licencia, equipos, pagos y perfil
//   perfil  { nombre, empresa }
//   liberar { equipo }        → quita un equipo para poder activar otro
//
// Solo devuelve lo que la página enseña: ni hardwareId, ni datos internos.
// ─────────────────────────────────────────────────────────────────────────────
const crypto = require('crypto');
const { db, auth, origenPermitido, responder, abrirSesion, cerrarSesion, leerSesion } = require('./_lib/sesion');
const { consumirCodigo } = require('./_lib/otp');
const { campo, leerLicencia } = require('./_lib/licencia');
const { limiteDe, leerCupo } = require('./_lib/cupo');

// Cambiar de equipo es normal; rotar uno entre varias personas, no. Cada equipo
// contratado da una liberación cada 30 días, con un mínimo de 3.
const VENTANA_LIBERAR_MS = 30 * 86400 * 1000;
const limiteLiberar = (equipos) => Math.max(3, equipos);

const refEquipo = (hardwareId) => crypto.createHash('sha256').update(hardwareId).digest('hex').slice(0, 16);
const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function vistaPagos(pagos) {
    return Object.values(pagos || {})
        .filter((p) => p && p.date)
        .map((p) => ({
            fecha: p.date, plan: p.plan || null, moneda: p.currency || null,
            // Las dos pasarelas guardan céntimos.
            importe: Number.isFinite(p.amount) && p.amount > 0 ? p.amount / 100 : null,
            comprobante: p.comprobante?.tipo || null,
            devuelto: !!p.refundedAt,
        }))
        .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}

function vista(u) {
    const { tipo, plan, estado, vence, equipos } = leerLicencia(u);
    const sub = u.subscription;
    return {
        correo: campo(u, 'email'),
        perfil: {
            nombre:  u.perfil?.nombre  ?? u.trialMeta?.name ?? u.displayName ?? '',
            empresa: u.perfil?.empresa ?? u.trialMeta?.company ?? u.company ?? '',
        },
        // El panel da a las vitalicias 100 años: enseñar esa fecha solo confundiría.
        licencia: { tipo, plan, estado, vence: tipo === 'Lifetime' ? null : vence, equipos },
        corporativa: u.accountType === 'corporate',
        suscripcion: sub ? { estado: sub.status || null, proximoCobro: sub.nextBilling || null } : null,
        equipos: Object.entries(u.activations || {}).map(([hw, a]) => ({
            id: refEquipo(hw), nombre: texto(a?.machineName, 60) || null,
            activado: a?.activatedAt || null, ultimoUso: a?.lastSeen || null,
        })).sort((a, b) => String(b.ultimoUso).localeCompare(String(a.ultimoUso))),
        pagos: vistaPagos(u.payments),
    };
}

async function entrar({ email, code }) {
    email = String(email || '').trim().toLowerCase();
    code  = String(code || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^\d{6}$/.test(code)) return responder(400, { error: 'datos' });

    const fallo = await consumirCodigo(db, email, code);
    if (fallo) return responder(fallo.status, { error: fallo.codigo });

    let usuario;
    try {
        usuario = await auth.getUserByEmail(email);
    } catch (e) {
        if (e.code !== 'auth/user-not-found') throw e;
        // Ya demostró que el correo es suyo, así que decírselo no revela nada a otros.
        // No se crea la cuenta aquí: el alta tiene sus propias defensas (/api/trial).
        return responder(404, { error: 'sin_cuenta' });
    }
    // Firebase tampoco le abriría la sesión, pero con un error que parece un fallo nuestro.
    if (usuario.disabled) return responder(403, { error: 'cuenta_bloqueada' });
    return responder(200, { ok: true }, await abrirSesion(usuario.uid));
}

async function liberar(uid, u, equipo) {
    const par = Object.entries(u.activations || {}).find(([hw]) => refEquipo(hw) === equipo);
    if (!par) return responder(404, { error: 'equipo' });

    // Fuera de users_v2: el plugin escribe en su propio nodo y no debe poder tocar esto.
    const ahora = Date.now();
    const limite = limiteLiberar(leerLicencia(u).equipos);
    const r = await db.ref(`cuenta_liberaciones/${uid}`).transaction((t) => {
        const recientes = (t || []).filter((x) => ahora - x < VENTANA_LIBERAR_MS);
        return recientes.length >= limite ? undefined : [...recientes, ahora];
    });
    if (!r.committed) return responder(429, { error: 'limite_liberar' });

    await db.ref(`users_v2/${uid}/activations/${par[0]}`).remove();
    console.log(`[cuenta] uid=${uid} libera ${par[0].slice(0, 8)}…`);
    return null;
}

exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') return responder(405, { error: 'metodo' });
    if (!origenPermitido(event)) return responder(403, { error: 'origen' });

    let b;
    try { b = JSON.parse(event.body || '{}') || {}; } catch { return responder(400, { error: 'datos' }); }

    try {
        if (b.accion === 'entrar') return await entrar(b);
        if (b.accion === 'salir')  return responder(200, { ok: true }, cerrarSesion());

        const uid = await leerSesion(event);
        if (!uid) return responder(401, { error: 'sesion' }, cerrarSesion());

        const leer = async () => (await db.ref(`users_v2/${uid}`).once('value')).val() || {};
        if (b.accion === 'perfil') {
            await db.ref(`users_v2/${uid}/perfil`).set({
                nombre: texto(b.nombre, 80), empresa: texto(b.empresa, 120), updatedAt: new Date().toISOString(),
            });
        } else if (b.accion === 'liberar') {
            const error = await liberar(uid, await leer(), String(b.equipo || ''));
            if (error) return error;
        } else if (b.accion !== 'ver') {
            return responder(400, { error: 'accion' });
        }

        const u = await leer(), datos = vista(u);
        datos.cupo = await leerCupo(uid, limiteDe(leerLicencia(u)));
        datos.correo ||= (await auth.getUser(uid)).email || '';
        return responder(200, datos);
    } catch (e) {
        console.error('[cuenta]', b.accion, e.code || e.message);
        return responder(500, { error: 'interno' });
    }
};
