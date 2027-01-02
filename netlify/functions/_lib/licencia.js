// ── _lib/licencia.js ─────────────────────────────────────────────────────────
// Lee una licencia de users_v2 para la cuenta web. Hay registros antiguos con
// las claves en PascalCase; el plugin acepta las dos grafías y aquí también.
// ─────────────────────────────────────────────────────────────────────────────
const campo = (u, k) => u?.[k] ?? u?.[k[0].toUpperCase() + k.slice(1)] ?? null;

function leerLicencia(u, ahora = Date.now()) {
    const tipo    = campo(u, 'licenseType');
    const vence   = campo(u, 'expirationDate');
    // Sin el dato, el plugin y el panel permiten 2 equipos: aquí se cuenta lo mismo.
    const equipos = Number(campo(u, 'maxActivations') ?? campo(u, 'maxDevices')) || 2;
    const esPrueba = tipo === 'Trial';

    let estado = 'activa';
    if (!tipo) estado = 'sin_licencia';
    else if (campo(u, 'isActive') === false) estado = 'desactivada';
    else if (vence && Date.parse(vence) <= ahora) estado = 'vencida';

    // El plan es lo que los equipos permiten (ver PLAN_MAX_DEVICES en _lib/pricing.js).
    // Una licencia hecha a mano en el panel puede no ser de ningún plan de la web:
    // entonces va null y la página enseña el tipo (anual, mensual o vitalicia).
    const plan = esPrueba ? 'prueba'
        : equipos > 3 ? 'empresa' : { 1: 'individual', 3: 'profesional' }[equipos] || null;

    return { tipo, plan, estado, vence, equipos, dePago: !esPrueba && estado === 'activa' };
}

module.exports = { campo, leerLicencia };
