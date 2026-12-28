// ── _lib/culqi-api.js ────────────────────────────────────────────────────────
// Consultas a la API de Culqi para comprobar los avisos (webhooks).
//
// Culqi NO firma los webhooks: cualquiera puede mandar uno. Por eso del aviso
// solo se aprovechan los IDENTIFICADORES, y todo lo demás (correo, plan, meses,
// si se cobró) se lee de la API con nuestra llave secreta.
//
// Rutas según la especificación oficial: https://apidocs.culqi.com/apiculqi.yaml
// ─────────────────────────────────────────────────────────────────────────────

const API = 'https://api.culqi.com/v2';

// Estados de una suscripción (Culqi los devuelve como número).
const SUB_CANCELADA = [4, 'canceled', 'cancelled'];
const SUB_VENCIDA   = [6, 'expired'];

/**
 * Identificadores que aparecen en el aviso, sin repetir. Se buscan en todo el
 * cuerpo porque su forma varía: con o sin envoltorio, y `data` como objeto o
 * como texto JSON. El patrón solo admite letras y números, así que es seguro
 * ponerlos en una URL.
 */
function idsDelAviso(body) {
    const texto = JSON.stringify(body || {});
    const buscar = (prefijo) =>
        [...new Set(texto.match(new RegExp(`\\b${prefijo}_(?:live|test)_[A-Za-z0-9]+`, 'g')) || [])].slice(0, 5);
    return { suscripciones: buscar('sxn'), cargos: buscar('chr'), devoluciones: buscar('ref') };
}

/**
 * GET a la API. Devuelve null si el objeto no existe (aviso falso o borrado) y
 * LANZA ante un fallo temporal o de credenciales: así el webhook responde 500 y
 * el pago no se da por procesado.
 */
async function consultar(ruta) {
    const res = await fetch(`${API}/${ruta}`, {
        headers: { 'Authorization': `Bearer ${process.env.CULQI_SECRET_KEY}` },
    });
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok) throw new Error(`Culqi ${ruta.split('/')[0]}: HTTP ${res.status}`);
    const data = await res.json();
    return data && data.object !== 'error' ? data : null;
}

const obtenerCargo       = (id) => consultar(`charges/${id}`);
const obtenerDevolucion  = (id) => consultar(`refunds/${id}`);
const obtenerSuscripcion = (id) => consultar(`recurrent/subscriptions/${id}`);

const devueltoPorCompleto = (cargo) =>
    Number(cargo.amount_refunded) > 0 && Number(cargo.amount_refunded) >= Number(cargo.amount);

/** ¿Este cargo es dinero cobrado de verdad y que no se ha devuelto? */
function cargoPagado(cargo) {
    if (cargo?.outcome?.type !== 'venta_exitosa') return false;
    if (!(Number(cargo.amount) > 0)) return false;
    if (cargo.capture === false && !cargo.capture_date) return false; // autorizado, sin cobrar
    return !devueltoPorCompleto(cargo);
}

/** Fecha en milisegundos; Culqi mezcla segundos y milisegundos. */
function aMilisegundos(t) {
    const n = Number(t);
    if (!(n > 0)) return null;
    return n < 1e11 ? n * 1000 : n;
}

const lista = (x) => (Array.isArray(x) ? x : x ? [x] : []);

/** Ids de los cargos de una suscripción (periods y charges: objeto o lista). */
function cargosDeSuscripcion(sub) {
    return lista(sub.periods).flatMap((p) => lista(p?.charges)).map((c) => c?.charge_id).filter(Boolean);
}

module.exports = {
    SUB_CANCELADA, SUB_VENCIDA, idsDelAviso,
    obtenerCargo, obtenerDevolucion, obtenerSuscripcion,
    cargoPagado, devueltoPorCompleto, aMilisegundos, cargosDeSuscripcion,
};
