// ── _lib/sesion.js ───────────────────────────────────────────────────────────
// Sesión de la cuenta web: cookie de sesión de Firebase, HttpOnly. El JavaScript
// de la página nunca ve un token, así que un script ajeno no podría llevárselo.
// SameSite=Strict + comprobar el origen impiden que otra web la use.
// ─────────────────────────────────────────────────────────────────────────────
const admin = require('firebase-admin');

if (!admin.apps.length) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId,
            clientEmail: `firebase-adminsdk-fbsvc@${projectId}.iam.gserviceaccount.com`,
            privateKey:  (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
        }),
        databaseURL: `https://${projectId}-default-rtdb.firebaseio.com`,
    });
}
const db   = admin.database();
const auth = admin.auth();

const COOKIE   = '__Host-bims_sesion';
const DIAS     = 7;
const ATRIBUTOS = 'Path=/; Secure; HttpOnly; SameSite=Strict';

const ORIGENES = [
    process.env.SITE_URL || 'https://bimsaddin.com', 'https://bimsaddin.com', 'https://www.bimsaddin.com',
    /^https:\/\/[a-z0-9-]+--bimsapp\.netlify\.app$/, // vistas previas de ramas
];
const origenPermitido = (event) => {
    const o = event.headers.origin || event.headers.Origin || '';
    return ORIGENES.some((p) => (typeof p === 'string' ? p === o : p.test(o)));
};

const responder = (statusCode, cuerpo, cookie) => ({
    statusCode,
    headers: {
        'Content-Type': 'application/json', 'Cache-Control': 'no-store',
        ...(cookie !== undefined && { 'Set-Cookie': cookie }),
    },
    body: JSON.stringify(cuerpo),
});

// Cambia el token de un solo uso por una cookie de sesión.
async function abrirSesion(uid) {
    const r = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.FIREBASE_API_KEY}`,
        {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ token: await auth.createCustomToken(uid), returnSecureToken: true }),
        });
    if (!r.ok) throw new Error(`signInWithCustomToken ${r.status}`);
    const { idToken } = await r.json();
    const expiresIn = DIAS * 86400 * 1000;
    const valor = await auth.createSessionCookie(idToken, { expiresIn });
    return `${COOKIE}=${valor}; Max-Age=${expiresIn / 1000}; ${ATRIBUTOS}`;
}

const cerrarSesion = () => `${COOKIE}=; Max-Age=0; ${ATRIBUTOS}`;

/**
 * uid de quien llama, o null si no hay sesión válida (caducada, revocada o ausente).
 * Si Firebase no responde, lanza: no es lo mismo que una sesión caducada.
 */
async function leerSesion(event) {
    const cabecera = event.headers.cookie || event.headers.Cookie || '';
    const par = cabecera.split(';').map((x) => x.trim()).find((x) => x.startsWith(`${COOKIE}=`));
    if (!par) return null;
    try {
        return (await auth.verifySessionCookie(par.slice(COOKIE.length + 1), true)).uid;
    } catch (e) {
        if (/^auth\/(?!internal-error|network)/.test(e.code)) return null;
        throw e;
    }
}

module.exports = { db, auth, origenPermitido, responder, abrirSesion, cerrarSesion, leerSesion };
