import { fuerte, hoja, num, txt } from './libro.js';
import { marcasDe, nombreBarra } from './leerTabla.js';
import { cortesTexto, faltanEn, kgCompra, pesosUsados } from './acero.js';
import { poner } from './textos.js';

const fijo = (v, dec) => v.toFixed(dec);

/**
 * Hojas del libro: el resumen y, aparte, el plan de corte de cada varilla, para llevar al taller solo el elegido.
 * @param titulo las líneas que dicen de qué obra y día es
 */
export function hojasDespiece(salida, d, titulo = []) {
  const c = { ...d.cols, diametro: 'Ø mm' };
  // La columna «Barra» («1/2"», «#4») solo sale si el cliente las nombra así; la de marcas, si las puso.
  const conBarra = Object.keys(salida.rotulos || {}).length > 0, conMarcas = (salida.piezas || []).some((p) => p.marca);
  const barra = (mm) => (conBarra ? [txt(nombreBarra(salida.rotulos, mm))] : []);
  const colBarra = conBarra ? [[d.barra, 9]] : [], hueco = conBarra ? [{}] : [];
  const faltan = (p) => (p.noCaben.length ? [[poner(d.faltanBarras, faltanEn(p, fijo, salida.rotulos)), true]] : []);

  const resumen = salida.planes.flatMap((p) => [
    ...p.diametros.map((x) => [num(p.barraM, '0.##'), ...barra(x.diametroMm), num(x.diametroMm, '0.0#'), num(x.piezas), num(x.metrosDemandados, '#,##0.00'), num(x.kgPorMetro, '0.000'),
      num(x.kg, '#,##0.0'), num(x.barras), num(kgCompra(x, p.barraM), '#,##0.0'), num(x.chatarraM, '#,##0.00'), num(x.porcentajeChatarra, '0.00'), num(x.retazoReutilizableM, '#,##0.00')]),
    [num(p.barraM, '0.##'), ...hueco, txt(d.total), num(p.diametros.reduce((t, x) => t + x.piezas, 0)), num(p.metrosDemandados, '#,##0.00'), {},
      num(p.kg, '#,##0.0'), num(p.barras), num(p.diametros.reduce((t, x) => t + kgCompra(x, p.barraM), 0), '#,##0.0'), num(p.chatarraM, '#,##0.00'), num(p.porcentajeChatarra, '0.00'), num(p.retazoReutilizableM, '#,##0.00')].map(fuerte),
  ]);
  const cortes = salida.planes.filter((p) => p.diametros.length).map((p) => hoja(
    `${d.hojas.cortes} ${p.barraM} m`, [poner(d.planCon, { m: p.barraM }), ...titulo],
    [...colBarra, [c.diametro, 9], [d.veces, 11], [d.corte, conMarcas ? 50 : 80], [d.resto, 11], ...(conMarcas ? [[d.marcas, 50]] : [])],
    [
      ...p.diametros.flatMap((x) => x.patrones.map((q) => [
        ...barra(x.diametroMm), num(x.diametroMm, '0.0#'), num(q.veces), txt(cortesTexto(q.cortesM, fijo)), num(q.restoM, '0.000'),
        ...(conMarcas ? [txt(marcasDe(salida.piezas, x.diametroMm, q.cortesM).map(([l, m]) => `${l.toFixed(3)}: ${m}`).join(' · '))] : []),
      ])),
      [...hueco, txt(d.total), num(p.barras), {}, {}, ...(conMarcas ? [{}] : [])].map(fuerte),
    ],
    [...faltan(p), [d.aviso]],
  ));
  const noCaben = salida.planes.flatMap((p) => p.noCaben.map((q) => [num(p.barraM, '0.##'), txt(q.marca), ...barra(q.diametroMm), num(q.diametroMm, '0.0#'), num(q.longitudM, '0.000'), num(q.cantidad)]));

  return [
    hoja(d.hojas.resumen, [d.titulo, ...titulo],
      [[d.largo, 11], ...colBarra, [c.diametro, 10], [c.piezas, 10], [c.metros, 12], [c.kgm, 10], [c.kg, 12], [c.varillas, 11], [c.compra, 13], [`${d.chatarra} (m)`, 13], [c.chatarra, 11], [`${d.retazos} (m)`, 15]],
      resumen, [...salida.planes.flatMap(faltan), [`${pesosUsados(salida, d, (v) => `${v} mm`)} ${d.aviso}`]]),
    ...cortes,
    ...(noCaben.length ? [hoja(d.hojas.noCaben, [d.hojas.noCaben, ...titulo], [[d.largo, 12], [d.marca, 30], ...colBarra, [c.diametro, 10], [d.longitud, 14], [d.cantidad, 12]], noCaben)] : []),
  ];
}
