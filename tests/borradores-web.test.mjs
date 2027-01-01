// Lo que la cuenta recuerda en el navegador (app-v2/src/cuenta/recordar.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const skip = !fs.existsSync(new URL('../app-v2/node_modules/react', import.meta.url)) && 'faltan las dependencias de app-v2';
const almacen = (datos) => {
  const m = { ...datos };
  const metodos = { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } };
  for (const [k, value] of Object.entries(metodos)) Object.defineProperty(m, k, { value });   // no salen en Object.keys
  return m;
};

test('otra persona en el mismo navegador no hereda el proyecto; la misma, sí', { skip }, async () => {
  const { borradoresDe, olvidarBorradores } = await import('../app-v2/src/cuenta/recordar.js');
  const antes = { bims_borrador_de: '"ana@obra.pe"', bims_borrador_despiece: '{"lista":"x"}', bims_presupuesto_PE: '{}', otra: '1' };
  global.localStorage = almacen(antes);
  borradoresDe('ana@obra.pe');
  assert.deepEqual({ ...localStorage }, antes);
  borradoresDe('luis@obra.pe');
  assert.deepEqual({ ...localStorage }, { bims_borrador_de: '"luis@obra.pe"', bims_presupuesto_PE: '{}', otra: '1' });
  olvidarBorradores();   // al cerrar sesión: los precios se quedan
  assert.deepEqual(Object.keys(localStorage).sort(), ['bims_presupuesto_PE', 'otra']);
  delete global.localStorage;
  borradoresDe('ana@obra.pe'); olvidarBorradores();   // sin almacenamiento no falla
});
