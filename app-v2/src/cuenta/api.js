// Llama a una función del servidor. Los errores llegan como código corto; el
// texto lo pone textos.js en el idioma de la página.
export class ErrorApi extends Error {
  constructor(codigo, extra = {}) {
    super(codigo);
    this.codigo = codigo;
    Object.assign(this, extra);
  }
}

export async function llamar(ruta, cuerpo) {
  const r = await fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(cuerpo),
  }).catch(() => { throw new ErrorApi('conexion'); });
  // Llegó, pero lo que responde no es nuestro (una página de error de Netlify, por ejemplo).
  const datos = await r.json().catch(() => { throw new ErrorApi('interno', { estado: r.status }); });
  if (!r.ok) throw new ErrorApi(datos?.error || 'interno', { fila: datos?.fila, limite: datos?.limite, estado: r.status });
  return datos;
}

const dormir = (ms) => new Promise((si) => setTimeout(si, ms));

/**
 * Pide un cálculo. Si el servidor está ocupado o arrancando, lo intenta otra vez antes de
 * molestar al cliente: un fallo no gasta cupo. `sigue`: trozo de un edificio a medio medir,
 * donde rendirse tira lo ya calculado, así que insiste más y aguanta un corte de internet.
 */
export async function calcular(tipo, datos, sigue = false, esperas = sigue ? [1500, 4000] : [1500]) {
  for (let i = 0; ; i++) {
    try {
      return await llamar('/api/calculo', { tipo, datos, ...(sigue && { sigue }) });
    } catch (e) {
      if (i >= esperas.length || !(e.codigo === 'servidor' || (sigue && e.codigo === 'conexion'))) throw e;
      await dormir(esperas[i]);
    }
  }
}

export const cuenta = (accion, extra) => llamar('/api/cuenta', { accion, ...extra });
