// Lector de la lista pegada y Excel del despiece (app-v2/src/cuenta): npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { diametro, leerTabla, marcasDe, nombreBarra } from '../app-v2/src/cuenta/leerTabla.js';
import { ambiguo, decimalDe, numero, opciones } from '../app-v2/src/cuenta/numero.js';
import { TEXTOS } from '../app-v2/src/cuenta/textos.js';
import { leerPesos } from '../app-v2/src/cuenta/leerPesos.js';
import { pesosUsados, sinPeso } from '../app-v2/src/cuenta/acero.js';

test('números con coma o punto decimal', () => {
  for (const [s, v] of [['1,25', 1.25], ['1.25', 1.25], ['1.234,5', 1234.5], ['1,234.5', 1234.5], [' 3 ', 3], ['.5', 0.5], ['1 234,5', 1234.5], ['1.234.567', 1234567], ['1,234,567', 1234567], ['1.234.567,8', 1234567.8]]) assert.equal(numero(s), v, s);
  for (const s of ['', 'x', '1,2,3', '--1', undefined, '1e9', '3 5', '1.23,4,5', '12.34,5', '1,2.345,6']) assert.ok(Number.isNaN(numero(s)), String(s));
});

test('diámetros en mm, pulgadas y número de barra', () => {
  for (const [s, v] of [['12', 12], ['Ø12 mm', 12], ['12,7', 12.7], ['1/2"', 12.7], ['3/8”', 9.53], ["5/8''", 15.88], ['1"', 25.4], ['#4', 12.7], ['# 8', 25.4],
    ['1 1/4"', 32.26], ['#10', 32.26], ['1 3/8"', 35.81], ['1-3/8"', 35.81], ['3/4', 19.05], ['3/4 pulg', 19.05]]) assert.equal(diametro(s), v, s);
  for (const s of ['', '1', 'abc', '1/0', '#', '-12']) assert.ok(Number.isNaN(diametro(s)), s);
});

test('lee lo pegado desde Excel, con o sin encabezado', () => {
  const r = leerTabla('Diámetro\tLongitud\tCantidad\tMarca\r\n1/2"\t3,20\t24\tV-101\r\n\r\n12\t1.85\t48\t\r\n');
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.filas, [2, 4]);
  assert.deepEqual(r.piezas[0], { diametroMm: 12.7, longitudM: 3.2, cantidad: 24, marca: 'V-101' });
  assert.equal(r.piezas[1].marca, '');
});

test('lee espacios, punto y coma y comas', () => {
  const p = (s) => leerTabla(s).piezas[0];
  assert.deepEqual(p('1 3/8" 2,5 4 Viga eje 3'), { diametroMm: 35.81, longitudM: 2.5, cantidad: 4, marca: 'Viga eje 3' });
  assert.deepEqual(p('12,7 3,5 4'), { diametroMm: 12.7, longitudM: 3.5, cantidad: 4, marca: '' });
  assert.deepEqual(p('12 mm 3,5 4'), { diametroMm: 12, longitudM: 3.5, cantidad: 4, marca: '' });
  assert.deepEqual(p('12;3,5;4;V1'), { diametroMm: 12, longitudM: 3.5, cantidad: 4, marca: 'V1' });
  assert.deepEqual(p('12.7,3.5,4,V1'), { diametroMm: 12.7, longitudM: 3.5, cantidad: 4, marca: 'V1' });
});

test('convierte las unidades', () => {
  assert.equal(leerTabla('12\t3500\t1', 'mm').piezas[0].longitudM, 3.5);
  for (const l of ['3,200', '3.200']) assert.equal(leerTabla(`12\t${l}\t1`, 'mm').piezas[0].longitudM, 3.2, l);
  assert.equal(leerTabla('12\t3,200\t1', 'm').piezas[0].longitudM, 3.2);
  assert.equal(leerTabla('12\t350\t1', 'cm').piezas[0].longitudM, 3.5);
  assert.equal(leerTabla('#4\t10\t1', 'ft').piezas[0].longitudM, 3.048);
});

