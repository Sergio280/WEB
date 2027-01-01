// Google Ads solo recibe activaciones con gclid y nunca el correo, ni como hash:
// lo promete la política de privacidad. Firebase y la red, simulados: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

Object.assign(process.env, {
    FIREBASE_PROJECT_ID: 'demo',
    GOOGLE_ADS_CLIENT_ID: 'x', GOOGLE_ADS_CLIENT_SECRET: 'x', GOOGLE_ADS_REFRESH_TOKEN: 'x',
    GOOGLE_ADS_DEVELOPER_TOKEN: 'x', GOOGLE_ADS_CUSTOMER_ID: '1', GOOGLE_ADS_CONVERSION_ACTION_ID: '2',
});

const activatedAt = new Date().toISOString();
const usuarios = {
    anuncio:  { email: 'con@ejemplo.com', trialMeta: { gclid: 'CLIC1' }, activations: { hw1: { activatedAt } } },
    organico: { email: 'sin@ejemplo.com', activations: { hw2: { activatedAt } } },
};
let marcas, peticiones;
const db = { ref: (r) => ({
    once: async () => ({ forEach: (f) => { for (const [key, v] of Object.entries(usuarios)) f({ key, val: () => v }); } }),
    update: async (c) => { assert.equal(r, undefined); Object.assign(marcas, c); },
}) };
const admin = { apps: [1], database: () => db };
const cargar = Module._load;
Module._load = function (id, ...resto) { return id === 'firebase-admin' ? admin : cargar.call(this, id, ...resto); };
const { handler } = require('../netlify/functions/report-activations.js');
Module._load = cargar;

test('solo se envía la activación con gclid, sin correo ni hash', async (t) => {
    marcas = {}; peticiones = [];
    t.mock.method(globalThis, 'fetch', async (url, op) => {
        peticiones.push({ url: String(url), body: String(op.body) });
        return { ok: true, status: 200, json: async () => ({ access_token: 't' }) };
    });
    const r = await handler();
    assert.equal(r.statusCode, 200);

    const subida = peticiones.find((p) => p.url.includes('uploadClickConversions'));
    const { conversions } = JSON.parse(subida.body);
    assert.deepEqual(conversions.map((c) => c.gclid), ['CLIC1']);
    assert.doesNotMatch(subida.body, /userIdentifiers|hashedEmail|ejemplo\.com|[0-9a-f]{64}/i);
    assert.ok(marcas['users_v2/anuncio/activations/hw1/adsConversionSent']);
    assert.ok(!Object.keys(marcas).some((k) => k.includes('organico')));
});
