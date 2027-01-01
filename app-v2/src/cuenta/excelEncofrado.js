// Un solo hilo, como en excelDespiece.js: la CSP del sitio no deja crear workers desde un blob.
import writeExcelFile from 'write-excel-file/universal-single-thread';

const cab = (textos) => textos.map((value) => ({ value, fontWeight: 'bold', backgroundColor: '#DCE6F7' }));
const num = (value, format = '#,##0.00') => ({ value: Math.round(value * 1000) / 1000, type: Number, format });
const txt = (value) => ({ value: value || '—' });

/** Hojas del libro. @param medidos los elementos del modelo, en el orden de `salida.elementos`. */
export function hojasEncofrado(salida, medidos, plantas, m) {
  const c = m.cols, fuerte = (x) => ({ ...x, fontWeight: 'bold' });
  const area = (x) => x.costadosM2 + x.fondosM2, suma = (f) => salida.categorias.reduce((s, x) => s + f(x), 0);
  const resumen = [cab([c.categoria, c.elementos, c.costados, c.fondos, c.area, c.volumen]),
    ...salida.categorias.map((x) => [txt(m.categorias[x.categoria]), num(x.elementos, '#,##0'), num(x.costadosM2), num(x.fondosM2), num(area(x)), num(x.volumenM3)]),
    // Totales como valores: en la Vista protegida de Excel una fórmula sin calcular se ve como 0.
    [txt(m.total), num(suma((x) => x.elementos), '#,##0'), num(suma((x) => x.costadosM2)), num(suma((x) => x.fondosM2)), num(salida.areaM2), num(salida.volumenM3)].map(fuerte),
    [], [{ value: m.aviso }]];
  const detalle = [cab([m.nombre, c.categoria, m.material, m.planta, c.costados, c.fondos, c.area, c.volumen]),
    ...salida.elementos.map((x, i) => {
      const e = medidos[i];
      return [txt(e.nombre || e.tipo), txt(m.categorias[e.categoria]), txt(e.material), txt(plantas[e.planta]?.nombre), num(x.costadosM2), num(x.fondosM2), num(area(x)), num(x.volumenM3)];
    })];
  const ancho = (...w) => w.map((width) => ({ width }));
  return [
    { sheet: m.hojas.resumen, data: resumen, columns: ancho(18, 12, 14, 14, 14, 14), stickyRowsCount: 1 },
    { sheet: m.hojas.elementos, data: detalle, columns: ancho(48, 16, 28, 22, 14, 14, 14, 14), stickyRowsCount: 1 },
  ];
}

export const libroEncofrado = (...datos) => writeExcelFile(hojasEncofrado(...datos)).toBlob();
