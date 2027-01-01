// Abre el IFC fuera del hilo de la página. El archivo no sale del navegador.
import { IfcAPI, LogLevel } from 'web-ifc';
import wasm from 'web-ifc/web-ifc.wasm?url';
import { AJUSTES, leerIfc } from './leerIfc.js';

self.onmessage = async ({ data: { ifc, saltar } }) => {
  try {
    const api = new IfcAPI();
    await api.Init(() => wasm, true);   // un solo hilo: el sitio no está aislado para usar varios
    api.SetLogLevel(LogLevel.LOG_LEVEL_OFF);
    const modelo = api.OpenModel(new Uint8Array(await ifc.arrayBuffer()), AJUSTES);
    if (modelo < 0) throw new Error('OpenModel');
    const r = leerIfc(api, modelo, (avance) => self.postMessage({ avance }), { saltar, alEmpezar: (pieza) => self.postMessage({ pieza }) });
    self.postMessage({ modelo: r }, r.elementos.flatMap((e) => e.cuerpos.flatMap((c) => [c.v.buffer, c.t.buffer])));
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) });
  }
};
