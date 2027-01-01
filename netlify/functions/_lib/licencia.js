// ── _lib/licencia.js ─────────────────────────────────────────────────────────
// Lee una licencia de users_v2 para la cuenta web. Hay registros antiguos con
// las claves en PascalCase; el plugin acepta las dos grafías y aquí también.
// ─────────────────────────────────────────────────────────────────────────────
const campo = (u, k) => u?.[k] ?? u?.[k[0].toUpperCase() + k.slice(1)] ?? null;

function leerLicencia(u, ahora = Date.now()) {
    const tipo    = campo(u, 'licenseType');
    const vence   = campo(u, 'expirationDate');
    const equipos = Number(campo(u, 'maxActivations') ?? campo(u, 'maxDevices')) || 1;
    const esPrueba = tipo === 'Trial';

    let estado = 'activa';
    if (!tipo) estado = 'sin_licencia';
    else if (campo(u, 'isActive') === false) estado = 'desactivada';
    else if (vence && Date.parse(vence) <= ahora) estado = 'vencida';

    // Las licencias creadas a mano no guardan el plan: se deduce de los equipos.
    const plan = esPrueba ? 'prueba'
        : u?.subscription?.plan || (equipos > 3 ? 'empresa' : equipos > 1 ? 'profesional' : 'individual');

    return { tipo, plan, estado, vence, equipos, dePago: !esPrueba && estado === 'activa' };
}

module.exports = { campo, leerLicencia };
