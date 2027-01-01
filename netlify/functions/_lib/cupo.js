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

/** Suma un uso del día. null = límite alcanzado; si no, los usados. */
async function contarUso(uid, limite) {
    let n;
    const r = await db.ref(`calculo_uso/${uid}`).transaction((u) => {
        n = usados(u) + 1;
        return n > limite ? undefined : { ...(u?.dia === hoy() && u), dia: hoy(), n };
    });
    return r.committed ? n : null;
}

// Un edificio entero llega en varios trozos (medirModelo, en la web): solo gasta el
// primero. Cada cálculo del día da derecho a unos cuantos más, y no a infinitos.
const TROZOS = 20;

/** Suma un trozo de un cálculo ya contado. null = hoy no queda ninguno al que sumarlo. */
async function contarTrozo(uid) {
    let n;
    const r = await db.ref(`calculo_uso/${uid}`).transaction((u) => {
        n = null;
        if (!u) return u;   // Firebase empieza sin el dato: anular aquí cortaría antes de leerlo
        const trozos = (u.dia === hoy() && u.trozos || 0) + 1;
        if (trozos > usados(u) * (TROZOS - 1)) return undefined;
        n = usados(u);
        return { ...(u.dia === hoy() && u), dia: hoy(), n, trozos };
    });
    return r.committed ? n : null;
}

// Un cálculo que falla no gasta, pero sí ocupa el servidor: pasado este número en el
// día, los fallos cuentan como los demás.
const FALLOS_GRATIS = 60;

/** Devuelve lo contado, `n` o `trozos`, cuando el cálculo falla. */
async function devolver(uid, campo) {
    await db.ref(`calculo_uso/${uid}`).transaction((u) => {
        if (!u || u.dia !== hoy()) return u;
        const fallos = (u.fallos || 0) + 1;
        return { ...u, fallos, ...(fallos <= FALLOS_GRATIS && { [campo]: Math.max(0, (u[campo] || 0) - 1) }) };
    });
}

/** Cuenta la petición. null = límite alcanzado; si no, los usados y cómo devolverlo si falla. */
async function contar(uid, limite, sigue) {
    let n = sigue ? await contarTrozo(uid) : null;
    if (n !== null) return { n, devolver: () => devolver(uid, 'trozos') };
    n = await contarUso(uid, limite);
    return n === null ? null : { n, devolver: () => devolver(uid, 'n') };
}

async function leerCupo(uid, limite) {
    return vistaCupo(usados((await db.ref(`calculo_uso/${uid}`).once('value')).val()), limite);
}

module.exports = { limiteDe, contar, leerCupo, vistaCupo };
