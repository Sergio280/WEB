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
  let r, datos;
  try {
    r = await fetch(ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(cuerpo),
    });
    datos = await r.json();
  } catch {
    throw new ErrorApi('conexion');
  }
  if (!r.ok) throw new ErrorApi(datos?.error || 'interno', { fila: datos?.fila, limite: datos?.limite, estado: r.status });
  return datos;
}

export const cuenta = (accion, extra) => llamar('/api/cuenta', { accion, ...extra });
