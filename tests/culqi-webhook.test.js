// Pruebas del webhook de Culqi con Firebase y la API de Culqi simulados.
// No usa red ni credenciales: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

Object.assign(process.env, {
    CULQI_SECRET_KEY: 'falsa', FIREBASE_PROJECT_ID: 'demo',
    CULQI_PLAN_INDIVIDUAL: 'pln_live_ind', CULQI_PLAN_PROFESIONAL: 'pln_live_pro',
});
delete process.env.FIREBASE_API_KEY; delete process.env.RESEND_API_KEY; // sin correos
delete process.env.CULQI_ALLOW_TEST_PLAN;

const DIA = 86400000;
const en = (dias) => new Date(Date.now() + dias * DIA).toISOString();
let DB, api, llamadas, fallaEscritura;

const leer = (r) => r.split('/').reduce((o, k) => o?.[k], DB) ?? null;
function escribir(r, v) {
    const p = r.split('/'), fin = p.pop();
    let o = DB; for (const k of p) o = o[k] ??= {};
    if (v === null) delete o[fin]; else o[fin] = structuredClone(v);
}
const fakeDb = { ref: (r = '') => ({
    once:   async () => ({ val: () => structuredClone(leer(r)) }),
    set:    async (v) => escribir(r, v),
    remove: async () => escribir(r, null),
    update: async (c) => {
        if (fallaEscritura) throw new Error('Firebase caído');
        for (const [k, v] of Object.entries(c)) escribir(r ? `${r}/${k}` : k, v);
    },
    transaction: async (f) => {
        const v = f(structuredClone(leer(r)));
        if (v === undefined) return { committed: false };
        escribir(r, v); return { committed: true };
    },
}) };
const uidDe = (e) => e.split('@')[0];
const fakeAuth = {
    getUserByEmail: async (e) => {
        if (!DB.users_v2[uidDe(e)]) throw Object.assign(new Error('no'), { code: 'auth/user-not-found' });
        return { uid: uidDe(e) };
    },
    createUser: async ({ email }) => { DB.users_v2[uidDe(email)] = {}; return { uid: uidDe(email) }; },
};
const original = Module._load;
Module._load = function (id, ...r) {
    if (id === 'firebase-admin') return { apps: [1], database: () => fakeDb, auth: () => fakeAuth };
    return original.call(this, id, ...r);
};
global.fetch = async (url, op = {}) => {
    llamadas.push({ url, ...op });
    const v = api[url.replace('https://api.culqi.com/v2/', '')];
    if (typeof v === 'number') return { ok: false, status: v, json: async () => ({ object: 'error' }) };
    return v ? { ok: true, status: 200, json: async () => structuredClone(v) }
             : { ok: false, status: 404, json: async () => ({ object: 'error' }) };
};
const { handler } = require('../netlify/functions/culqi-webhook');
const { handler: cobrar } = require('../netlify/functions/culqi-charge');
const { handler: suscribir } = require('../netlify/functions/culqi-subscription');
for (const m of ['log', 'warn', 'error']) console[m] = () => {};

const avisar = async (body, esperado = 200) => {
    const r = await handler({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) });
    assert.equal(r.statusCode, esperado);
};
const cargo = (id, extra) => ({
    object: 'charge', id, amount: 6000, amount_refunded: 0, currency_code: 'PEN', email: 'ana@a.com',
    creation_date: Date.now(), capture: true, outcome: { type: 'venta_exitosa' }, metadata: {}, ...extra,
});
const compra = (id, extra) => cargo(id, { metadata: { plan: 'individual', duration: '1m', email: 'ana@a.com', months: '1' }, ...extra });
const suscripcion = (cargos, extra) => ({
    id: 'sxn_live_1', status: 3, plan: { plan_id: 'pln_live_ind', amount: 6000 },
    periods: cargos.map((c) => ({ charges: { charge_id: c } })), customer: { email: 'ana@a.com' }, ...extra,
});
const avisoSub = (tipo, extra) => ({ type: `subscription.${tipo}`, data: { id: 'sxn_live_1', ...extra } });
const dias = (u) => Math.round((Date.parse(DB.users_v2[u].expirationDate) - Date.now()) / DIA);
const unMes = (d) => assert.ok(d >= 28 && d <= 31, `esperaba un mes y hay ${d} días`);

test.beforeEach(() => { DB = { users_v2: {} }; api = {}; llamadas = []; fallaEscritura = false; });

test('compra pagada: activa los meses comprados', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1');
    await avisar({ type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } });
    unMes(dias('ana'));
    assert.equal(DB.users_v2.ana.maxDevices, 1);
    assert.equal(DB.users_v2.ana.payments.chr_live_1.type, 'onetime');
});

test('data como texto JSON y objeto sin envoltorio también funcionan', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1');
    api['charges/chr_live_2'] = compra('chr_live_2', { metadata: { plan: 'individual', duration: '1m', email: 'beto@a.com' } });
    await avisar({ type: 'charge.creation.succeeded', data: JSON.stringify({ id: 'chr_live_1' }) });
    await avisar({ object: 'charge', id: 'chr_live_2' });
    unMes(dias('ana')); unMes(dias('beto'));
});

