// Pruebas del webhook de Lemon Squeezy con Firebase simulado en memoria.
// No usa red ni credenciales: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');

process.env.LEMONSQUEEZY_WEBHOOK_SECRET = 'secreto-de-prueba';
process.env.FIREBASE_PROJECT_ID = 'demo';
delete process.env.FIREBASE_API_KEY; // sin correos

const EMAIL = 'cliente@gmail.com';
const DIA = 86400000;
let user;            // contenido de users_v2/u1
let cuentaExiste;

function escribir(obj, ruta, valor) {
    const partes = ruta.split('/');
    const fin = partes.pop();
    for (const p of partes) obj = obj[p] ??= {};
    if (valor === null) delete obj[fin]; else obj[fin] = structuredClone(valor);
}
const raiz = () => ({ users_v2: { u1: user } });
const fakeDb = {
    ref: (ruta) => ({
        once:   async () => ({ val: () => ruta.split('/').reduce((o, k) => o?.[k], raiz()) ?? null }),
        set:    async (v) => escribir(raiz(), ruta, v),
        update: async (c) => { for (const [k, v] of Object.entries(c)) escribir(raiz(), `${ruta}/${k}`, v); },
    }),
};
const fakeAuth = {
    getUserByEmail: async () => {
        if (!cuentaExiste) throw Object.assign(new Error('no'), { code: 'auth/user-not-found' });
        return { uid: 'u1' };
    },
    createUser: async () => { cuentaExiste = true; return { uid: 'u1' }; },
};
const original = Module._load;
Module._load = function (id, ...resto) {
    if (id === 'firebase-admin') return { apps: [1], database: () => fakeDb, auth: () => fakeAuth };
    return original.call(this, id, ...resto);
};
const { handler } = require('../netlify/functions/lemonsqueezy-webhook');
for (const m of ['log', 'warn']) console[m] = () => {};

async function enviar(evento, attributes, id = '100') {
    const body = JSON.stringify({ meta: { event_name: evento }, data: { id, attributes: { user_email: EMAIL, ...attributes } } });
    const firma = crypto.createHmac('sha256', process.env.LEMONSQUEEZY_WEBHOOK_SECRET).update(body).digest('hex');
    const res = await handler({ httpMethod: 'POST', headers: { 'x-signature': firma }, body });
    assert.equal(res.statusCode, 200);
    return res;
}
const en = (dias) => new Date(Date.now() + dias * DIA).toISOString();
const sub = (status, renews_at, extra) => enviar('subscription_updated', { status, renews_at, variant_id: 1890938, ...extra });
const diasRestantes = () => Math.round((Date.parse(user.expirationDate) - Date.now()) / DIA);

// Cliente cuyo mes pagado acaba de terminar, con el formato que ya hay en producción.
test.beforeEach(() => {
    cuentaExiste = true;
    const fin = en(0);
    user = {
        email: EMAIL, isActive: true, licenseType: 'Monthly', expirationDate: fin,
        subscription: { gateway: 'lemonsqueezy', subscriptionId: '100', status: 'active', nextBilling: fin, lastWebhookAt: en(-30) },
    };
});

test('alta nueva: crea la licencia hasta renews_at', async () => {
    cuentaExiste = false; user = undefined;
    // sin nodo previo, la escritura crea el usuario
    user = {};
    const fin = en(31);
    await enviar('subscription_created', { status: 'active', renews_at: fin, variant_id: 1890938 });
    assert.equal(user.expirationDate, fin);
    assert.equal(user.isActive, true);
    assert.equal(user.maxDevices, 1);
});

test('renovación pagada: extiende hasta renews_at', async () => {
    const fin = en(31);
    await sub('active', fin);
    assert.equal(user.expirationDate, fin);
});

test('renovación fallida: 14 días de margen, no 31', async () => {
    await sub('past_due', en(31));
    assert.equal(diasRestantes(), 14);
    assert.equal(user.subscription.status, 'past_due');
});

test('«active» adelantado y «past_due» segundos después: queda en 14 días', async () => {
    await sub('active', en(31), { updated_at: en(-0.002) });
    await sub('past_due', en(31), { updated_at: en(-0.001) });
    assert.equal(diasRestantes(), 14);
});

