// Cuenta web (cuenta.js) y puerta del servidor de cálculo (calculo.js).
// Firebase, Resend y el servidor privado, simulados: npm test
const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');

Object.assign(process.env, {
    FIREBASE_PROJECT_ID: 'demo', FIREBASE_API_KEY: 'publica', RESEND_API_KEY: 'falsa',
    CALCULO_URL: 'https://calculo.test/', CALCULO_SECRETO: 'secreto-de-prueba-con-mas-de-32-caracteres',
});

let DB, correos, peticiones, servidor;
const leer = (r) => r.split('/').reduce((o, k) => o?.[k], DB) ?? null;
function escribir(r, v) {
    const p = r.split('/'), fin = p.pop();
    let o = DB; for (const k of p) o = o[k] ??= {};
    if (v === null) delete o[fin]; else o[fin] = structuredClone(v);
}
// El valor es el del momento de leer, no el de cuando se mira: así se ven las carreras.
const snap = (r) => { const v = structuredClone(leer(r)); return { val: () => v, exists: () => v !== null }; };
const fakeDb = { ref: (r) => ({
    once:   async () => snap(r),
    set:    async (v) => escribir(r, v),
    remove: async () => escribir(r, null),
    update: async (c) => { for (const [k, v] of Object.entries(c)) escribir(`${r}/${k}`, v); },
    // Como el SDK: la primera pasada puede ver null, y espera turno entre medias.
    transaction: async (f) => { if (f(null) === undefined) return { committed: false }; await null; const v = f(snap(r).val()); if (v !== undefined) escribir(r, v); return { committed: v !== undefined, snapshot: snap(r) }; },
}) };
const fakeAuth = {
    getUserByEmail: async (e) => {
        if (e === 'ana@obra.pe') return { uid: 'u1' };
        if (e === 'bloqueada@obra.pe') return { uid: 'u2', disabled: true };
        throw Object.assign(new Error('no'), { code: 'auth/user-not-found' });
    },
    getUser: async () => ({ email: 'ana@obra.pe' }),
    verifyIdToken: async (t) => ({ email: t === 'de-admin' ? 'jefe@bims.test' : 'ana@obra.pe' }),
    deleteUser: async () => {},
    createCustomToken:   async (uid) => `custom-${uid}`,
    createSessionCookie: async (id) => `cookie-${id}`,
    verifySessionCookie: async (c, revocada) => {
        assert.equal(revocada, true);
        if (c === 'sin-red') throw Object.assign(new Error('ECONNRESET'), { code: 'app/network-error' });
        if (c !== 'cookie-id-u1') throw Object.assign(new Error('no vale'), { code: 'auth/argument-error' });
        return { uid: 'u1' };
    },
};
const original = Module._load;
Module._load = function (id, ...r) {
    if (id === 'firebase-admin') return { apps: [1], database: () => fakeDb, auth: () => fakeAuth };
    return original.call(this, id, ...r);
};
global.fetch = async (url, op) => {
    if (url.startsWith('https://api.resend.com')) { correos.push(JSON.parse(op.body)); return { ok: true, json: async () => ({}) }; }
    if (url.includes('signInWithCustomToken')) return { ok: true, json: async () => ({ idToken: JSON.parse(op.body).token.replace('custom', 'id') }) };
    peticiones.push({ url, ...op });
    return servidor();
};
const { handler: cuenta } = require('../netlify/functions/cuenta');
const { handler: calculo, firmar } = require('../netlify/functions/calculo');
const { handler: enviar } = require('../netlify/functions/send-otp');
for (const m of ['log', 'warn', 'error']) console[m] = () => {};

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SESION = '__Host-bims_sesion=cookie-id-u1';
async function llamar(f, cuerpo, { cookie = SESION, origin = 'https://bimsaddin.com' } = {}) {
    const r = await f({ httpMethod: 'POST', headers: { origin, ...(cookie && { cookie }) }, body: JSON.stringify(cuerpo) });
    return { ...r, json: JSON.parse(r.body) };
}
const en = (dias) => new Date(Date.now() + dias * 86400e3).toISOString();
const HW = 'a'.repeat(64);
const codigo = (email) => escribir(`otp_codes/${sha(email).slice(0, 24)}`, { codeHash: sha('123456'), expiresAt: Date.now() + 6e4, attempts: 0 });

