// ── _lib/otp.js ──────────────────────────────────────────────────────────────
// Códigos de 6 dígitos que envía send-otp.js. Los comparten el plugin
// (verify-otp.js) y la cuenta web (cuenta.js).
// ─────────────────────────────────────────────────────────────────────────────
const crypto = require('crypto');

const MAX_ATTEMPTS = 5; // intentos por código antes de invalidarlo
const FALLOS = {
    sin_codigo: { status: 400, error: 'No hay un código activo para este correo. Solicita uno nuevo.' },
    caducado:   { status: 400, error: 'El código caducó. Solicita uno nuevo.' },
    intentos:   { status: 429, error: 'Demasiados intentos. Solicita un código nuevo.' },
    incorrecto: { status: 401, error: 'Código incorrecto. Verifica e intenta de nuevo.' },
};

// Clave estable (no reversible) para indexar el correo en la RTDB.
const emailKey = (email) =>
    crypto.createHash('sha256').update(email.toLowerCase().trim()).digest('hex').slice(0, 24);
const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

/**
 * Comprueba un código y, si es correcto, lo gasta (un solo uso).
 * @returns {Promise<null | { status:number, codigo:string, error:string }>} null = correcto.
 */
async function consumirCodigo(db, email, code) {
    const ref = db.ref(`otp_codes/${emailKey(email)}`);
    const probado = Buffer.from(hashCode(code));
    let estado;
    // Todo en una transacción: con leer y escribir por separado, mil peticiones a la
    // vez leían «0 intentos» y podían probar mil códigos en lugar de cinco.
    const r = await ref.transaction((rec) => {
        estado = 'sin_codigo';
        if (!rec) return rec;   // también la primera pasada, con la copia local vacía
        if (Date.now() > rec.expiresAt) { estado = 'caducado'; return null; }
        if ((rec.attempts || 0) >= MAX_ATTEMPTS) { estado = 'intentos'; return null; }
        // Comparación en tiempo constante del hash.
        if (!crypto.timingSafeEqual(probado, Buffer.from(rec.codeHash))) { estado = 'incorrecto'; return { ...rec, attempts: (rec.attempts || 0) + 1 }; }
        estado = 'correcto';
        return null;            // gastado: dos peticiones con el mismo código no entran las dos
    });
    if (!r.committed) estado = 'sin_codigo';
    return estado === 'correcto' ? null : { codigo: estado, ...FALLOS[estado] };
}

module.exports = { emailKey, hashCode, consumirCodigo };