test('licencia ya extendida por el fallo antiguo: el siguiente aviso la recorta', async () => {
    user.expirationDate = user.subscription.nextBilling = en(31);
    await sub('past_due', en(31));
    assert.equal(diasRestantes(), 14);
});

test('los reintentos fallidos no alargan el margen', async () => {
    await sub('past_due', en(31));
    const desde = en(-5);
    const hasta = en(9);
    Object.assign(user.subscription, { pastDueSince: desde, graceUntil: hasta, licenseUntil: hasta });
    user.expirationDate = hasta;
    await sub('past_due', en(31));
    assert.equal(user.expirationDate, new Date(Date.parse(desde) + 14 * DIA).toISOString());
});

test('cobro recuperado minutos después: extiende y limpia la mora', async () => {
    const fin = en(31);
    await sub('past_due', fin);
    await sub('active', fin);
    assert.equal(user.expirationDate, fin);
    assert.equal(user.subscription.status, 'active');
    assert.equal(user.subscription.pastDueSince, undefined);
});

test('un «active» atrasado no deshace un «past_due» más nuevo', async () => {
    await sub('past_due', en(31), { updated_at: en(0) });
    await sub('active', en(31), { updated_at: en(-1) });
    assert.equal(diasRestantes(), 14);
});

test('reintentos agotados: no pasa del margen', async () => {
    await sub('past_due', en(31));
    const margen = user.expirationDate;
    await sub('unpaid', en(31));
    await enviar('subscription_expired', { status: 'expired', ends_at: en(31) });
    assert.equal(user.expirationDate, margen);
    assert.equal(user.subscription.status, 'expired');
});

test('cancelar conserva los días pagados', async () => {
    const fin = en(20);
    user.expirationDate = user.subscription.nextBilling = fin;
    await enviar('subscription_cancelled', { status: 'cancelled', ends_at: fin });
    assert.equal(user.expirationDate, fin);
    assert.equal(user.subscription.status, 'canceled');
});

test('pausada: no extiende', async () => {
    const antes = user.expirationDate;
    await sub('paused', en(31));
    assert.equal(user.expirationDate, antes);
});

test('fecha puesta a mano por el admin: past_due no la toca', async () => {
    const manual = user.expirationDate = en(60);
    await sub('past_due', en(31));
    assert.equal(user.expirationDate, manual);
    assert.equal(user.subscription.status, 'past_due');
});

test('una suscripción antigua no afecta a la vigente', async () => {
    const fin = user.expirationDate = user.subscription.nextBilling = en(20);
    await enviar('subscription_expired', { status: 'expired', ends_at: en(0) }, '99');
    assert.equal(user.expirationDate, fin);
    assert.equal(user.subscription.status, 'active');
});

test('reembolso total del período vigente: retira y un «active» no la devuelve', async () => {
    const fin = user.expirationDate = user.subscription.nextBilling = en(25);
    await enviar('order_refunded', { status: 'refunded', refunded: true, created_at: en(-5), first_order_item: { variant_id: 1890938 } });
    assert.ok(Date.parse(user.expirationDate) <= Date.now());
    await sub('active', fin);
    assert.ok(Date.parse(user.expirationDate) <= Date.now());
    const siguiente = en(56); // un período nuevo pagado sí
    await sub('active', siguiente);
    assert.equal(user.expirationDate, siguiente);
});

test('reembolso parcial o de un período antiguo: no retira', async () => {
    const fin = user.expirationDate = user.subscription.nextBilling = en(25);
    await enviar('order_refunded', { status: 'partial_refund', refunded: true, created_at: en(-5) });
    await enviar('subscription_payment_refunded', { status: 'refunded', refunded: true, subscription_id: 100, created_at: en(-70) });
    assert.equal(user.expirationDate, fin);
});

test('firma inválida: rechazada', async () => {
    const res = await handler({ httpMethod: 'POST', headers: { 'x-signature': 'x' }, body: '{}' });
    assert.equal(res.statusCode, 401);
});