test('señala la línea exacta de cada error y no se come filas malas', () => {
  const r = leerTabla('12\t3\t1\nxx\t3\t1\n12\t-3\t1\n12\t3\t1,5\n12');
  assert.deepEqual(r.errores.map((e) => [e.fila, e.codigo]),
    [[2, 'diametro_invalido'], [3, 'longitud_invalida'], [4, 'cantidad_invalida'], [5, 'longitud_invalida']]);
  // Una primera fila con un dato mal escrito es un error, no un encabezado.
  assert.equal(leerTabla('x12\t3\t1').errores.length, 1);
  assert.equal(leerTabla('').piezas.length, 0);
});

test('el ejemplo de cada idioma se lee entero, y los dos idiomas tienen los mismos textos', () => {
  for (const l of ['es', 'en']) {
    const r = leerTabla(TEXTOS[l].despiece.textoEjemplo);
    assert.equal(r.piezas.length, 5);
    assert.equal(r.errores.length, 0);
  }
  const claves = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? claves(v, `${p}${k}.`) : [p + k]));
  assert.deepEqual(claves(TEXTOS.es), claves(TEXTOS.en));
});

test('«1,500» no se adivina: se aclara con los demás números o se pregunta', () => {
  for (const s of ['1,500', '9.000', '12.345', '-1,500']) assert.ok(ambiguo(s), s);
  for (const s of ['0,125', '0.500', '1,50', '1500', '1.234,5', '1,2345', '1.234.567', '']) assert.ok(!ambiguo(s), s);
  assert.equal(numero('1,500', '.'), 1500);
  assert.equal(numero('1,500', ','), 1.5);
  assert.equal(numero('9.000', ','), 9000);
  assert.deepEqual(opciones('1,500'), ['1500', '1,50']);
  assert.deepEqual(opciones('12.345'), ['12345', '12.35']);
  assert.equal(decimalDe(['1,500', '35.50']), '.');
  assert.equal(decimalDe(['1.500', '35,5', '1.234,5']), ',');
  assert.equal(decimalDe(['1.234.567']), ',');
  assert.equal(decimalDe(['1,500', '20', 'x']), undefined);
  assert.equal(decimalDe(['1,5', '1.5']), undefined);   // mezcla: no se fía
});

test('el encabezado dice el orden de las columnas; si no queda claro, se pregunta', () => {
  const lee = (t, u) => { const r = leerTabla(t, u); return r.errores.length ? r.errores.map((e) => `${e.fila} ${e.codigo}`).join() : r.piezas.map((p) => [p.diametroMm, p.longitudM, p.cantidad, p.marca]).join('|'); };
  for (const [t, sale] of [
    ['Ø\tCantidad\tLongitud\n12\t4\t3', '12,3,4,'],
    ['LISTA DE BARRAS\t\t\t\nN°\tMarca\tDiám.\tLong. (m)\tCant.\tPeso total (kg)\n1\tV-1\t1/2"\t3,2\t24\t76,3', '12.7,3.2,24,V-1'],
    ['Mark\tBar Size\tQty\tLength\nB1\t#4\t10\t3.5', '12.7,3.5,10,B1'],
    ['Diámetro\tCantidad\tLong. unit. (m)\tLong. total (m)\n12\t4\t3\t12', '12,3,4,'],
    ['Elemento\tØ\tN° elementos\tCant.\tCantidad total\tLongitud\nC-1\t12\t3\t4\t12\t3', '12,3,12,C-1'],
    // 4 barras en cada uno de 3 elementos: no se compran 4.
    ['Elemento\tØ\tN° elementos\tCant.\tLongitud\nC-1\t12\t3\t4\t3', '1 orden_columnas'],
    ['Marca\tDiámetro\tLongitud\tPeso\nV\t12\t3\t4', '1 orden_columnas'],
    ['Ø\tL\tN\n12\t3\t4', '12,3,4,'],
    ['Diámetro\tLongitud (ft)\tCantidad\n12\t10\t4', '1 unidad_columna'],
  ]) assert.equal(lee(t), sale, t);
  assert.equal(lee('Diámetro\tLongitud (ft)\tCantidad\n12\t10\t4', 'ft'), '12,3.048,4,');
  for (const l of ['es', 'en']) for (const c of ['orden_columnas', 'unidad_columna']) assert.ok(TEXTOS[l].errores[c]);
});

