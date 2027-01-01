// ── _lib/otp.js ──────────────────────────────────────────────────────────────
// Códigos de 6 dígitos que envía send-otp.js. Los comparten el plugin
// (verify-otp.js) y la cuenta web (cuenta.js).
// ─────────────────────────────────────────────────────────────────────────────
const crypto = require('crypto');

const MAX_ATTEMPTS = 5; // intentos por código antes de invalidarlo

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
    const rec = (await ref.once('value')).val();

    if (!rec) return { status: 400, codigo: 'sin_codigo', error: 'No hay un código activo para este correo. Solicita uno nuevo.' };
    if (Date.now() > rec.expiresAt) {
        await ref.remove();
        return { status: 400, codigo: 'caducado', error: 'El código caducó. Solicita uno nuevo.' };
    }
    if ((rec.attempts || 0) >= MAX_ATTEMPTS) {
        await ref.remove();
        return { status: 429, codigo: 'intentos', error: 'Demasiados intentos. Solicita un código nuevo.' };
    }
    // Comparación en tiempo constante del hash.
    if (!crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(rec.codeHash))) {
        await ref.update({ attempts: (rec.attempts || 0) + 1 });
        return { status: 401, codigo: 'incorrecto', error: 'Código incorrecto. Verifica e intenta de nuevo.' };
    }
    await ref.remove();
    return null;
}

module.exports = { emailKey, hashCode, consumirCodigo };
