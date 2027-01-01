// Revit y otros exportan también .ifczip: un ZIP con el IFC dentro. Se abre en el navegador, sin librerías.

/** @returns {Promise<ArrayBuffer>} el primer .ifc del ZIP. Falla con `codigo: 'pesado'` si abierto pasa de `max` bytes. */
export async function abrirIfcZip(buffer, max) {
  const v = new DataView(buffer), nombre = new TextDecoder();
  // El índice está al final, detrás de un comentario de hasta 64 KB.
  let fin = buffer.byteLength - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('no es un ZIP');
  for (let p = v.getUint32(fin + 16, true), n = v.getUint16(fin + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true), largo = v.getUint32(p + 20, true), suNombre = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    if (/\.ifc$/i.test(nombre.decode(new Uint8Array(buffer, p + 46, suNombre)))) {
      const desde = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const dentro = new Blob([new Uint8Array(buffer, desde, largo)]).stream();
      if (metodo !== 0 && metodo !== 8) throw new Error(`compresión ${metodo}`);
      return leerHasta(metodo ? dentro.pipeThrough(new DecompressionStream('deflate-raw')) : dentro, max);
    }
    p += 46 + suNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error('ZIP sin IFC');
}

// El tamaño que declara el ZIP puede ser falso: se cuenta lo que sale.
async function leerHasta(flujo, max) {
  const trozos = []; let total = 0;
  const lector = flujo.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    if ((total += value.length) > max) { await lector.cancel(); throw Object.assign(new Error('pesado'), { codigo: 'pesado' }); }
    trozos.push(value);
  }
  return new Blob(trozos).arrayBuffer();
}