test('lee la planilla de acero que exporta BIMS, entera y en los dos idiomas', () => {
  const columnas = {
    es: 'Marca,Grupo,Capa,Ø (mm),Acero,Por grupo,Veces,Total,Long. (mm),Total (m),kg/m,Peso (kg),Forma,A,B,C,D,E,F,R,Mandril (mm),Comentario,Croquis (mm)',
    en: 'Mark,Group,Layer,Ø (mm),Steel,Per group,Times,Total,Length (mm),Total (m),kg/m,Weight (kg),Shape,A,B,C,D,E,F,R,Mandrel (mm),Comment,Sketch (mm)',
  };
  for (const l of ['es', 'en']) {
    const hoja = ['Planilla de acero', 'Torre Norte  ·  Losa 1', 'Fecha: 01/01/2027   Revisión: A', '', columnas[l].replaceAll(',', '\t'),
      '12\tV-1\tSup\t12.7\tGr 60\t4\t3\t12\t3200\t38.4\t0.994\t38.17\t00\t3200\t\t\t\t\t\t\t\t\t', '13\tV-1\tInf\t9.5\tGr 60\t2\t3\t6\t1850\t11.1\t0.56\t6.22\t00\t1850\t\t\t\t\t\t\t\t\t',
      'Peso total\t\t\t\t\t\t\t\t\t\t\t44.39'].join('\n');
    assert.deepEqual(leerTabla(hoja).errores, [{ fila: 5, codigo: 'unidad_columna', unidad: 'mm' }], l);
    const r = leerTabla(hoja, 'mm');
    assert.deepEqual(r.errores, [], l);
    assert.deepEqual(r.piezas.map(Object.values), [[12.7, 3.2, 12, '12'], [9.5, 1.85, 6, '13']], l);
  }
  // Un «Total» sin «Por grupo» al lado pueden ser metros: no se toma como cantidad.
  assert.equal(leerTabla('Ø\tN° elementos\tCant.\tLongitud\tTotal\n12\t3\t4\t3\t36').errores[0].codigo, 'orden_columnas');
});

test('lee las demás listas de acero de BIMS, con el título y el proyecto encima', () => {
  const lee = (t, u = 'm') => { const r = leerTabla(t, u); return [r.errores, r.piezas.map((p) => Object.values(p).join())]; };
  // Hoja «Piezas» del despiece: su título, «PIEZAS REQUERIDAS», parecía un encabezado.
  const piezas = '\n\n{c}\nV-101\t12.7\t3.2\t4\tL\t12.8\t12.7\t123456\nC-1\t9.5\t1.85\t12\tU\t22.2\t12.4\t123457';
  for (const [t, c] of [['PIEZAS REQUERIDAS', 'Elemento\tØ (mm)\tLongitud (m)\tCantidad\tForma\tMetros\tPeso (kg)\tId Revit'], ['REQUIRED PIECES', 'Element\tØ (mm)\tLength (m)\tQuantity\tShape\tMeters\tWeight (kg)\tRevit Id']]) {
    assert.deepEqual(lee(t + piezas.replace('{c}', c)), [[], ['12.7,3.2,4,V-101', '9.5,1.85,12,C-1']], t);
  }
  // Planilla de doblado: el nombre del proyecto puede ser o acabar en un número, y el total va al final.
  const doblado = (proyecto, c) => `PLANILLA DE DOBLADO DE ACERO (E.060)\nProyecto\t\t${proyecto}\nGenerado\t\t02/01/2027 10:30\n\n${c}\n1\tØ1/2"\t\tA · Recta\tA = 320\t\t\t3.20\t12\t38.40\t0.994\t38.17\tCumple\tColumna 1, Columna 2\n2\tØ16 mm\t\tB · L\tA = 30   B = 300\t45°\t96\t3.25\t1,200\t3,900.00\t1.552\t6,052.80\tCumple\tViga\n\t\t\t\t\t\t\t\t\t\tTOTAL\t6,090.97`;
  for (const c of ['Marca\tDiámetro\tCroquis\tForma\tCotas (cm)\tÁngulos ≠ 90°\tMandril (mm)\tLong. de corte (m)\tCantidad\tLong. total (m)\tkg/m\tPeso (kg)\tE.060\tElementos', 'Mark\tDiameter\tSketch\tShape\tDimensions (cm)\tAngles ≠ 90°\tBend diameter (mm)\tCut length (m)\tQuantity\tTotal length (m)\tkg/m\tWeight (kg)\tE.060\tElements']) {
    for (const p of ['Torre Norte', '2024', '12']) assert.deepEqual(lee(doblado(p, c)), [[], ['12.7,3.2,12,1', '16,3.25,1200,2']], p);
  }
  // Tablas que BIMS crea dentro de Revit. «Losa 1» es un título, no una barra de una fila.
  assert.deepEqual(lee('BIMS - Tabla de doblado\nMarca\tCroquis (cm)\tDiámetro\tCantidad\tLong. de corte\tLong. total\n1\tb1.png\t12.70 mm\t12\t3200 mm\t38400 mm\nTotal general: 12\t\t\t12\t\t38400 mm'), [[], ['12.7,3.2,12,1']]);
  assert.deepEqual(lee('Acero - Losa 1\nMarca\tØ\tCantidad\tLong. de corte\tLong. total\tForma\tCroquis\n7\t12 mm\t12\t3.20 m\t38.40 m\t00\tx.png'), [[], ['12,3.2,12,7']]);
  // Dos hojas seguidas: cada encabezado manda sobre sus filas.
  assert.deepEqual(lee('Ø\tLongitud\tCantidad\n12\t3\t4\nMarca\tØ\tCantidad\tLongitud\nV-2\t16\t5\t2'), [[], ['12,3,4,', '16,2,5,V-2']]);
  // Un encabezado más abajo no borra las barras que había encima.
  assert.deepEqual(lee('12\t3\t4\n16\t2\t5\nØ\tLongitud\tCantidad\n20\t6\t1'), [[], ['12,3,4,', '16,2,5,', '20,6,1,']]);
});

