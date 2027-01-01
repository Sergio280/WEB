// Lee las partidas propias que el cliente pega en el presupuesto.
// Columnas: descripción · unidad · cantidad · precio unitario.
import { numero } from './leerTabla.js';

const separar = (l) => { const s = ['\t', ';', '|'].find((x) => l.includes(x)); return s ? l.split(s) : [l]; };

/** @returns {{ partidas: {descripcion, unidad, cantidad, precio}[], filas: number[], errores: {fila, codigo}[] }} */
export function leerPartidas(texto) {
  const partidas = [], filas = [], errores = [];
  let primera = true;
  String(texto || '').split(/\r?\n/).forEach((linea, i) => {
    if (!linea.trim()) return;
    const [descripcion = '', unidad = '', c, p] = separar(linea).map((x) => x.trim());
    const cantidad = numero(c), precio = numero(p);
    const eraPrimera = primera;
    primera = false;
    // Encabezado: tiene las cuatro columnas y ningún número.
    if (eraPrimera && c && p && Number.isNaN(cantidad) && Number.isNaN(precio)) return;
    const codigo = p === undefined ? 'columnas_partida' : !descripcion ? 'descripcion_partida' : !(cantidad > 0) ? 'cantidad_partida' : !(precio >= 0) ? 'precio_partida' : null;
    if (codigo) errores.push({ fila: i + 1, codigo });
    else { partidas.push({ descripcion, unidad, cantidad, precio }); filas.push(i + 1); }
  });
  return { partidas, filas, errores };
}
