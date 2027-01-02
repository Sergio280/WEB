// Lee los pesos propios del cliente: un calibre por línea, «1/2" = 0.994».
// Entiende tal cual el archivo de pesos de BIMS (%APPDATA%\BIMS\pesos-acero.txt).
import { numero } from './numero.js';
import { diametro, sinFracciones } from './leerTabla.js';

const KG_MAX = 30;   // una barra de 57 mm, la mayor, pesa 20 kg/m

/** @returns {{ nombre: string, pesos: {diametroMm, kgPorMetro}[], errores: number[] }} `errores`: las líneas que no se entienden */
export function leerPesos(texto) {
  const pesos = [], errores = [];
  let nombre = '';
  sinFracciones(String(texto || '')).split(/\r?\n/).forEach((linea, i) => {
    const t = linea.trim();
    // «#» empieza un comentario, salvo en «#4 = 0.994», que es una barra.
    if (!t || (t[0] === '#' && !/^#\s*\d+\s*[=;:\t ]\s*[\d.,]+$/.test(t))) return;
    const suyo = t.match(/^nombre\s*=\s*(.*)$/i);
    if (suyo) { nombre = suyo[1].trim(); return; }
    const [, d, kg] = t.match(/^(.+?)\s*[=;:\t ]\s*([\d.,]+)(?:\s*kgf?\/m)?$/i) || [];
    const diametroMm = diametro(d), kgPorMetro = numero(kg);
    if (diametroMm > 0 && kgPorMetro > 0 && kgPorMetro <= KG_MAX) pesos.push({ diametroMm, kgPorMetro });
    // Un encabezado («Ø mm   kg/m») no es un error.
    else if (pesos.length || /\d/.test(t)) errores.push(i + 1);
  });
  return { nombre, pesos, errores };
}
