// Cómo habla la cuenta con las funciones (app-v2/src/cuenta/api.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcular, llamar } from '../app-v2/src/cuenta/api.js';

const json = (status, cuerpo) => ({ ok: status < 400, status, json: async () => cuerpo });
/** Responde una cosa a cada petición; un Error = no hay red. */
function red(...respuestas) {
  const pedidas = [];
  global.fetch = async (ruta, { body }) => {
    pedidas.push(JSON.parse(body));
    const r = respuestas[pedidas.length - 1];
    if (r instanceof Error) throw r;
    return r;
  };
  return pedidas;
}
const ocupado = () => json(502, { error: 'servidor' });

test('si el servidor está ocupado se repite una vez, y en un edificio a medias, dos', async () => {
  let p = red(ocupado(), json(200, { areaM2: 1 }));
  assert.deepEqual(await calcular('despiece', { a: 1 }, false, [1]), { areaM2: 1 });
  assert.deepEqual(p, [{ tipo: 'despiece', datos: { a: 1 } }, { tipo: 'despiece', datos: { a: 1 } }]);

  p = red(ocupado(), ocupado(), ocupado());
  await assert.rejects(calcular('despiece', {}, false, [1]), { codigo: 'servidor' });
  assert.equal(p.length, 2);

  p = red(ocupado(), new TypeError('sin red'), json(200, { areaM2: 2 }));
  assert.deepEqual(await calcular('encofrado', {}, true, [1, 1]), { areaM2: 2 });
  assert.equal(p.at(-1).sigue, true);
});

test('no se repite lo que va a fallar igual ni lo que podría contarse dos veces', async () => {
  for (const [respuesta, codigo] of [
    [json(422, { error: 'longitud', fila: 3 }), 'longitud'], [json(429, { error: 'limite_dia', limite: 5 }), 'limite_dia'],
    [json(401, { error: 'sesion' }), 'sesion'], [new TypeError('sin red'), 'conexion'],
  ]) {
    const p = red(respuesta, json(200, {}));
    await assert.rejects(calcular('despiece', {}, false, [1]), { codigo });
    assert.equal(p.length, 1, codigo);
  }
});

test('una página de error que no es nuestra no se confunde con quedarse sin internet', async () => {
  red({ ok: false, status: 502, json: async () => { throw new SyntaxError('<html>'); } });
  await assert.rejects(llamar('/api/cuenta', {}), { codigo: 'interno', estado: 502 });
  red(new TypeError('sin red'));
  await assert.rejects(llamar('/api/cuenta', {}), { codigo: 'conexion' });
});
