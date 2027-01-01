// ── _lib/cupo.js ─────────────────────────────────────────────────────────────
// Cálculos que puede pedir cada cuenta al día. Los cuenta calculo.js y los enseña
// cuenta.js.
// ─────────────────────────────────────────────────────────────────────────────
const { db } = require('./sesion');

// Sin licencia de pago se ve una muestra: totales y los primeros resultados.
const POR_DIA = { muestra: 5, completo: 200 };
const limiteDe = (licencia) => (licencia.dePago ? POR_DIA.completo : POR_DIA.muestra);

const hoy = () => new Date().toISOString().slice(0, 10);
// Solo se guarda el día en curso.
const usados = (u) => (u?.dia === hoy() ? u.n : 0);
const vistaCupo = (n, limite) => ({ limite, quedan: Math.max(0, limite - n) });

/** Suma (o devuelve) un uso del día. null = límite alcanzado; si no, los usados. */
async function contarUso(uid, limite, delta = 1) {
    let n;
    const r = await db.ref(`calculo_uso/${uid}`).transaction((u) => {
        n = Math.max(0, usados(u) + delta);
        return n > limite ? undefined : { ...(u?.dia === hoy() && u), dia: hoy(), n };
    });
    return r.committed ? n : null;
}

// Un edificio entero llega en varios trozos (medirModelo, en la web): solo gasta el
// primero. Cada cálculo del día da derecho a unos cuantos más, y no a infinitos.
const TROZOS = 20;

/** Suma (o devuelve) un trozo de un cálculo ya contado. null = hoy no queda ninguno al que sumarlo. */
async function contarTrozo(uid, delta = 1) {
    let n;
    const r = await db.ref(`calculo_uso/${uid}`).transaction((u) => {
        n = null;
        if (!u) return u;   // Firebase empieza sin el dato: anular aquí cortaría antes de leerlo
        const trozos = Math.max(0, (u.dia === hoy() && u.trozos || 0) + delta);
        if (trozos > usados(u) * (TROZOS - 1)) return undefined;
        n = usados(u);
        return { dia: hoy(), n, trozos };
    });
    return r.committed ? n : null;
}

/** Cuenta la petición. null = límite alcanzado; si no, los usados y cómo devolverlo si falla. */
async function contar(uid, limite, sigue) {
    let n = sigue ? await contarTrozo(uid) : null;
    if (n !== null) return { n, devolver: () => contarTrozo(uid, -1) };
    n = await contarUso(uid, limite);
    return n === null ? null : { n, devolver: () => contarUso(uid, Infinity, -1) };
}

async function leerCupo(uid, limite) {
    return vistaCupo(usados((await db.ref(`calculo_uso/${uid}`).once('value')).val()), limite);
}

module.exports = { limiteDe, contar, leerCupo, vistaCupo };
