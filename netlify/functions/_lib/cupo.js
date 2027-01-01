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
        return n > limite ? undefined : { dia: hoy(), n };
    });
    return r.committed ? n : null;
}

async function leerCupo(uid, limite) {
    return vistaCupo(usados((await db.ref(`calculo_uso/${uid}`).once('value')).val()), limite);
}

module.exports = { limiteDe, contarUso, leerCupo, vistaCupo };
