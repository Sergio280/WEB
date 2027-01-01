// Cuántas barras hay en cada IfcReinforcingBar y cuánto miden.
// Revit escribe el largo de cada una; Tekla y Allplan solo la dibujan, a veces muchas en un mismo elemento.
import {
  IFCPOLYLINE, IFCCOMPOSITECURVE, IFCTRIMMEDCURVE, IFCINDEXEDPOLYCURVE, IFCCIRCLE, IFCLINE, IFCCIRCLEPROFILEDEF,
  IFCMAPPEDITEM, IFCSWEPTDISKSOLID, IFCSWEPTDISKSOLIDPOLYGONAL, IFCEXTRUDEDAREASOLID,
} from 'web-ifc';

const valor = (x) => (x && typeof x === 'object' && 'value' in x ? x.value : x);
const lista = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const resta = (a, b) => [0, 1, 2].map((k) => (a[k] || 0) - (b[k] || 0));
const norma = (a) => Math.hypot(...a);
const distancia = (a, b) => norma(resta(a, b));
const angulo = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (norma(a) * norma(b)))));
const suma = (xs) => xs.reduce((s, x) => s + x, 0);
const REFERENCIA = 5;   // así marca web-ifc los valores que apuntan a otra línea

/** Arco que pasa por tres puntos. */
function arco(a, m, b) {
  const x = distancia(a, m), y = distancia(m, b), z = distancia(a, b), s = (x + y + z) / 2, area = Math.sqrt(Math.max(0, s * (s - x) * (s - y) * (s - z)));
  if (area < 1e-9 * s * s) return x + y;
  const r = (x * y * z) / (4 * area);
  return 2 * r * (Math.asin(Math.min(1, x / (2 * r))) + Math.asin(Math.min(1, y / (2 * r))));
}

/**
 * @param radianes cuánto mide la unidad de ángulo del archivo
 * @returns (elemento) => {largo, diametro}[] en unidades del archivo, una por barra dibujada; null si no se puede saber
 */
export function medidorDeBarras(api, modelo, radianes) {
  const linea = (ref) => api.GetLine(modelo, valor(ref));
  const punto = (ref) => lista(linea(ref).Coordinates).map(valor);

  function recta(puntos, filete = 0) {
    let l = 0;
    for (let i = 1; i < puntos.length; i++) {
      l += distancia(puntos[i - 1], puntos[i]);
      if (filete && i > 1) {   // en cada doblez, el arco ataja la esquina
        const giro = angulo(resta(puntos[i - 1], puntos[i - 2]), resta(puntos[i], puntos[i - 1]));
        l -= filete * (2 * Math.tan(giro / 2) - giro);
      }
    }
    return l;
  }
  const extremo = (trim) => {
    const t = lista(trim), ref = t.find((x) => x?.type === REFERENCIA), n = t.find((x) => x && x.type !== REFERENCIA);
    return { n: n ? Number(valor(n)) : NaN, p: ref && punto(ref) };
  };
  function curva(ref, filete) {
    const l = linea(ref);
    switch (l.type) {
      case IFCPOLYLINE: return recta(lista(l.Points).map(punto), filete);
      case IFCCOMPOSITECURVE: return suma(lista(l.Segments).map((s) => curva(linea(s).ParentCurve)));
      case IFCCIRCLE: return 2 * Math.PI * valor(l.Radius);
      case IFCINDEXEDPOLYCURVE: {
        const p = lista(linea(l.Points).CoordList).map((c) => lista(c).map(valor)), tramos = lista(l.Segments);
        if (!tramos.length) return recta(p, filete);
        return suma(tramos.map((s) => {
          const q = lista(valor(s)).map((i) => p[valor(i) - 1]);
          return q.length === 3 && /ARC/i.test(s.name || s.label || '') ? arco(...q) : recta(q);
        }));
      }
      case IFCTRIMMEDCURVE: {
        const base = linea(l.BasisCurve), a = extremo(l.Trim1), b = extremo(l.Trim2), porNumero = Number.isFinite(a.n) && Number.isFinite(b.n);
        if (base.type === IFCLINE) return porNumero ? Math.abs(b.n - a.n) * valor(linea(base.Dir).Magnitude) : distancia(a.p, b.p);
        if (base.type !== IFCCIRCLE) return NaN;
        const r = valor(base.Radius), vuelta = 2 * Math.PI;
        if (porNumero) {
          const giro = (b.n - a.n) * radianes * (String(valor(l.SenseAgreement)).match(/^(F|false)$/i) ? -1 : 1);
          return r * (((giro % vuelta) + vuelta) % vuelta);
        }
        const centro = punto(linea(base.Position).Location);
        return r * angulo(resta(a.p, centro), resta(b.p, centro));
      }
      default: return NaN;
    }
  }

  // Tekla dibuja una barra y la repite: cada forma se mide una sola vez.
  const medidas = new Map();
  function forma(ref) {
    const id = valor(ref);
    if (!medidas.has(id)) medidas.set(id, medir(linea(id)));
    return medidas.get(id);
  }
  function medir(l) {
    switch (l.type) {
      case IFCMAPPEDITEM: return lista(linea(linea(l.MappingSource).MappedRepresentation).Items).flatMap(forma);
      case IFCSWEPTDISKSOLID: return [{ largo: curva(l.Directrix), diametro: 2 * valor(l.Radius) }];
      case IFCSWEPTDISKSOLIDPOLYGONAL: return [{ largo: curva(l.Directrix, valor(l.FilletRadius) || 0), diametro: 2 * valor(l.Radius) }];
      case IFCEXTRUDEDAREASOLID: {
        const perfil = linea(l.SweptArea);
        return [{ largo: perfil.type === IFCCIRCLEPROFILEDEF ? valor(l.Depth) : NaN, diametro: 2 * valor(perfil.Radius) }];
      }
      default: return [{ largo: NaN }];
    }
  }

  return (elemento) => {
    try {
      const cuerpo = lista(linea(elemento.Representation).Representations).map(linea).filter((r) => !/^(axis|box|footprint)$/i.test(valor(r.RepresentationIdentifier) || ''));
      const barras = cuerpo.length ? lista(cuerpo[0].Items).flatMap(forma) : [];
      return barras.length && barras.every((b) => Number.isFinite(b.largo)) ? barras : null;
    } catch { return null; }   // sin dibujo o con una referencia rota
  };
}

const MINIMO = 10;   // mm: Tekla deja barras de milésimas de milímetro
const parecidos = (a, b) => Math.abs(a - b) <= 0.05 * b;

/**
 * Concilia el largo escrito con lo dibujado.
 * @param escrito largo que declara el archivo, en su unidad (0 si no lo dice) · @param mm milímetros de esa unidad
 * @param dibujados largo en mm de cada barra dibujada, o null
 * @returns largos en mm, uno por barra; vacío si no hay forma de saberlo
 */
export function largosDe(escrito, mm, dibujados) {
  const utiles = (dibujados || []).filter((l) => l >= MINIMO);
  if (!(escrito > 0)) return utiles;
  // Revit escribe a veces el largo en pies aunque el archivo esté en metros.
  const cadaUna = utiles.length && [escrito * mm, escrito * 304.8].find((l) => utiles.every((x) => parecidos(l, x)));
  return cadaUna ? utiles.map(() => cadaUna) : [escrito * mm];   // una sola barra, aunque esté dibujada en tramos
}
