// La versión de un solo hilo: la normal crea Web Workers desde un blob y la CSP
// del sitio (script-src sin blob:) los bloquea.
import writeExcelFile from 'write-excel-file/universal-single-thread';
import { marcasDe, nombreBarra } from './leerTabla.js';
import { faltanEn } from './acero.js';
import { poner } from './textos.js';

const cab = (textos) => textos.map((value) => ({ value, fontWeight: 'bold', backgroundColor: '#DCE6F7' }));
const num = (value, format = '#,##0') => ({ value, type: Number, format });

/** Hojas del libro. Separado de la descarga para poder probarlo. */
export function hojasDespiece(salida, d) {
  const c = { ...d.cols, diametro: 'Ø mm' };
  // La columna «Barra» («1/2"», «#4») solo sale si el cliente las nombra así; la de marcas, si las puso.
  const conBarra = Object.keys(salida.rotulos || {}).length > 0, conMarcas = (salida.piezas || []).some((p) => p.marca);
  const barra = (mm) => (conBarra ? [{ value: nombreBarra(salida.rotulos, mm) }] : []);
  const cabBarra = conBarra ? [d.barra] : [], anchoBarra = conBarra ? [9] : [];
  const resumen = [cab([d.largo, ...cabBarra, c.diametro, c.piezas, c.metros, c.kgm, c.kg, c.varillas, `${d.chatarra} (m)`, c.chatarra, `${d.retazos} (m)`])];
  const cortes = [cab([d.largo, ...cabBarra, c.diametro, d.veces, d.corte, d.resto, ...(conMarcas ? [d.marcas] : [])])];
  const noCaben = [cab([d.largo, d.marca, ...cabBarra, c.diametro, d.longitud, d.cantidad])];
  for (const p of salida.planes) {
    for (const x of p.diametros) {
      resumen.push([num(p.barraM, '0.##'), ...barra(x.diametroMm), num(x.diametroMm, '0.0#'), num(x.piezas), num(x.metrosDemandados, '#,##0.00'), num(x.kgPorMetro, '0.000'),
        num(x.kg, '#,##0.0'), num(x.barras), num(x.chatarraM, '#,##0.00'), num(x.porcentajeChatarra, '0.00'), num(x.retazoReutilizableM, '#,##0.00')]);
      for (const q of x.patrones) {
        cortes.push([num(p.barraM, '0.##'), ...barra(x.diametroMm), num(x.diametroMm, '0.0#'), num(q.veces), { value: q.cortesM.map((v) => v.toFixed(3)).join(' + ') }, num(q.restoM, '0.000'),
          ...(conMarcas ? [{ value: marcasDe(salida.piezas, x.diametroMm, q.cortesM).map(([l, m]) => `${l.toFixed(3)}: ${m}`).join(' · ') }] : [])]);
      }
    }
    // Totales como valores y no como fórmulas: Excel abre lo descargado en Vista
    // protegida, y ahí una fórmula sin calcular se ve como 0.
    const fuerte = (celda) => ({ ...celda, fontWeight: 'bold' });
    resumen.push([fuerte(num(p.barraM, '0.##')), ...(conBarra ? [null] : []), fuerte({ value: d.total }), fuerte(num(p.diametros.reduce((t, x) => t + x.piezas, 0))), fuerte(num(p.metrosDemandados, '#,##0.00')), null,
      fuerte(num(p.kg, '#,##0.0')), fuerte(num(p.barras)), fuerte(num(p.chatarraM, '#,##0.00')), fuerte(num(p.porcentajeChatarra, '0.00')), fuerte(num(p.retazoReutilizableM, '#,##0.00'))], []);
    for (const q of p.noCaben) noCaben.push([num(p.barraM, '0.##'), { value: q.marca || '—' }, ...barra(q.diametroMm), num(q.diametroMm, '0.0#'), num(q.longitudM, '0.000'), num(q.cantidad)]);
  }
  for (const p of salida.planes) if (p.noCaben.length) resumen.push([{ value: poner(d.faltanBarras, faltanEn(p, (v, dec) => v.toFixed(dec))), fontWeight: 'bold' }]);
  resumen.push([{ value: `${d.catalogoUsado}: ${salida.catalogo}. ${d.aviso}` }]);
  const ancho = (...w) => w.map((width) => ({ width }));
  return [
    { sheet: d.hojas.resumen, data: resumen, columns: ancho(12, ...anchoBarra, 10, 10, 12, 10, 12, 12, 14, 12, 18), stickyRowsCount: 1 },
    { sheet: d.hojas.cortes, data: cortes, columns: ancho(12, ...anchoBarra, 10, 12, 60, 12, 60), stickyRowsCount: 1 },
    ...(noCaben.length > 1 ? [{ sheet: d.hojas.noCaben, data: noCaben, columns: ancho(12, 24, ...anchoBarra, 10, 14, 12), stickyRowsCount: 1 }] : []),
  ];
}

export async function descargarDespiece(salida, d) {
  const blob = await writeExcelFile(hojasDespiece(salida, d)).toBlob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${d.archivo}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
