// Los Excel que arma el navegador, con el mismo aspecto que el del presupuesto.
// La versión de un solo hilo: la normal crea Web Workers desde un blob y la CSP
// del sitio (script-src sin blob:) los bloquea.
import writeExcelFile from 'write-excel-file/universal-single-thread';
import { printedPageHeaderFooter } from 'write-excel-file/features';

const AZUL = '#1E3A5F', BANDA = '#E8EEF7', GRIS = '#6B7280', OJO = '#B45309';
const celda = { bottomBorderStyle: 'thin', bottomBorderColor: '#D1D5DB', alignVertical: 'top' };

export const num = (value, format = '#,##0') => ({ value: Math.round(value * 1000) / 1000, type: Number, format, ...celda });
// Con sangría: pegado al número de al lado, «30» y «6 × 1.420» se leen «306 × 1.420».
export const txt = (value) => ({ value: value || '—', wrap: true, align: 'left', indent: 1, ...celda });
// Totales como valores y no como fórmulas: Excel abre lo descargado en Vista
// protegida, y ahí una fórmula sin calcular se ve como 0.
export const fuerte = (x) => ({ ...celda, ...x, fontWeight: 'bold', backgroundColor: BANDA });

/**
 * Una hoja con su título, una tabla y las notas al pie.
 * @param titulo [el nombre, ...líneas debajo]
 * @param columnas [[título, ancho], …]
 * @param notas [[texto, importante], …]
 */
export function hoja(nombre, titulo, columnas, filas, notas = []) {
  const ancho = columnas.reduce((s, [, w]) => s + w, 0), arriba = titulo.filter(Boolean);
  const todo = (value, estilo) => [{ value, columnSpan: columnas.length, ...estilo }];
  return {
    sheet: nombre,
    data: [
      ...arriba.map((x, i) => todo(x, i ? { textColor: GRIS } : { fontWeight: 'bold', fontSize: 16, height: 24 })), [],
      columnas.map(([value]) => ({ value, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: AZUL, align: 'center', alignVertical: 'center', wrap: true })),
      ...filas,
      // Excel no ajusta la altura de las celdas combinadas: se calcula.
      ...notas.flatMap(([x, ojo]) => [[], todo(x, { wrap: true, alignVertical: 'top', height: 15 * Math.ceil(x.length / ancho), textColor: ojo ? OJO : GRIS, ...(ojo && { fontWeight: 'bold' }) })]),
    ],
    columns: columnas.map(([, width]) => ({ width })),
    cabecera: arriba.length + 2, stickyRowsCount: arriba.length + 2,
    orientation: 'landscape', printedPageFooter: { left: 'BIMS · bimsaddin.com', right: '&P / &N' },
  };
}

const xml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const titulos = (h, i) => {
  const fila = `$${h.cabecera}`, suNombre = xml(h.sheet.replace(/'/g, "''"));
  return `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${suNombre}'!${fila}:${fila}</definedName>`;
};
const ORDEN = ['b', 'i', 'strike', 'u', 'sz', 'color', 'name', 'family'];
const lugar = (etiqueta) => ORDEN.indexOf(etiqueta.match(/\w+/)[0]);
// Lo que la librería no trae: a lo ancho de la página y con la cabecera de la tabla en todas.
const impresion = { files: { transform: {
  'xl/worksheets/sheet{id}.xml': {
    transformElementAttributes: (etiqueta, atributos) => (etiqueta === 'pageSetup' ? { ...atributos, fitToHeight: 0 } : atributos),
    transform: (x) => x.replace('<dimension', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension'),
  },
  // Escribe los datos de cada letra en otro orden que el del formato, y Excel puede ser estricto.
  'xl/styles.xml': {
    transform: (x) => x.replace(/<font>(.*?)<\/font>/g, (_, dentro) => `<font>${dentro.match(/<[^>]+>/g).sort((a, b) => lugar(a) - lugar(b)).join('')}</font>`),
  },
  'xl/workbook.xml': {
    transformElementContent: (etiqueta, dentro, _, hojas) => (etiqueta === 'definedNames' ? hojas.map(titulos).join('') : dentro),
  },
} } };

export const libro = (hojas) => writeExcelFile(hojas, { fontFamily: 'Calibri', fontSize: 11, features: [impresion, printedPageHeaderFooter] }).toBlob();

export async function descargar(hojas, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await libro(hojas));
  a.download = `${nombre.replace(/[\\/:*?"<>|\s]+/g, ' ').slice(0, 120)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