test('pesos propios: una línea por diámetro o el archivo de pesos de BIMS', () => {
  const archivo = '# Catálogo de pesos lineales de BIMS.\r\n# Una línea por calibre: diametroMm = kgPorMetro\r\n# Editable a mano. Las líneas que empiezan por # se ignoran.\r\nnombre = Perú (NTP 341.031 / ASTM A615)\r\n6 = 0.222\r\n9.53 = 0.56\r\n12.7 = 0.994\r\n';
  assert.deepEqual(leerPesos(archivo), { nombre: 'Perú (NTP 341.031 / ASTM A615)', errores: [], pesos: [{ diametroMm: 6, kgPorMetro: 0.222 }, { diametroMm: 9.53, kgPorMetro: 0.56 }, { diametroMm: 12.7, kgPorMetro: 0.994 }] });
  for (const l of ['1/2" = 0.994', '1/2"\t0,994', '1/2" 0.994', 'Ø1/2": 0.994 kg/m', '#4 = 0.994', '12.7 = 0.994', '½" = 0.994']) {
    assert.deepEqual(leerPesos(l).pesos, [{ diametroMm: 12.7, kgPorMetro: 0.994 }], l);
  }
  assert.deepEqual(leerPesos('1 3/8" = 7.907').pesos, [{ diametroMm: 35.81, kgPorMetro: 7.907 }]);
  assert.deepEqual(leerPesos('Ø (mm)\tkg/m\n12\t0.888\n\nxx = 1\n16 = 0\n20 = 2470').errores, [4, 5, 6]);
  assert.deepEqual(leerPesos('').pesos, []);
});

test('avisa de los diámetros que van con el peso teórico', () => {
  const planes = [9, 12].map((barraM) => ({ barraM, diametros: [{ diametroMm: 12.7, fuentePeso: 'catalogo' }, { diametroMm: 10, fuentePeso: 'teorico' }] }));
  assert.deepEqual(sinPeso(planes), [10]);
  for (const l of ['es', 'en']) assert.match(pesosUsados({ catalogo: 'X', sinPeso: [10] }, TEXTOS[l].despiece, (v) => `${v} mm`), /: X\. .*Ø 10 mm\.$/);
  assert.equal(pesosUsados({ catalogo: 'X', sinPeso: [] }, TEXTOS.es.despiece, String), 'Pesos: X.');
});

