// Registro desde el plugin (verify-otp) y desde la web (create-trial-license):
// idioma, país, origen y bienvenida. Firebase y Resend simulados: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');

Object.assign(process.env, { FIREBASE_PROJECT_ID: 'demo', RESEND_API_KEY: 'falsa' });

let DB, correos, resendCae;
const leer = (r) => r.split('/').reduce((o, k) => o?.[k], DB) ?? null;
function escribir(r, v) {
    const p = r.split('/'), fin = p.pop();
    let o = DB; for (const k of p) o = o[k] ??= {};
    if (v === null) delete o[fin]; else o[fin] = structuredClone(v);
}
// El valor es el del momento de leer, no el de cuando se mira: así se ven las carreras.
const snap = (r) => { const v = structuredClone(leer(r)); return { val: () => v, exists: () => v !== null }; };
const fakeDb = { ref: (r = '') => ({
    once:   async () => snap(r),
    get:    async () => snap(r),
    set:    async (v) => escribir(r, v),
    remove: async () => escribir(r, null),
    push:   async (v) => escribir(`${r}/x`, v),
    update: async (c) => { for (const [k, v] of Object.entries(c)) escribir(r ? `${r}/${k}` : k, v); },
    // Como el SDK: la primera pasada puede ver null, y espera turno entre medias.
    transaction: async (f) => { f(null); await null; const v = f(structuredClone(leer(r))); if (v !== undefined) escribir(r, v); return { committed: v !== undefined, snapshot: snap(r) }; },
}) };
const fakeAuth = {
    getUserByEmail:    async () => { throw Object.assign(new Error('no'), { code: 'auth/user-not-found' }); },
    createUser:        async () => ({ uid: 'u1' }),
    createCustomToken: async () => 'token',
    deleteUser:        async () => {},
};
const original = Module._load;
Module._load = function (id, ...r) {
    if (id === 'firebase-admin') return { apps: [1], database: () => fakeDb, auth: () => fakeAuth };
    return original.call(this, id, ...r);
};
global.fetch = async (url, op) => {
    if (resendCae) throw new Error('sin red');
    correos.push(JSON.parse(op.body));
    return { ok: true, status: 200, json: async () => ({ id: 'm' }) };
};
const otp   = require('../netlify/functions/verify-otp').handler;
const trial = require('../netlify/functions/create-trial-license').handler;
for (const m of ['log', 'warn', 'error']) console[m] = () => {};

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const geo = (cc) => Buffer.from(JSON.stringify({ country: { code: cc } })).toString('base64');
const cabeceras = (cc) => ({ origin: 'https://bimsaddin.com', 'x-nf-client-connection-ip': '1.2.3.4', ...(cc && { 'x-nf-geo': geo(cc) }) });
const rutaCodigo = (email) => `otp_codes/${sha(email).slice(0, 24)}`;
const ponerCodigo = (email, x) => escribir(rutaCodigo(email), { codeHash: sha('123456'), expiresAt: Date.now() + 60000, attempts: 0, ...x });
const probar = (email, code, cc) => otp({ httpMethod: 'POST', headers: cabeceras(cc), body: JSON.stringify({ email, code, name: 'Ana Ruiz' }) });
async function entrarConCodigo(email, cc) {
    ponerCodigo(email);
    return probar(email, '123456', cc);
}
const alCliente = (email) => correos.filter((c) => c.to[0] === email);

test.beforeEach(() => { DB = {}; correos = []; resendCae = false; });

test('registro desde el plugin en India: bienvenida en inglés y país guardado', async () => {
    const r = await entrarConCodigo('raj@empresa.in', 'IN');
    assert.equal(r.statusCode, 200);
    const meta = DB.users_v2.u1.trialMeta;
    assert.equal(meta.country, 'IN');
    assert.equal(meta.lang, 'en');
    assert.equal(meta.source, 'plugin');
    assert.ok(meta.nurture.welcome);
    assert.match(alCliente('raj@empresa.in')[0].subject, /Your BIMS trial is active/);
});

test('registro desde el plugin en Perú: bienvenida en español', async () => {
    await entrarConCodigo('ana@gmail.com', 'PE');
    assert.equal(DB.users_v2.u1.trialMeta.lang, 'es');
    assert.match(alCliente('ana@gmail.com')[0].subject, /Tu prueba de BIMS está activa/);
});

test('sin país o con el correo caído, el registro funciona igual', async () => {
    resendCae = true;
    const r = await entrarConCodigo('ana@gmail.com', '');
    assert.equal(r.statusCode, 200);
    assert.equal(DB.users_v2.u1.trialMeta.country, undefined);
    assert.equal(DB.users_v2.u1.trialMeta.nurture, undefined);
});

test('registro web: guarda el origen limpio', async () => {
    const r = await trial({ httpMethod: 'POST', headers: cabeceras('CO'), body: JSON.stringify({
        email: 'ana.ruiz@gmail.com', name: 'Ana', password: 'Clave-Segura-2026', lang: 'es', country: 'CO',
        origen: { s: 'linkedin', m: 'post', c: '<script>x', r: 'www.google.com', p: '/encofrado-en-revit/' },
    }) });
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(DB.users_v2.u1.trialMeta.origen, {
        source: 'linkedin', medium: 'post', campaign: 'scriptx', referrer: 'www.google.com', landing: '/encofrado-en-revit/',
    });
});

test('código de acceso: 40 intentos a la vez cuentan como 40, no como uno', async () => {
    ponerCodigo('ana@gmail.com');
    const r = await Promise.all(Array.from({ length: 40 }, (_, i) => probar('ana@gmail.com', String(200000 + i))));
    assert.equal(r.filter((x) => x.statusCode === 401).length, 5);
    assert.equal((await probar('ana@gmail.com', '123456')).statusCode, 400);   // invalidado, aunque sea el bueno
});

test('código de acceso: el mismo código a la vez entra una sola vez', async () => {
    ponerCodigo('ana@gmail.com');
    const r = await Promise.all([1, 2, 3].map(() => probar('ana@gmail.com', '123456')));
    assert.deepEqual(r.map((x) => x.statusCode).sort(), [200, 400, 400]);
});

test('código de acceso: equivocarse 4 veces no impide entrar; caducado o sin pedir, sí', async () => {
    ponerCodigo('ana@gmail.com');
    for (let i = 0; i < 4; i++) {
        const r = await probar('ana@gmail.com', '000000');
        assert.equal(r.statusCode, 401);
        assert.match(JSON.parse(r.body).error, /Código incorrecto/);
    }
    const bien = await probar('ana@gmail.com', '123456');
    assert.equal(bien.statusCode, 200);
    assert.equal(JSON.parse(bien.body).customToken ?? JSON.parse(bien.body).token, 'token');
    assert.equal(leer(rutaCodigo('ana@gmail.com')), null);
    ponerCodigo('ana@gmail.com', { expiresAt: Date.now() - 1 });
    assert.match(JSON.parse((await probar('ana@gmail.com', '123456')).body).error, /caducó/);
    assert.match(JSON.parse((await probar('luis@gmail.com', '123456')).body).error, /No hay un código activo/);
});
