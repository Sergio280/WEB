// Aparte de leerIfc.js para que la página no cargue web-ifc: eso solo lo hace el worker.

/** Categorías que mide el servidor. El resto del modelo solo se dibuja. */
export const CATEGORIAS = ['cimentacion', 'columnas', 'muros', 'vigas', 'losas', 'escaleras'];

const ES_CONCRETO = /concret|hormig|\bh[oº°]\s?a[oº°]|beton|béton|bet[aã]o|calcestruz|\bf['’´`]?c\b|\bC\d{2}\/\d{2}\b|\bH-?[2-6]\d\b/i;
// Ni albañilería, ni contrapisos, ni lo que llega ya vaciado a la obra.
const NO_ES = /block|bloque|ladrill|brick|mason|mampost|alba[nñ]il|mauerwerk|screed|estrich|contrapiso|mortero|prefab|pre-?cast|fertigbeton|fertigteil|premoldad|prefabric/i;
export const pareceConcreto = (material) => ES_CONCRETO.test(material) && !NO_ES.test(material);

/** Elementos iguales: mismo tipo, material y nombre. Revit añade a cada nombre su número: «Muro básico:Placa 20:345678». */
export const familia = (e) => [e.tipo, e.material, e.nombre.replace(/:\d{3,}$/, '')].join('|');

/** Materiales que se proponen marcados. Si ninguno dice ser concreto, los elementos sin material. */
export function materialesIniciales(elementos) {
  const nombres = [...new Set(elementos.filter((e) => e.categoria).map((e) => e.material))];
  const si = nombres.filter(pareceConcreto);
  return new Set(si.length ? si : nombres.filter((n) => !n));
}