test.beforeEach(() => {
    correos = []; peticiones = [];
    DB = { users_v2: { u1: {
        email: 'ana@obra.pe', licenseType: 'Annual', isActive: true, expirationDate: en(100), maxActivations: 1,
        activations: { [HW]: { machineName: 'PC-<b>ANA</b>', lastSeen: en(-1), machineInfo: 'serie 123' } },
        payments: {
            a: { gateway: 'culqi', plan: 'individual', amount: 59600, currency: 'PEN', date: en(-200), comprobante: { tipo: 'factura', docNumero: '20100070970' } },
            b: { gateway: 'culqi', plan: 'individual', amount: 6000, currency: 'PEN', date: en(-10) },
        },
    } } };
    servidor = () => ({ ok: true, status: 200, json: async () => ({ planes: [{ barras: 7, diametros: [{ patrones: [1, 2, 3, 4] }] }] }) });
});

// ── Entrar y salir ───────────────────────────────────────────────────────────
test('entrar con un código correcto abre una cookie que la página no puede leer', async () => {
    codigo('ana@obra.pe');
    const r = await llamar(cuenta, { accion: 'entrar', email: ' Ana@obra.pe ', code: '123456' }, { cookie: '' });
    assert.equal(r.statusCode, 200);
    const c = r.headers['Set-Cookie'];
    assert.match(c, /^__Host-bims_sesion=cookie-id-u1; /);
    for (const a of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(c.includes(a), a);
    assert.equal(r.body.includes('cookie-id'), false);
    // El código no sirve dos veces.
    assert.equal((await llamar(cuenta, { accion: 'entrar', email: 'ana@obra.pe', code: '123456' })).json.error, 'sin_codigo');
});

test('un código malo no entra, y al quinto fallo se anula', async () => {
    codigo('ana@obra.pe');
    for (let i = 0; i < 5; i++) assert.equal((await llamar(cuenta, { accion: 'entrar', email: 'ana@obra.pe', code: '000000' })).json.error, 'incorrecto');
    assert.equal((await llamar(cuenta, { accion: 'entrar', email: 'ana@obra.pe', code: '123456' })).json.error, 'intentos');
});

test('probar muchos códigos a la vez no da más de cinco intentos', async () => {
    codigo('ana@obra.pe');
    const malos = await Promise.all(Array.from({ length: 40 }, (_, i) =>
        llamar(cuenta, { accion: 'entrar', email: 'ana@obra.pe', code: String(200000 + i) })));
    assert.equal(malos.filter((r) => r.json.error === 'incorrecto').length, 5);
    assert.equal((await llamar(cuenta, { accion: 'entrar', email: 'ana@obra.pe', code: '123456' })).json.error, 'sin_codigo');
});

test('el mismo código, enviado dos veces a la vez, abre una sola sesión', async () => {
    codigo('ana@obra.pe');
    const r = await Promise.all([1, 2].map(() => llamar(cuenta, { accion: 'entrar', email: 'ana@obra.pe', code: '123456' })));
    assert.deepEqual(r.map((x) => x.statusCode).sort(), [200, 400]);
});

test('una cuenta bloqueada recibe un aviso claro, no un error interno', async () => {
    codigo('bloqueada@obra.pe');
    const r = await llamar(cuenta, { accion: 'entrar', email: 'bloqueada@obra.pe', code: '123456' });
    assert.deepEqual([r.statusCode, r.json.error, r.headers['Set-Cookie']], [403, 'cuenta_bloqueada', undefined]);
});

test('si Firebase no responde no se cierra la sesión del cliente', async () => {
    const r = await llamar(cuenta, { accion: 'ver' }, { cookie: '__Host-bims_sesion=sin-red' });
    assert.deepEqual([r.statusCode, r.json.error, r.headers['Set-Cookie']], [500, 'interno', undefined]);
    assert.equal((await pedir({ cookie: '__Host-bims_sesion=sin-red' })).statusCode, 500);
    assert.equal(peticiones.length, 0);
});

test('un correo sin cuenta no crea nada', async () => {
    codigo('nuevo@obra.pe');
    const r = await llamar(cuenta, { accion: 'entrar', email: 'nuevo@obra.pe', code: '123456' });
    assert.equal(r.statusCode, 404);
    assert.equal(r.json.error, 'sin_cuenta');
    assert.equal(r.headers['Set-Cookie'], undefined);
    assert.deepEqual(Object.keys(DB.users_v2), ['u1']);
});

test('sin sesión, con una falsa o desde otra web no se ve nada', async () => {
    for (const cookie of ['', '__Host-bims_sesion=otra', 'x__Host-bims_sesion=cookie-id-u1'])
        assert.equal((await llamar(cuenta, { accion: 'ver' }, { cookie })).statusCode, 401, cookie);
    for (const origin of ['https://malo.com', '', 'https://bimsaddin.com.malo.com'])
        assert.equal((await llamar(cuenta, { accion: 'ver' }, { origin })).statusCode, 403, origin);
});

test('salir borra la cookie', async () => {
    assert.match((await llamar(cuenta, { accion: 'salir' })).headers['Set-Cookie'], /Max-Age=0/);
});

test('el código llega en inglés a la cuenta en inglés; el plugin sigue en español', async () => {
    await llamar(enviar, { email: 'ana@obra.pe', lang: 'en' });
    await llamar(enviar, { email: 'ana@obra.pe' });
    assert.match(correos[0].subject, /^Your BIMS code: \d{6}$/);
    assert.match(correos[1].subject, /^Tu código de BIMS: \d{6}$/);
    assert.match(correos[1].html, /Tu código para entrar/);
});

// ── Ver ──────────────────────────────────────────────────────────────────────
test('ver enseña licencia, equipos y pagos, sin identificadores internos', async () => {
    const { json, body } = await llamar(cuenta, { accion: 'ver' });
    assert.equal(json.licencia.estado, 'activa');
    assert.equal(json.licencia.plan, 'individual');
    assert.deepEqual(json.pagos.map((p) => p.importe), [60, 596]);
    assert.equal(json.pagos[1].comprobante, 'factura');
    for (const oculto of [HW, 'serie 123', '20100070970', '"u1"']) assert.equal(body.includes(oculto), false, oculto);
});

test('estado de la licencia: prueba, vencida, desactivada, antigua y Empresa', async () => {
    const con = async (c) => { DB.users_v2.u1 = { email: 'ana@obra.pe', ...c }; return (await llamar(cuenta, { accion: 'ver' })).json.licencia; };
    assert.equal((await con({ licenseType: 'Trial', isActive: true, expirationDate: en(3) })).plan, 'prueba');
    assert.equal((await con({ licenseType: 'Monthly', isActive: true, expirationDate: en(-1) })).estado, 'vencida');
    assert.equal((await con({ licenseType: 'Monthly', isActive: false, expirationDate: en(9) })).estado, 'desactivada');
    assert.equal((await con({ LicenseType: 'Annual', IsActive: false, MaxDevices: 3 })).estado, 'desactivada');
    assert.equal((await con({ licenseType: 'Annual', isActive: true, expirationDate: en(9), maxActivations: 10 })).plan, 'empresa');
    assert.equal((await con({})).estado, 'sin_licencia');
});

test('licencias hechas a mano en el panel: se cuentan y se nombran como en el plugin', async () => {
    const con = async (c) => { DB.users_v2.u1 = { email: 'ana@obra.pe', isActive: true, ...c }; return (await llamar(cuenta, { accion: 'ver' })).json; };
    // El panel ofrece 2 equipos por defecto, que no son ningún plan de la web.
    const dos = (await con({ licenseType: 'Annual', expirationDate: en(9), maxActivations: 2 })).licencia;
    assert.deepEqual([dos.plan, dos.tipo, dos.equipos], [null, 'Annual', 2]);
    // Sin el dato, LicenseInfo.cs permite 2.
    assert.equal((await con({ licenseType: 'Annual', expirationDate: en(9) })).licencia.equipos, 2);
    // Vitalicia: el panel le pone 100 años.
    const v = (await con({ licenseType: 'Lifetime', expirationDate: en(36500), maxActivations: 1 })).licencia;
    assert.deepEqual([v.estado, v.vence, v.tipo], ['activa', null, 'Lifetime']);
    assert.equal((await con({ licenseType: 'Annual', expirationDate: en(9), accountType: 'corporate' })).corporativa, true);
});

test('perfil: se limpia, se guarda y se devuelve', async () => {
    const { json } = await llamar(cuenta, { accion: 'perfil', nombre: '  Ana <i>Ruiz</i>\n', empresa: 'x'.repeat(500) });
    assert.equal(json.perfil.nombre, 'Ana i Ruiz /i');
    assert.equal(json.perfil.empresa.length, 120);
    assert.equal(DB.users_v2.u1.licenseType, 'Annual');
});

// ── Liberar equipos ──────────────────────────────────────────────────────────
test('liberar quita solo ese equipo y tiene un límite cada 30 días', async () => {
    const id = (await llamar(cuenta, { accion: 'ver' })).json.equipos[0].id;
    DB.users_v2.u1.activations.otro = { machineName: 'PC-2' };
    const r = await llamar(cuenta, { accion: 'liberar', equipo: id });
    assert.deepEqual(r.json.equipos.map((e) => e.nombre), ['PC-2']);
    assert.equal((await llamar(cuenta, { accion: 'liberar', equipo: id })).statusCode, 404);

    DB.cuenta_liberaciones.u1 = [Date.now(), Date.now(), Date.now()];
    DB.users_v2.u1.activations[HW] = {};
    assert.equal((await llamar(cuenta, { accion: 'liberar', equipo: id })).json.error, 'limite_liberar');
    assert.ok(DB.users_v2.u1.activations[HW]);
    DB.cuenta_liberaciones.u1 = Array(3).fill(Date.now() - 31 * 86400e3);
    assert.equal((await llamar(cuenta, { accion: 'liberar', equipo: id })).statusCode, 200);
});

// ── Cálculo ──────────────────────────────────────────────────────────────────
const pedir = (op) => llamar(calculo, { tipo: 'despiece', datos: { piezas: [] } }, op);

// La misma comprobación está en ServidorTests.cs: si una parte cambia, falla la otra.
test('la firma coincide con la que espera el servidor', () => {
    assert.equal(firmar('secreto-de-prueba-con-mas-de-32-caracteres', '1700000000', '/v1/despiece', '{"a":"ñ"}'),
        'ca6e688bcedaece6f2b227abcbffd8c8a2e95be9f697faa68ea85a0dd18835af');
});

test('con licencia de pago llega el resultado completo, y la petición va firmada', async () => {
    const r = await pedir();
    assert.equal(r.json.completo, true);
    assert.equal(r.json.planes[0].diametros[0].patrones.length, 4);
    const p = peticiones[0];
    assert.equal(p.url, 'https://calculo.test/v1/despiece');
    assert.equal(p.headers['X-Bims-Firma'], firmar(process.env.CALCULO_SECRETO, p.headers['X-Bims-Fecha'], '/v1/despiece', p.body));
    assert.equal(r.body.includes('calculo.test'), false);
});

test('en prueba o con la licencia vencida llega una muestra, 5 veces al día', async () => {
    DB.users_v2.u1.licenseType = 'Trial';
    const r = await pedir();
    assert.equal(r.json.completo, false);
    assert.equal(r.json.planes[0].barras, 7);
    assert.deepEqual(r.json.planes[0].diametros[0], { patrones: [1, 2], patronesTotal: 4 });
    for (let i = 0; i < 4; i++) assert.equal((await pedir()).statusCode, 200);
    assert.equal((await pedir()).json.error, 'limite_dia');
    assert.equal(peticiones.length, 5);

    DB.calculo_uso.u1.dia = '2020-01-01';
    DB.users_v2.u1.licenseType = 'Monthly'; DB.users_v2.u1.expirationDate = en(-1);
    assert.equal((await pedir()).json.completo, false);
});

test('la cuenta y cada cálculo dicen cuántos quedan hoy', async () => {
    const cupo = async () => (await llamar(cuenta, { accion: 'ver' })).json.cupo;
    assert.deepEqual(await cupo(), { limite: 200, quedan: 200 });
    DB.users_v2.u1.licenseType = 'Trial';
    assert.deepEqual((await pedir()).json.cupo, { limite: 5, quedan: 4 });
    assert.deepEqual(await cupo(), { limite: 5, quedan: 4 });
    DB.calculo_uso.u1.dia = '2020-01-01';
    assert.deepEqual(await cupo(), { limite: 5, quedan: 5 });
});

test('pedir muchos cálculos a la vez no pasa del cupo', async () => {
    DB.users_v2.u1.licenseType = 'Trial';
    const r = await Promise.all(Array.from({ length: 12 }, () => pedir()));
    assert.equal(r.filter((x) => x.statusCode === 200).length, 5);
    assert.equal(peticiones.length, 5);
});

test('un modelo por trozos gasta un solo cálculo, y los trozos no son un atajo', async () => {
    servidor = () => ({ ok: true, status: 200, json: async () => ({ elementos: [], panos: [] }) });
    DB.users_v2.u1.licenseType = 'Trial';
    const con = (sigue, tipo = 'encofrado') => llamar(calculo, { tipo, datos: { elementos: [] }, sigue });
    // Sin un cálculo previo al que seguir, cuenta como uno nuevo.
    assert.deepEqual((await con(true)).json.cupo, { limite: 5, quedan: 4 });
    for (let i = 0; i < 19; i++) assert.deepEqual((await con(true)).json.cupo, { limite: 5, quedan: 4 });
    assert.deepEqual((await con(true)).json.cupo, { limite: 5, quedan: 3 });   // el 21.º ya es otro cálculo
    // Un trozo que falla se devuelve.
    const antes = structuredClone(DB.calculo_uso.u1);
    servidor = () => ({ ok: false, status: 422, json: async () => ({ error: 'modelo_grande' }) });
    assert.equal((await con(true)).json.error, 'modelo_grande');
    assert.deepEqual(DB.calculo_uso.u1, { trozos: 0, ...antes, fallos: 1 });
    servidor = () => ({ ok: true, status: 200, json: async () => ({ planes: [] }) });
    await con(true, 'despiece');   // solo vale para el encofrado
    assert.equal(DB.calculo_uso.u1.n, 3);
    // Sin cálculos que gastar tampoco hay trozos infinitos.
    DB.calculo_uso.u1 = { ...DB.calculo_uso.u1, n: 5, trozos: 95 };
    assert.equal((await con(true)).json.error, 'limite_dia');
});

test('si el servidor falla no se gasta el cupo ni se filtran detalles', async () => {
    servidor = () => { throw new Error('ECONNREFUSED 10.0.0.1'); };
    const r = await pedir();
    assert.equal(r.statusCode, 502);
    assert.equal(r.body, '{"error":"servidor"}');
    servidor = () => ({ ok: false, status: 401, json: async () => ({ error: 'firma_invalida' }) });
    assert.equal((await pedir()).body, '{"error":"servidor"}');
    servidor = () => ({ ok: false, status: 422, json: async () => ({ error: 'longitud_invalida', fila: 3 }) });
    assert.deepEqual((await pedir()).json, { error: 'longitud_invalida', fila: 3 });
    assert.equal(DB.calculo_uso.u1.n, 0);
});

test('los cálculos que fallan no gastan, pero no se puede ocupar el servidor con ellos todo el día', async () => {
    DB.users_v2.u1.licenseType = 'Trial';
    servidor = () => ({ ok: false, status: 422, json: async () => ({ error: 'modelo_grande' }) });
    const fallar = async () => (await llamar(calculo, { tipo: 'encofrado', datos: { elementos: [] } })).json.error;
    for (let i = 0; i < 60; i++) assert.equal(await fallar(), 'modelo_grande');
    assert.equal(DB.calculo_uso.u1.n, 0);
    for (let i = 0; i < 5; i++) assert.equal(await fallar(), 'modelo_grande');
    assert.equal(await fallar(), 'limite_dia');
    assert.equal(peticiones.length, 65);
    DB.calculo_uso.u1.dia = '2020-01-01';   // mañana empieza de cero
    assert.equal(await fallar(), 'modelo_grande');
    assert.deepEqual([DB.calculo_uso.u1.n, DB.calculo_uso.u1.fallos], [0, 1]);
});

test('encofrado: en prueba no llega la medida de cada elemento, y admite modelos grandes', async () => {
    servidor = () => ({ ok: true, status: 200, json: async () => ({ areaM2: 10.1, elementos: [{ costadosM2: 3.45 }], panos: [{ e: 0 }] }) });
    const con = (relleno = '') => llamar(calculo, { tipo: 'encofrado', datos: { elementos: [], relleno } });
    assert.deepEqual((await con()).json, { completo: true, cupo: { limite: 200, quedan: 199 }, areaM2: 10.1, elementos: [{ costadosM2: 3.45 }], panos: [{ e: 0 }] });
    DB.users_v2.u1.licenseType = 'Trial';
    assert.deepEqual((await con()).json, { completo: false, cupo: { limite: 5, quedan: 3 }, areaM2: 10.1, elementos: null, panos: [{ e: 0 }] });
    assert.equal(DB.calculo_uso.u1.n, 2);
    assert.equal((await con('x'.repeat(5_500_000))).statusCode, 200);
    const r = await con('x'.repeat(5_800_000));
    assert.deepEqual([r.statusCode, r.json.error], [413, 'modelo_grande']);
    // El resto de herramientas sigue con su límite de 1 MB.
    const d = await llamar(calculo, { tipo: 'despiece', datos: { piezas: 'x'.repeat(1_100_000) } });
    assert.deepEqual([d.statusCode, d.json.error], [413, 'demasiadas_filas']);
    assert.equal(peticiones.length, 3);
    // Tampoco cabe una respuesta de más de 6 MB: se dice a tiempo, sin gastar cupo, y la web parte el modelo.
    const antes = DB.calculo_uso.u1.n;
    servidor = () => ({ ok: true, status: 200, json: async () => ({ panos: ['ñ'.repeat(3_000_000)] }) });
    const g = await con();
    assert.deepEqual([g.statusCode, g.json.error, DB.calculo_uso.u1.n], [413, 'modelo_grande', antes]);
    // Netlify cuenta la respuesta con el cuerpo ya metido en otro JSON: 5 MB casi todo comillas no caben.
    servidor = () => ({ ok: true, status: 200, json: async () => ({ panos: Array(1_200_000).fill('') }) });
    assert.equal((await con()).json.error, 'modelo_grande');
});

test('un dato con formato imposible es un dato malo, no un servidor caído, y no gasta', async () => {
    servidor = () => ({ ok: false, status: 400, json: async () => ({ error: 'json_invalido' }) });
    const r = await llamar(calculo, { tipo: 'despiece', datos: { piezas: 'x' } });
    assert.deepEqual([r.statusCode, r.json.error, DB.calculo_uso.u1.n], [400, 'datos', 0]);
});

test('presupuesto: el resumen es para todos y el Excel, solo con licencia de pago', async () => {
    const con = (tipo) => llamar(calculo, { tipo, datos: { pais: 'PE' } });
    servidor = () => ({ ok: true, status: 200, json: async () => ({ total: 9812.24 }) });
    DB.users_v2.u1.licenseType = 'Trial';
    assert.deepEqual((await con('presupuesto')).json, { completo: false, cupo: { limite: 5, quedan: 4 }, total: 9812.24 });
    assert.equal(DB.calculo_uso.u1.n, 1);
    const excel = await con('presupuesto_excel');
    assert.deepEqual([excel.statusCode, excel.json.error], [403, 'licencia']);
    // El catálogo solo rellena el formulario: no gasta cupo, pero pide sesión.
    await con('presupuesto_catalogo');
    assert.equal(DB.calculo_uso.u1.n, 1);
    assert.equal((await llamar(calculo, { tipo: 'presupuesto_catalogo', datos: {} }, { cookie: '' })).statusCode, 401);
    assert.deepEqual(peticiones.map((p) => new URL(p.url).pathname), ['/v1/presupuesto', '/v1/presupuesto/catalogo']);

    DB.users_v2.u1.licenseType = 'Annual';
    servidor = () => ({ ok: true, status: 200, json: async () => ({ archivo: 'UEs=' }) });
    assert.equal((await con('presupuesto_excel')).json.archivo, 'UEs=');
    assert.equal(peticiones.at(-1).url, 'https://calculo.test/v1/presupuesto/excel');
});

test('sin sesión, sin servidor o con un tipo desconocido no se calcula', async () => {
    assert.equal((await pedir({ cookie: '' })).statusCode, 401);
    assert.equal((await pedir({ origin: 'https://malo.com' })).statusCode, 403);
    for (const tipo of ['otro', 'toString', '__proto__', undefined])
        assert.equal((await llamar(calculo, { tipo, datos: {} })).statusCode, 400, String(tipo));
    const url = process.env.CALCULO_URL; delete process.env.CALCULO_URL;
    assert.equal((await pedir()).json.error, 'no_disponible');
    process.env.CALCULO_URL = url;
    assert.equal(peticiones.length, 0);
});

test('borrar una cuenta desde el panel no deja rastro de la cuenta web', async () => {
    process.env.ADMIN_EMAILS = 'jefe@bims.test';
    const { handler: borrar } = require('../netlify/functions/admin-delete-user');
    DB = { users_v2: { u1: { email: 'ana@obra.pe' }, u9: { email: 'otra@obra.pe' } }, calculo_uso: { u1: { dia: 'x', n: 3 }, u9: { dia: 'x', n: 1 } }, cuenta_liberaciones: { u1: { mes: 'x', n: 1 } } };
    const ajeno = await borrar({ httpMethod: 'POST', headers: {}, body: JSON.stringify({ uid: 'u1', adminToken: 'de-ana' }) });
    assert.equal(ajeno.statusCode, 403);
    assert.ok(DB.users_v2.u1);
    const r = await borrar({ httpMethod: 'POST', headers: {}, body: JSON.stringify({ uid: 'u1', adminToken: 'de-admin' }) });
    assert.equal(r.statusCode, 200);
    assert.ok(!JSON.stringify(DB).includes('u1') && !JSON.stringify(DB).includes('ana@'), JSON.stringify(DB));
    assert.deepEqual([DB.users_v2.u9.email, DB.calculo_uso.u9.n], ['otra@obra.pe', 1]);
});

test('si el servidor de cálculo se cae se avisa una vez, y otra cuando vuelve', async (t) => {
    t.mock.method(global, 'setTimeout', (f) => { queueMicrotask(f); });
    const { handler: vigilar } = require('../netlify/functions/vigilar-calculo');
    const bien = () => ({ ok: true, status: 200, json: async () => ({ planes: [{ barras: 1 }] }) });
    const pasa = async (s) => { correos = []; servidor = s; return [(await vigilar()).body, correos.map((c) => `${c.to} ${c.subject}`)]; };

    assert.deepEqual(await pasa(bien), ['ok', []]);
    const caido = () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); };
    assert.deepEqual(await pasa(caido), ['No contesta a tiempo.', ['soporte@bimsaddin.com BIMS: el servidor de cálculo no funciona']]);
    assert.deepEqual((await pasa(caido))[1], []);
    assert.deepEqual(await pasa(bien), ['ok', ['soporte@bimsaddin.com BIMS: el servidor de cálculo ya funciona']]);
    assert.deepEqual((await pasa(bien))[1], []);

    // Un tropiezo suelto no avisa; un secreto distinto o un resultado falso, sí.
    let n = 0;
    assert.deepEqual(await pasa(() => (n++ ? bien() : caido())), ['ok', []]);
    assert.match((await pasa(() => ({ ok: false, status: 401, json: async () => ({}) })))[0], /CALCULO_SECRETO/);
    await pasa(bien);
    assert.match((await pasa(() => ({ ok: true, status: 200, json: async () => ({ planes: [{ barras: 2 }] }) })))[0], /sale mal/);
    await pasa(bien);
    // Los errores de Google son páginas, no JSON: el aviso dice cuál es y qué hacer.
    const pagina = (status) => () => ({ ok: status < 400, status, json: async () => { throw new SyntaxError('<html>'); } });
    for (const [estado, dice] of [[403, /desplegar\.ps1/], [404, /CALCULO_URL/], [429, /error 429/], [200, /no se entiende/]]) {
        assert.match((await pasa(pagina(estado)))[0], dice);
        await pasa(bien);
    }

    const url = process.env.CALCULO_URL; process.env.CALCULO_URL = '';
    assert.deepEqual(await pasa(caido), ['sin configurar', []]);
    process.env.CALCULO_URL = url;
});