test('lee las tablas de planificación de Revit, con la unidad en cada celda', () => {
  const lee = (t, u) => { const r = leerTabla(t, u); return r.errores.length ? r.errores.map((e) => `${e.fila} ${e.codigo}`).join() : r.piezas.map((p) => [p.diametroMm, p.longitudM, p.cantidad, p.marca]).join('|'); };
  assert.equal(lee('<Planificación de armadura>\nMarca de planificación\tDiámetro de barra\tCantidad\tLongitud de barra\tLongitud de barra total\n1\t12 mm\t12\t3200 mm\t38400 mm\n2\t10 mm\t6\t1850 mm\t11100 mm\nTotal general: 18\t\t\t\t'),
    '12,3.2,12,1|10,1.85,6,2');
  assert.equal(lee('Schedule Mark\tBar Diameter\tQuantity\tBar Length\tTotal Bar Length\nA\t1/2"\t12\t10\' - 6"\t126\' - 0"\nB\t5/8"\t4\t3\' - 2 1/2"\t12\' - 10"\nC\t#4\t2\t0\' - 9"\t1\' - 6"'),
    '12.7,3.2004,12,A|15.88,0.9779,4,B|12.7,0.2286,2,C');
  // La unidad de la celda manda sobre la elegida.
  for (const [l, m] of [['3.20 m', 3.2], ['3.2m', 3.2], ['320 cm', 3.2], ['3,200 mm', 3.2], ['3200 mm', 3.2], ['10 ft', 3.048], ["10'", 3.048], ["10'-6\"", 3.2004], ['126"', 3.2004], ['19 1/2"', 0.4953]]) {
    for (const u of ['m', 'mm', 'ft']) assert.equal(leerTabla(`12\t${l}\t4`, u).piezas[0]?.longitudM, m, `${l} con ${u}`);
  }
  for (const l of ['x mm', '3.5 kg', '"', "'", '1/0"', "- 6\"", 'm']) assert.equal(lee(`12\t${l}\t4`), '1 longitud_invalida', l);
});

test('celdas de Excel con saltos de línea dentro: se juntan y las filas se siguen contando igual', () => {
  const lee = (t) => { const r = leerTabla(t); return [r.errores.map((e) => `${e.fila} ${e.codigo}`), r.piezas.map((p, i) => [r.filas[i], p.diametroMm, p.longitudM, p.cantidad, p.marca].join())]; };
  assert.deepEqual(lee('Marca\tØ\t"Cantidad\ntotal"\t"Longitud\n(m)"\nV-1\t12\t4\t3\nV-2\txx\t4\t3'), [['5 diametro_invalido'], ['4,12,3,4,V-1']]);
  assert.deepEqual(lee('Ø\tLongitud\tCantidad\tMarca\r\n12\t3\t4\t"V-1\r\neje A\r\n""bis"""\r\n1/2"\t3\t5\tV-2'), [[], ['2,12,3,4,V-1 eje A "bis"', '5,12.7,3,5,V-2']]);
  // Unas comillas sueltas («ídem») o sin cerrar no se tragan las filas de abajo.
  assert.equal(lee('12\t3\t4\tV-1\n12\t3\t5\t"\n1/2"\t3\t6\t"\n5/8"\t3\t7\t')[1].length, 4);
  assert.equal(lee('12\t3\t4\t"V-1\n12\t3\t5\tV-2')[1].length, 2);
});

test('una hoja con columnas vacías a la izquierda, como margen, se lee igual', () => {
  const r = leerTabla('\t\tLISTA\n\n\t\t12\t3\t4\tV-1\n\t\t1/2"\t3.2\t5\n\t\t\t\t');
  assert.deepEqual([r.errores, r.piezas.map((p) => [p.diametroMm, p.longitudM, p.cantidad, p.marca]), r.filas], [[], [[12, 3, 4, 'V-1'], [12.7, 3.2, 5, '']], [3, 4]]);
  // Si falta el dato en una sola fila, es un error de esa fila.
  assert.deepEqual(leerTabla('12\t3\t4\n\t3\t4').errores, [{ fila: 2, codigo: 'diametro_invalido' }]);
});

test('las fracciones que Excel y Word cambian solos: ½, ¾, 1¼', () => {
  for (const [d, mm, nombre] of [['½"', 12.7, '1/2"'], ['½', 12.7, '1/2"'], ['Ø ¾"', 19.05, '3/4"'], ['1 ¼"', 32.26, '1 1/4"'], ['1¼"', 32.26, '1 1/4"'], ['⅜"', 9.53, '3/8"'], ['1⅜"', 35.81, '1 3/8"']]) {
    for (const s of ['\t', ' ']) {
      const r = leerTabla([d, '3.2', '4', 'V-1'].join(s));
      assert.deepEqual([r.errores, r.piezas, r.rotulos], [[], [{ diametroMm: mm, longitudM: 3.2, cantidad: 4, marca: 'V-1' }], { [mm]: nombre }], `${d} con «${s}»`);
    }
  }
  assert.equal(leerTabla('12\t10\' - 6 ½"\t4').piezas[0].longitudM, 3.2131);
});