test('aviso falsificado: se ignoran su correo, plan y meses', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1');
    await avisar({ type: 'charge.creation.succeeded', data: { id: 'chr_live_1', email: 'intruso@a.com', metadata: { plan: 'profesional', months: '120', maxDevices: '50' } } });
    assert.equal(DB.users_v2.intruso, undefined);
    unMes(dias('ana'));
    assert.equal(DB.users_v2.ana.maxDevices, 1);
});

test('cargo inexistente, rechazado, devuelto o sin plan: no activa', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1', { outcome: { type: 'tarjeta_rechazada' } });
    api['charges/chr_live_2'] = compra('chr_live_2', { amount_refunded: 6000 });
    api['charges/chr_live_3'] = cargo('chr_live_3');
    for (const n of [1, 2, 3, 9]) await avisar({ type: 'charge.creation.succeeded', data: { id: `chr_live_${n}` } });
    assert.deepEqual(DB.users_v2, {});
});

test('avisos repetidos y simultáneos: el cargo cuenta una vez', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1');
    const a = { type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } };
    DB.users_v2.ana = {};
    await Promise.all([avisar(a), avisar(a), avisar(a)]);
    await avisar(a);
    unMes(dias('ana'));
});

test('suscripción sin cobro: ni el alta ni las actualizaciones dan licencia', async () => {
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion([], { status: 1 });
    await avisar(avisoSub('creation.succeeded', { metadata: { email: 'ana@a.com' } }));
    await avisar(avisoSub('update.succeeded', { metadata: { email: 'ana@a.com' } }));
    assert.deepEqual(DB.users_v2, {});
});

test('suscripción pagada: un mes por cobro, aunque se repita el aviso', async () => {
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion(['chr_live_1']);
    api['charges/chr_live_1'] = cargo('chr_live_1');
    for (const t of ['creation.succeeded', 'charge.succeeded', 'charge.succeeded']) await avisar(avisoSub(t));
    unMes(dias('ana'));
    assert.equal(DB.users_v2.ana.subscription.status, 'active');
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion(['chr_live_1', 'chr_live_2']);
    api['charges/chr_live_2'] = cargo('chr_live_2');
    await avisar(avisoSub('charge.succeeded'));
    assert.ok(dias('ana') >= 59 && dias('ana') <= 62);
});

test('plan Profesional: 3 equipos según el plan de Culqi', async () => {
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion(['chr_live_1'], { plan: { plan_id: 'pln_live_pro', amount: 10000 } });
    api['charges/chr_live_1'] = cargo('chr_live_1', { amount: 10000 });
    await avisar(avisoSub('charge.succeeded'));
    assert.equal(DB.users_v2.ana.maxDevices, 3);
});

test('renovación fallida: no extiende; el cobro posterior sí', async () => {
    const fin = en(0.5);
    DB.users_v2.ana = { licenseType: 'Monthly', expirationDate: fin, subscription: { subscriptionId: 'sxn_live_1', status: 'active' } };
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion(['chr_live_2']);
    api['charges/chr_live_2'] = cargo('chr_live_2', { outcome: { type: 'fondos_insuficientes' } });
    await avisar(avisoSub('charge.failed'));
    assert.equal(DB.users_v2.ana.expirationDate, fin);
    assert.equal(DB.users_v2.ana.subscription.status, 'past_due');
    api['charges/chr_live_2'] = cargo('chr_live_2');
    await avisar(avisoSub('charge.succeeded'));
    assert.ok(dias('ana') >= 28);
    assert.equal(DB.users_v2.ana.subscription.status, 'active');
});

test('cargo que solo viene en el aviso: vale si cuadra, no si es ajeno', async () => {
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion([]);
    api['charges/chr_live_1'] = cargo('chr_live_1', { email: 'otro@a.com' });
    api['charges/chr_live_2'] = cargo('chr_live_2', { amount: 100 });
    await avisar(avisoSub('charge.succeeded', { charge_id: 'chr_live_1' }));
    await avisar(avisoSub('charge.succeeded', { charge_id: 'chr_live_2' }));
    assert.deepEqual(DB.users_v2, {});
    api['charges/chr_live_3'] = cargo('chr_live_3');
    await avisar(avisoSub('charge.succeeded', { charge_id: 'chr_live_3' }));
    unMes(dias('ana'));
});

test('cargo antiguo de la suscripción: no revive la licencia', async () => {
    api['recurrent/subscriptions/sxn_live_1'] = suscripcion(['chr_live_1']);
    api['charges/chr_live_1'] = cargo('chr_live_1', { creation_date: Math.floor((Date.now() - 90 * DIA) / 1000) });
    await avisar(avisoSub('charge.succeeded'));
    assert.deepEqual(DB.users_v2, {});
});

