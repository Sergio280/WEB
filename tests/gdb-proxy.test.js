// El proxy de la base para redes que bloquean Google: qué deja pasar y qué no.
const test = require('node:test');
const assert = require('node:assert/strict');

let pedidas = [];
global.fetch = async (url, { method, body }) => {
    pedidas.push([method, url.replace('https://bims-8d507-default-rtdb.firebaseio.com/', ''), body]);
    return { status: 200, headers: new Headers({ 'content-type': 'application/json' }), text: async () => '7' };
};
const { handler } = require('../netlify/functions/gdb-proxy');
let ip = 0;
const pedir = (httpMethod, ruta, body) => handler({
    httpMethod, body, rawUrl: `https://bimsaddin.com/api/gdb/${ruta}`,
    headers: { origin: 'https://bimsaddin.com', 'x-nf-client-connection-ip': `10.0.0.${ip++}` },
});

test('el contador de la prueba y sus límites pasan, con el token del cliente', async () => {
    pedidas = [];
    for (const c of ['encofrado', 'acero', 'aceroColocacion', 'planos', 'ifc', 'tarrajeo']) {
        assert.deepEqual([(await pedir('GET', `users_v2/uA-1_z/trialUsage/${c}.json?auth=tok`)).statusCode, pedidas.at(-1)],
            [200, ['GET', `users_v2/uA-1_z/trialUsage/${c}.json?auth=tok`, undefined]]);
    }
    assert.equal((await pedir('PUT', 'users_v2/u1/trialUsage/acero.json?auth=tok', '42')).body, '7');
    assert.deepEqual(pedidas.at(-1), ['PUT', 'users_v2/u1/trialUsage/acero.json?auth=tok', '42']);
    assert.equal((await pedir('GET', 'config/trial_caps.json?auth=tok')).statusCode, 200);
});

test('lo que ya pasaba sigue pasando', async () => {
    for (const [m, r] of [['GET', 'users_v2/u1.json'], ['PUT', 'users_v2/u1/activations/ab12.json'], ['DELETE', 'users_v2/u1/activations/ab12.json'],
        ['PUT', 'users_v2/u1/activations/ab12/lastSeen.json'], ['GET', 'updates/latest.json']]) {
        assert.equal((await pedir(m, `${r}?auth=tok`, m === 'PUT' ? '{}' : undefined)).statusCode, 200, r);
    }
});

test('nada más: ni borrar el contador, ni cambiar los límites, ni otras ramas de la base', async () => {
    pedidas = [];
    for (const [m, r] of [['DELETE', 'users_v2/u1/trialUsage/acero.json'], ['PATCH', 'users_v2/u1/trialUsage/acero.json'], ['PUT', 'users_v2/u1/trialUsage.json'],
        ['GET', 'users_v2.json'], ['PUT', 'config/trial_caps.json'], ['PATCH', 'config/trial_caps.json'], ['DELETE', 'config/trial_caps.json'], ['GET', 'config.json'],
        ['GET', 'config/trial_caps/versionGate.json'], ['GET', 'users_v2/u1/licenseType.json'], ['GET', 'calculo_uso/u1.json'], ['GET', 'otp_codes.json'],
        ['GET', 'users_v2/u1/trialUsage/../../../otp_codes.json'], ['GET', 'users_v2/u1/trialUsage/a%2Fb.json']]) {
        assert.equal((await pedir(m, r, m === 'PUT' ? '1' : undefined)).statusCode, 403, `${m} ${r}`);
    }
    assert.deepEqual(pedidas, []);
});