test('mil barras no se leen como una', () => {
  const lee = (...n) => { const r = leerTabla(n.map((x) => `12\t3.2\t${x}`).join('\n')); return [r.piezas.map((p) => p.cantidad), r.errores]; };
  for (const x of ['1,500', '1.500', '1 500', '1500']) assert.deepEqual(lee(x), [[1500], []], x);
  // Sola, puede ser 1 con tres decimales: se pregunta. Con otra cantidad sin decimales al lado, son millares.
  for (const x of ['1,000', '12.000']) assert.deepEqual(lee(x, '2.000'), [[], [{ fila: 1, codigo: 'numero_ambiguo' }, { fila: 2, codigo: 'numero_ambiguo' }]], x);
  assert.deepEqual(lee('1,000', '350', '12.000'), [[1000, 350, 12000], []]);
  assert.deepEqual(lee('1.5'), [[], [{ fila: 1, codigo: 'cantidad_invalida' }]]);
  assert.ok(TEXTOS.es.errores.numero_ambiguo && TEXTOS.en.errores.numero_ambiguo);
});

test('entiende celdas copiadas entre comillas', () => {
  assert.deepEqual(leerTabla('"1/2"""\t3.2\t4\t"V-1, eje A"').piezas, [{ diametroMm: 12.7, longitudM: 3.2, cantidad: 4, marca: 'V-1, eje A' }]);
});

test('devuelve las barras con el nombre que les puso el cliente, y de qué marca es cada corte', () => {
  const r = leerTabla('1/2 3.2 4 V-1\n0.5" 3.2 2 V-2\n#3 1.1 5\nØ12 2 1 C-1\n1 3/8" 4 1\n1 1/2 in 3 1');
  assert.deepEqual(r.errores, []);
  assert.equal(nombreBarra(r.rotulos, 12.7), '1/2"');
  assert.equal(nombreBarra(r.rotulos, 9.5), '#3');        // el servidor puede redondear 9,53
  assert.equal(nombreBarra(r.rotulos, 35.81), '1 3/8"');
  assert.equal(nombreBarra(r.rotulos, 12), '');           // en mm no hace falta
  assert.deepEqual(marcasDe(r.piezas, 12.7, [3.2, 3.2, 2]), [[3.2, 'V-1, V-2']]);
  assert.deepEqual(marcasDe(r.piezas, 9.53, [1.1]), []);
  assert.deepEqual(leerTabla('Ø 12 2.5 4 V 1\n12 mm 2.5 4\n# 4 2.5 4').piezas.map((p) => [p.diametroMm, p.cantidad, p.marca]), [[12, 4, 'V 1'], [12, 4, ''], [12.7, 4, '']]);
});

test('las barras de un modelo en pulgadas se nombran como se compran', async () => {
  const { comoSeCompra } = await import('../app-v2/src/cuenta/leerTabla.js');
  for (const [mm, s] of [[6.35, '1/4"'], [9.5, '3/8"'], [9.525, '3/8"'], [12.7, '1/2"'], [15.875, '5/8"'], [15.9, '5/8"'], [19.1, '3/4"'], [22.2, '7/8"'], [25.4, '1"'], [28.65, '1 1/8"'], [32.26, '1 1/4"'], [35.8, '1 3/8"'], [43, '1 3/4"'], [57.3, '2 1/4"']]) {
    assert.equal(comoSeCompra(mm), s);
    assert.ok(Math.abs(diametro(s) - mm) < 0.08, s);   // y se vuelve a leer igual
  }
  for (const mm of [6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40]) assert.equal(comoSeCompra(mm), String(mm));
});