test('cancelar conserva los días pagados, exista o no ya en Culqi', async () => {
    for (const existe of [true, false]) {
        const fin = en(20);
        DB.users_v2.ana = { isActive: true, licenseType: 'Monthly', expirationDate: fin, subscription: { subscriptionId: 'sxn_live_1', status: 'active' } };
        api = existe ? { 'recurrent/subscriptions/sxn_live_1': suscripcion([], { status: 4 }) } : {};
        await avisar(avisoSub('cancel.succeeded', { metadata: { email: 'ana@a.com' } }));
        assert.equal(DB.users_v2.ana.isActive, true);
        assert.equal(DB.users_v2.ana.expirationDate, fin);
        assert.equal(DB.users_v2.ana.subscription.status, 'canceled');
    }
});

test('devolución total: deshace ese pago y conserva lo anterior', async () => {
    const previo = en(10);
    DB.users_v2.ana = { licenseType: 'Monthly', expirationDate: previo };
    api['charges/chr_live_1'] = compra('chr_live_1');
    await avisar({ type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } });
    assert.ok(dias('ana') >= 38);
    api['refunds/ref_live_1'] = { id: 'ref_live_1', charge_id: 'chr_live_1' };
    const refund = { type: 'refund.creation.succeeded', data: { id: 'ref_live_1', charge_id: 'chr_live_1' } };
    api['charges/chr_live_1'].amount_refunded = 1000; // parcial
    await avisar(refund);
    assert.ok(dias('ana') >= 38);
    api['charges/chr_live_1'].amount_refunded = 6000;
    await avisar(refund); await avisar(refund);
    assert.equal(DB.users_v2.ana.expirationDate, previo);
    await avisar({ type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } });
    assert.equal(DB.users_v2.ana.expirationDate, previo);
});

test('cambiar el correo o borrar la cuenta no permite reutilizar un cargo', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1');
    const a = { type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } };
    await avisar(a);
    DB.users_v2.otra = DB.users_v2.ana; delete DB.users_v2.ana; // correo cambiado
    await avisar(a);
    assert.equal(DB.users_v2.ana, undefined);
    unMes(dias('otra'));
});

test('pago único antiguo: no activa', async () => {
    api['charges/chr_live_1'] = compra('chr_live_1', { creation_date: Date.now() - 90 * DIA });
    await avisar({ type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } });
    assert.deepEqual(DB.users_v2, {});
});

test('devolver un pago que no es el último resta solo su tiempo', async () => {
    for (const n of [1, 2]) {
        api[`charges/chr_live_${n}`] = compra(`chr_live_${n}`);
        await avisar({ type: 'charge.creation.succeeded', data: { id: `chr_live_${n}` } });
    }
    api['refunds/ref_live_1'] = { id: 'ref_live_1', charge_id: 'chr_live_1' };
    api['charges/chr_live_1'].amount_refunded = 6000;
    const refund = { type: 'refund.creation.succeeded', data: { id: 'ref_live_1' } };
    await Promise.all([avisar(refund), avisar(refund)]);
    unMes(dias('ana'));
});

test('fallo temporal de Culqi o Firebase: 500 y el reintento sí activa', async () => {
    const a = { type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } };
    api['charges/chr_live_1'] = 503;
    await avisar(a, 500);
    api['charges/chr_live_1'] = compra('chr_live_1');
    fallaEscritura = true;
    await avisar(a, 500);
    fallaEscritura = false;
    await avisar(a);
    unMes(dias('ana'));
});

test('la prueba gratuita no suma días al pago', async () => {
    DB.users_v2.ana = { licenseType: 'Trial', expirationDate: en(12) };
    api['charges/chr_live_1'] = compra('chr_live_1');
    await avisar({ type: 'charge.creation.succeeded', data: { id: 'chr_live_1' } });
    unMes(dias('ana'));
});

test('el plan de prueba de S/5 no se vende al público', async () => {
    const r = await cobrar({ httpMethod: 'POST', headers: { origin: 'https://bimsaddin.com' }, body: JSON.stringify({ token_id: 't', email: 'a@a.com', plan: 'test', duration: 'test' }) });
    assert.equal(r.statusCode, 400);
    assert.equal(llamadas.length, 0);
});

test('alta de suscripción: ruta y términos que exige Culqi; nunca un cliente ajeno', async () => {
    const alta = () => suscribir({ httpMethod: 'POST', headers: {}, body: JSON.stringify({ token_id: 't', email: 'ana@a.com', plan: 'individual' }) });
    api = { customers: { id: 'cus_1' }, cards: { id: 'crd_1' }, 'recurrent/subscriptions/create': { id: 'sxn_live_1' } };
    assert.equal((await alta()).statusCode, 200);
    assert.equal(JSON.parse(llamadas.at(-1).body).tyc, true);
    api.customers = { object: 'error', code: 'customer_duplicated' };
    api['customers?email=ana%40a.com'] = { data: [{ id: 'cus_ajeno', email: 'otro@a.com' }] };
    assert.equal((await alta()).statusCode, 400);
});
