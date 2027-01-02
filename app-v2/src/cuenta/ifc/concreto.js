// Aparte de leerIfc.js para que la página no cargue web-ifc: eso solo lo hace el worker.

/** m: más allá del centro de la obra, una pieza está suelta. Se mide, pero no se ve. */
export const A_LA_VISTA = 5000;

/** Categorías que mide el servidor. El resto del modelo solo se dibuja. */
export const CATEGORIAS = ['cimentacion', 'columnas', 'muros', 'vigas', 'losas', 'escaleras'];

const ES_CONCRETO = new RegExp([
  /concret|hormig|\bh[oº°]\s?a[oº°]|b[eé]ton|bet[aã]o|calcestruz|[zż]elbet|bê\s?tông|бетон|σκυρ[οό]δ|בטון|خرسان|混凝土|砼|コンクリート|콘크리트|คอนกรีต/,
  // Por su resistencia: f'c, fck, C25/30 (o C25-30), H30, HA-25, 210 kg/cm², 4000 psi. Un «C24» a secas puede ser madera.
  /\bf['’´`]?c\b|\bfck\b|\bC\s?\d{2}[-_/]\d{2}\b|\bH[AMP]?-?[2-6]\d\b|(?:^|\D)[1-6]\d\d\s?kg\/cm|\b[2-9][05]00\s?psi\b/,
].map((r) => r.source).join('|'), 'i');
const PREFABRICADO = /pr[eé]-?(?:cast|fab)|fertigbeton|fertigteil|pr[eé]-?(?:moldad|moldead)|prefeit|сборн|预制|プレキャスト|프리캐스트/;
const NO_ES = new RegExp([
  /blo(?:ck|que|co\b|cchi)|ladrill|brick|mason|mampost|alvenaria|alba[nñ]il|mauerwerk|betonstein|parpaing|\bcmu\b/,                       // albañilería
  /cellul|celular|aerated|aircrete|(?:gas|poren?|cellen)beton|(?:газо|пено)бетон|[yh]tong|siporex|\baac\b/,                            // bloques de concreto aireado
  /screed|estrich|contrapiso|mortero|grout|asphalt|asf[aá]lt|dachstein|\btejas?\b|\b(?:roof )?tiles?\b|\bpavers?\b|adoqu/,             // no se encofran
  PREFABRICADO,                                                                                                                    // llega vaciado
].map((r) => r.source).join('|'), 'i');
export const pareceConcreto = (material) => ES_CONCRETO.test(material) && !NO_ES.test(material);

/** Se llama prefabricada aunque su material sea concreto: quizá no haya que encofrarla. */
const ES_PREFABRICADA = new RegExp(`${PREFABRICADO.source}|hollow.?core|alveolar|pre-?losa|pr[eé]dalle|kanaalplaat|breedplaat|filigrandecke`, 'i');
export const parecePrefabricada = (e) => ES_PREFABRICADA.test(e.nombre);

// Clases de IFC que no dicen qué son, pero donde los programas ponen concreto: dados, rampas, techos, piezas sueltas.
const SIN_CLASE = /^Ifc(BuildingElementProxy|BuildingElementPart|Member|Plate|Roof|Ramp|RampFlight|CaissonFoundation)$/i;
/** Parece concreto y no se mide: hay que decirlo, o faltarían m³ sin que nadie lo note. Devuelve 'pilotes', 'otros' o ''. */
export const sinMedir = (e, materiales) => (e.categoria === 'pilotes' ? (materiales.has(e.material) ? 'pilotes' : '')
  : !e.categoria && SIN_CLASE.test(e.tipo) && pareceConcreto(e.material) ? 'otros' : '');

/** Revit añade a cada nombre su número: «Muro básico:Placa 20:345678». */
const sinNumero = (nombre) => nombre.replace(/:\d{3,}$/, '');
/** Elementos iguales: mismo tipo, material y nombre. */
export const familia = (e) => [e.tipo, e.material, sinNumero(e.nombre)].join('|');

/** Modelos genéricos y piezas sueltas que no son concreto: ladrillos de techo, cajas, perfiles. También pueden hacer de encofrado. */
export const esPieza = (e) => !e.categoria && /^Ifc(BuildingElementProxy|Member|Plate)$/i.test(e.tipo) && !pareceConcreto(e.material);
/** Con qué nombre se marca algo como ya puesto: su material o, si es una pieza que no lo dice, su propio nombre. */
export const marcaDe = (e) => e.material || (e.categoria ? '' : sinNumero(e.nombre));

/** Materiales que se proponen marcados. Si ninguno dice ser concreto, los elementos sin material. */
export function materialesIniciales(elementos) {
  const nombres = [...new Set(elementos.filter((e) => e.categoria).map((e) => e.material))];
  const si = nombres.filter(pareceConcreto);
  return new Set(si.length ? si : nombres.filter((n) => !n));
}