test('lo que no cabe en la varilla se dice con sus metros, en pantalla y en el Excel', async () => {
  const { faltanEn } = await import('../app-v2/src/cuenta/acero.js');
  const { hojasDespiece } = await import('../app-v2/src/cuenta/excelDespiece.js');
  const { TEXTOS } = await import('../app-v2/src/cuenta/textos.js');
  const plan = { barraM: 12, diametros: [], noCaben: [{ marca: '', diametroMm: 14, longitudM: 12.091, cantidad: 2 }, { marca: '', diametroMm: 12, longitudM: 15.656, cantidad: 21 }] };
  const f = (v, dec) => v.toFixed(dec);
  assert.deepEqual(faltanEn(plan, f), { m: '353.0', v: '12', lista: '21 × Ø 12 mm × 15.66 m; 2 × Ø 14 mm × 12.09 m' });
  assert.equal(faltanEn(plan, f, {}, 1).lista, '21 × Ø 12 mm × 15.66 m…');
  assert.equal(faltanEn(plan, f, { 12: '#4' }, 1).lista, '21 × Ø #4 × 15.66 m…');
  const [resumen] = hojasDespiece({ planes: [plan], catalogo: 'Perú', piezas: [] }, TEXTOS.es.despiece);
  assert.ok(resumen.data.some((r) => /^El plan no incluye 353\.0 m de barras más largas que la varilla de 12 m: 21 × /.test(r[0]?.value)));
});

test('Excel del despiece: un plan de corte por varilla y listo para imprimir', async () => {
  const { hojasDespiece } = await import('../app-v2/src/cuenta/excelDespiece.js');
  const { libro } = await import('../app-v2/src/cuenta/libro.js');
  const patron = { veces: 30, cortesM: [3.2, 1.42, 1.42], restoM: 2.96 };
  const x = { diametroMm: 12.7, piezas: 90, metrosDemandados: 181.2, kgPorMetro: 0.994, kg: 180.1, barras: 30, chatarraM: 1, porcentajeChatarra: 0.4, retazoReutilizableM: 88.8, patrones: [patron] };
  const plan = (barraM) => ({ barraM, barras: 30, metrosDemandados: 181.2, kg: 180.1, chatarraM: 1, porcentajeChatarra: 0.4, retazoReutilizableM: 88.8, diametros: [x], noCaben: [] });
  const salida = { planes: [plan(9), plan(11.9)], catalogo: 'Perú', rotulos: { 12.7: '1/2"' }, piezas: [{ marca: 'V-1', diametroMm: 12.7, longitudM: 3.2, cantidad: 30 }] };
  const hojas = hojasDespiece(salida, TEXTOS.es.despiece, ['Torre <A> & "B"', '1 de enero de 2027']);
  assert.deepEqual(hojas.map((h) => h.sheet), ['Resumen', 'Cortes 9 m', 'Cortes 11.9 m']);
  // 30 varillas enteras de 9 m de 1/2": 30 × 9 × 0.994 = 268.38 kg, aunque las piezas pesen 180.1.
  const r = hojas[0].data.map((f) => f.map((c) => c.value)), compra = r.findLastIndex((f) => f.includes('kg a comprar'));
  for (const fila of [1, 2]) assert.equal(r[compra + fila][r[compra].indexOf('kg a comprar')].toFixed(2), '268.38');
  const filas = hojas[2].data.map((f) => f.map((c) => c.value));
  assert.deepEqual(filas.slice(0, 4), [['Plan de corte con varillas de 11.9 m'], ['Torre <A> & "B"'], ['1 de enero de 2027'], []]);
  assert.deepEqual(filas.slice(4, 7), [['Barra', 'Ø mm', 'Varillas', 'Cortes de cada varilla (m)', 'Sobra (m)', 'Marcas'],
    ['1/2"', 12.7, 30, '3.200 + 2 × 1.420', 2.96, '3.200: V-1'], [undefined, 'Total', 30, undefined, undefined, undefined]]);
  // Lo que lleva el archivo: a lo ancho de la página, con la cabecera repetida y el número de página.
  const xml = abrirZip(Buffer.from(await (await libro(hojas)).arrayBuffer()));
  const hoja = xml['xl/worksheets/sheet2.xml'];
  assert.match(hoja, /<sheetPr><pageSetUpPr fitToPage="1"\/><\/sheetPr><dimension/);
  assert.match(hoja, /<pageSetup [^>]*orientation="landscape"[^>]*fitToHeight="0"/);
  assert.match(hoja, /<oddFooter>&amp;LBIMS · bimsaddin\.com&amp;R&amp;P \/ &amp;N<\/oddFooter>/);
  assert.match(xml['xl/workbook.xml'], /<definedName name="_xlnm\.Print_Titles" localSheetId="2">'Cortes 11\.9 m'!\$5:\$5<\/definedName><\/definedNames>/);
});

function abrirZip(b) {
  const r = {}; let p = b.readUInt32LE(b.lastIndexOf('PK\x05\x06') + 16);
  while (b.readUInt32LE(p) === 0x02014b50) {
    const [metodo, largo, nombre, extra, nota, en] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)];
    const desde = en + 30 + b.readUInt16LE(en + 26) + b.readUInt16LE(en + 28), dentro = b.subarray(desde, desde + largo);
    r[b.toString('utf8', p + 46, p + 46 + nombre)] = (metodo ? inflateRawSync(dentro) : dentro).toString('utf8');
    p += 46 + nombre + extra + nota;
  }
  return r;
}

test('al traer otro modelo cambia el nombre que puso el anterior, no el que escribió el cliente', async () => {
  const { nombreTras } = await import('../app-v2/src/cuenta/acero.js');
  const deB = { nombre: 'B', delModelo: 'B' };
  assert.deepEqual(nombreTras('', '', 'B'), deB);
  assert.deepEqual(nombreTras('A', 'A', 'B'), deB);
  assert.deepEqual(nombreTras('Edificio Lima', 'A', 'B'), {});
  assert.deepEqual(nombreTras('A', 'A', ''), {});   // un despiece pegado a mano, sin nombre
});

test('varias hojas seguidas: el título de cada una no es un error, una barra a medias sí', () => {
  const hoja = (n, ...f) => [`Losa ${n}`, 'Fecha\t15/03/2024', 'Ø\tMarca\tLongitud (m)\tCantidad', ...f];
  const lee = (...h) => { const r = leerTabla(h.flat().join('\n'), 'm'); return [r.piezas.length, r.errores]; };
  assert.deepEqual(lee(hoja(1, '1/2"\tL-1\t3.20\t40'), hoja(2, '3/8"\tL-2\t2.10\t15')), [2, []]);
  assert.deepEqual(lee(hoja(1, '1/2"\tL-1\t3.20\t40', '1/2"\tL-1\t\t'), hoja(2, '3/8"\tL-2\t2.10\t15')), [2, [{ fila: 5, codigo: 'longitud_invalida' }]]);
  assert.deepEqual(lee(hoja(1, '1/2"\tL-1\t3.20\t40', '\tL-1\t4.10\t8'), hoja(2, '3/8"\tL-2\t2.10\t15')), [2, [{ fila: 5, codigo: 'diametro_invalido' }]]);
});

test('lee la planilla de armadura de BIMS 1.3.7, también las barras por metros corridos', () => {
  const fila = (...x) => x.join('\t');
  const hoja = ['Planilla de armadura', 'Edificio Los Álamos  ·  V-101', 'Fecha: 02/01/2027   Revisión: B', '',
    fila('Marca', 'Grupo', 'Capa', 'Ø (mm)', 'Acero', 'Por grupo', 'Veces', 'Total', 'Long. (mm)', 'Total (m)', 'kg/m', 'Peso (kg)', 'Forma', 'A', 'B', 'Mandril (mm)', 'Comentario', 'Croquis (mm)'),
    fila('01', 'Losa', '1S', '12.7', 'A615 Gr60', '4', '2', '8', '3200', '25.6', '0.994', '25.45', '00', '3200', '', '', '', ''),
    fila('02', 'Losa', '1S', '9.5', 'A615 Gr60', '', '', '', '120000', '120', '0.56', '67.2', '00', '', '', '', '', ''),
    fila('Peso total', '', '', '', '', '', '', '', '', '', '', '92.65', '', '', '', '', '', '')];
  const { piezas, errores } = leerTabla(hoja.join('\n'), 'mm');
  assert.deepEqual(errores, []);
  assert.deepEqual(piezas.map((p) => [p.marca, p.diametroMm, p.longitudM, p.cantidad]), [['01', 12.7, 3.2, 8], ['02', 9.5, 120, 1]]);
  // En una lista cualquiera, una cantidad en blanco sigue siendo un error.
  assert.deepEqual(leerTabla('12\t3200\t4', 'm').errores, [{ fila: 1, codigo: 'longitud_invalida' }]);
  assert.deepEqual(leerTabla('Ø (mm)\tLongitud (m)\tCantidad\n12\t3.2\t').errores, [{ fila: 2, codigo: 'cantidad_invalida' }]);
});
