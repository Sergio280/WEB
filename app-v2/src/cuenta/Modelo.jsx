import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { llamar } from './api.js';
import { CATEGORIAS, materialesIniciales } from './ifc/concreto.js';
import { MAX_BYTES, prepararEnvio } from './ifc/envio.js';
import { poner, region } from './textos.js';
import { Aviso, Boton, Tarjeta, claseCampo } from './piezas.jsx';

const MAX_MB = 200;

/** Lee el IFC en un worker, que se cierra al terminar para soltar su memoria. */
function leer(archivo, alAvanzar, refWorker) {
  return new Promise((si, no) => {
    const w = new Worker(new URL('./ifc/ifc.worker.js', import.meta.url), { type: 'module' });
    refWorker.current = w;
    const fin = (f, v) => { w.terminate(); f(v); };
    w.onmessage = ({ data }) => {
      if ('avance' in data) alAvanzar(data.avance);
      else if (data.modelo) fin(si, data.modelo);
      else fin(no, new Error(data.error));
    };
    w.onerror = (e) => fin(no, new Error(e.message || 'worker'));
    archivo.arrayBuffer().then((b) => w.postMessage(b, [b]), (e) => fin(no, e));
  });
}

/** Lo que el presupuesto entiende: m² de encofrado y m³ de concreto por categoría. */
export const metradosDe = (categorias) => Object.fromEntries(CATEGORIAS.flatMap((c) => {
  const x = categorias.find((g) => g.categoria === c), dos = (v) => (v > 0 ? String(Math.round(v * 100) / 100) : '');
  return [[`enc_${c}`, dos(x ? x.costadosM2 + x.fondosM2 : 0)], [`con_${c}`, dos(x?.volumenM3)]];
}));

export default function Modelo({ t, lang, alFallar, alPresupuestar }) {
  const m = t.modelo;
  const id = useId();
  const [lectura, setLectura] = useState(null);      // null | 0..1
  const [modelo, setModelo] = useState(null);        // { nombre, elementos, plantas, escena }
  const [materiales, setMateriales] = useState(new Set());
  const [cambios, setCambios] = useState({});        // id del elemento → categoría elegida a mano ('' = no medir)
  const [planta, setPlanta] = useState('');
  const [verResto, setVerResto] = useState(true);
  const [verEncofrado, setVerEncofrado] = useState(true);
  const [elegido, setElegido] = useState(-1);
  const [salida, setSalida] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [sin3d, setSin3d] = useState(false);
  const refLienzo = useRef(null), refEscena = useRef(null), refWorker = useRef(null), refResultado = useRef(null);
  useEffect(() => () => refWorker.current?.terminate(), []);

  const elementos = modelo?.elementos;
  const categoriaDe = (e) => cambios[e.id] ?? e.categoria;
  const seMide = (e) => (e.id in cambios ? cambios[e.id] !== '' : CATEGORIAS.includes(e.categoria) && materiales.has(e.material));
  const enPlanta = (e) => planta === '' || e.planta === Number(planta);

  async function abrir(archivo) {
    if (!archivo) return;
    setError('');
    if (!/\.ifc$/i.test(archivo.name)) return setError(m.soloIfc);
    if (archivo.size > MAX_MB * 1024 * 1024) return setError(poner(m.pesado, { n: MAX_MB }));
    if (!(await archivo.slice(0, 400).text()).includes('ISO-10303-21')) return setError(m.ilegible);
    setModelo(null); setSalida(null); setElegido(-1); setCambios({}); setPlanta(''); setVerResto(true); setSin3d(false); setLectura(0);
    try {
      const [leido, escena] = await Promise.all([leer(archivo, setLectura, refWorker), import('./ifc/escena.js')]);
      if (!leido.elementos.length) throw new Error('vacío');
      setMateriales(materialesIniciales(leido.elementos));
      setModelo({ nombre: archivo.name.replace(/\.ifc$/i, ''), ...leido, escena });
    } catch (e) { console.error('[modelo]', e); setError(m.ilegible); }
    setLectura(null);
  }

  // ── La escena sigue al estado ──
  useEffect(() => {
    if (!modelo) return undefined;
    let escena;
    try {
      escena = modelo.escena.crearEscena(refLienzo.current, setElegido);
      escena.cargar(modelo.elementos);
      escena.centrar(() => true);
    } catch (e) { console.error('[modelo] 3D', e); setSin3d(true); return undefined; }
    refEscena.current = escena;
    return () => { refEscena.current = null; escena.destruir(); };
  }, [modelo]);
  useEffect(() => {
    if (!salida) { refEscena.current?.encofrar(null); return; }
    const indice = new Map(elementos.map((e, i) => [e.id, i]));
    refEscena.current?.encofrar(salida.panos, (i) => indice.get(salida.medidos[i].id));
  }, [modelo, salida]);
  useEffect(() => {
    refEscena.current?.mostrarEncofrado(verEncofrado);
    refEscena.current?.pintar((i) => {
      const e = elementos[i], mide = seMide(e);
      if (!enPlanta(e) || (!mide && !verResto)) return '';
      return i === elegido ? 'elegido' : mide ? 'concreto' : 'resto';
    });
  }, [modelo, materiales, cambios, planta, verResto, verEncofrado, elegido, salida]);

  // Un resultado que ya no corresponde a lo elegido confunde: se quita al cambiar algo.
  const al = (f) => (v) => { f(v); setSalida(null); };
  const marcar = al((nombre) => setMateriales((s) => { const n = new Set(s); if (!n.delete(nombre)) n.add(nombre); return n; }));
  const cambiarPlanta = al((v) => {
    setPlanta(v); setElegido(-1);
    refEscena.current?.centrar((i) => v === '' || elementos[i].planta === Number(v));
  });
  const recategorizar = al((c) => setCambios((s) => ({ ...s, [elementos[elegido].id]: c })));

  const lista = useMemo(() => {
    const cuenta = new Map();
    for (const e of elementos || []) if (e.categoria) cuenta.set(e.material, (cuenta.get(e.material) || 0) + 1);
    return [...cuenta].sort((a, b) => b[1] - a[1]);
  }, [elementos]);
  const aMedir = (elementos || []).filter((e) => seMide(e) && enPlanta(e));
  const porCategoria = CATEGORIAS.map((c) => [c, aMedir.filter((e) => categoriaDe(e) === c).length]).filter(([, n]) => n);

  async function calcular() {
    setError(''); setSalida(null); setOcupado(true);
    try {
      const { medidos, datos } = prepararEnvio(elementos.map((e) => ({ ...e, categoria: categoriaDe(e) })), seMide, enPlanta);
      const cuerpo = { tipo: 'encofrado', datos };
      if (JSON.stringify(cuerpo).length > MAX_BYTES) throw Object.assign(new Error(), { codigo: 'modelo_grande' });
      const r = await llamar('/api/calculo', cuerpo);
      setSalida({ ...r, medidos }); setVerEncofrado(true); setVerResto(false); setElegido(-1);
      requestAnimationFrame(() => refResultado.current?.focus({ preventScroll: true }));
    } catch (e) { setError(alFallar(e)); }
    setOcupado(false);
  }

  const reg = region(lang);
  const n = (v, dec = 2) => v.toLocaleString(reg, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const actual = elementos?.[elegido];
  const medida = actual && salida?.elementos?.[salida.medidos.findIndex((e) => e.id === actual.id)];
  const check = 'h-4 w-4 shrink-0 accent-brand-500';

  return (
    <Tarjeta titulo={m.titulo} className="mt-5">
      <p className="-mt-2 mb-5 text-sm text-slate-400">{m.desc}</p>
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); abrir(e.dataTransfer.files[0]); }}>
        <label htmlFor={`${id}-f`} className="mb-1.5 block text-sm font-semibold text-slate-200">{m.archivo}</label>
        <input id={`${id}-f`} type="file" accept=".ifc" disabled={lectura !== null} aria-describedby={`${id}-fa`}
          onChange={(e) => { abrir(e.target.files[0]); e.target.value = ''; }}
          className="block w-full cursor-pointer rounded-lg border border-dashed border-white/25 bg-ink-900 p-4 text-sm text-slate-300 file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-brand-600 file:px-4 file:py-2 file:text-sm file:font-bold file:text-white hover:border-white/50" />
        <p id={`${id}-fa`} className="mt-1 text-xs text-slate-400">{m.archivoAyuda}</p>
      </div>
      {lectura !== null && <p role="status" className="mt-4 text-sm text-slate-300">{poner(m.leyendo, { n: Math.round(lectura * 100) })}</p>}
      {error && <Aviso tipo="error" className="mt-4">{error}</Aviso>}

      {modelo && (
        <div className="mt-6 grid gap-5 lg:grid-cols-[5fr_3fr]">
          <div className="min-w-0">
            <p className="mb-2 break-words font-semibold text-white">{modelo.nombre}</p>
            {sin3d ? <Aviso>{m.sin3d}</Aviso> : (
              <>
                <div className="relative h-[55vh] max-h-[34rem] min-h-72 overflow-hidden rounded-xl border border-white/10 bg-ink-900">
                  <canvas ref={refLienzo} role="img" aria-label={poner(m.vista, { nombre: modelo.nombre })} className="block h-full w-full" />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <Boton type="button" tono="suave" onClick={() => refEscena.current.centrar((i) => enPlanta(elementos[i]) && (verResto || seMide(elementos[i])))}>{m.centrar}</Boton>
                  <label className="flex items-center gap-2"><input type="checkbox" className={check} checked={verResto} onChange={(e) => setVerResto(e.target.checked)} />{m.verResto}</label>
                  {salida?.panos && <label className="flex items-center gap-2"><input type="checkbox" className={check} checked={verEncofrado} onChange={(e) => setVerEncofrado(e.target.checked)} />{m.verEncofrado}</label>}
                </div>
                {salida?.panos && verEncofrado && (
                  <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-300">
                    {['costado', 'fondo'].map((k) => <span key={k} className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ background: modelo.escena.COLORES[k] }} />{m.leyenda[k]}</span>)}
                  </p>
                )}
                {salida && !salida.panos && <Aviso className="mt-3">{m.sinPanos}</Aviso>}
              </>
            )}
          </div>

          <div className="min-w-0 space-y-5">
            <div>
              <label htmlFor={`${id}-p`} className="mb-1.5 block text-sm font-semibold text-slate-200">{m.planta}</label>
              <select id={`${id}-p`} value={planta} onChange={(e) => cambiarPlanta(e.target.value)} className={claseCampo}>
                <option value="">{m.todo}</option>
                {modelo.plantas.map((p, i) => <option key={i} value={i}>{p.nombre}</option>)}
              </select>
            </div>
            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-sm font-semibold text-slate-200">{m.materiales}</legend>
              <div className="max-h-52 space-y-1.5 overflow-auto rounded-lg border border-white/10 p-3">
                {lista.length === 0 && <p className="text-sm text-slate-400">{m.sinEstructura}</p>}
                {lista.map(([nombre, cuantos]) => (
                  <label key={nombre} className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className={`${check} mt-0.5`} checked={materiales.has(nombre)} onChange={() => marcar(nombre)} />
                    <span className="min-w-0 flex-1 break-words">{nombre || m.sinMaterial}</span><span className="tabular-nums text-slate-400">{n(cuantos, 0)}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-400">{m.materialesAyuda}</p>
            </fieldset>

            <div className="rounded-xl border border-white/10 bg-ink-900 p-4 text-sm" aria-live="polite">
              {actual ? (
                <>
                  <p className="break-words font-semibold text-white">{actual.nombre || actual.tipo}</p>
                  <p className="mt-1 break-words text-slate-400">{[actual.material || m.sinMaterial, modelo.plantas[actual.planta]?.nombre].filter(Boolean).join(' · ')}</p>
                  {medida && <p className="mt-2 text-white">{poner(m.medida, { area: n(medida.costadosM2 + medida.fondosM2), volumen: n(medida.volumenM3) })}</p>}
                  <label htmlFor={`${id}-c`} className="mb-1.5 mt-3 block font-semibold text-slate-200">{m.medirComo}</label>
                  <select id={`${id}-c`} value={seMide(actual) ? categoriaDe(actual) : ''} onChange={(e) => recategorizar(e.target.value)} className={claseCampo}>
                    <option value="">{m.noMedir}</option>
                    {CATEGORIAS.map((c) => <option key={c} value={c}>{m.categorias[c]}</option>)}
                  </select>
                </>
              ) : <p className="text-slate-400">{m.elige}</p>}
            </div>

            <div>
              <p className="mb-3 text-sm text-slate-300">{porCategoria.length ? poner(m.seMediran, { lista: porCategoria.map(([c, k]) => `${m.categorias[c].toLowerCase()} (${n(k, 0)})`).join(', ') }) : m.nada}</p>
              <Boton type="button" disabled={ocupado || !aMedir.length} onClick={calcular}>{ocupado ? m.calculando : m.calcular}</Boton>
              <p className="mt-3 text-xs text-slate-400">{m.envio}</p>
            </div>
          </div>
        </div>
      )}

      {salida && <div ref={refResultado} tabIndex={-1} className="outline-none"><Resultado t={t} n={n} salida={salida} modelo={modelo} alPresupuestar={alPresupuestar} /></div>}
      <p className="mt-6 text-xs text-slate-500">{m.creditos} <a className="underline hover:text-white" href="/licencias-terceros.txt">web-ifc (MPL-2.0), three.js (MIT)</a></p>
    </Tarjeta>
  );
}

function Resultado({ t, n, salida, modelo, alPresupuestar }) {
  const m = t.modelo, c = m.cols;
  const [error, setError] = useState('');
  const suma = (f) => salida.categorias.reduce((s, x) => s + f(x), 0);

  async function excel() {
    setError('');
    try {
      const { libroEncofrado } = await import('./excelEncofrado.js');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await libroEncofrado(salida, salida.medidos, modelo.plantas, m));
      a.download = `${m.excelNombre} - ${modelo.nombre}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) { console.error(e); setError(t.despiece.excelError); }
  }
  const fila = (nombre, x, total) => (
    <tr key={nombre} className={total ? 'border-t border-white/30 font-bold text-white' : 'border-t border-white/10'}>
      <th scope="row" className="px-2 py-2 text-left font-semibold text-white">{nombre}</th>
      <td className="px-2">{n(x.elementos, 0)}</td><td className="px-2">{n(x.costadosM2)}</td><td className="px-2">{n(x.fondosM2)}</td>
      <td className="px-2 text-white">{n(x.costadosM2 + x.fondosM2)}</td><td className="px-2">{n(x.volumenM3)}</td>
    </tr>
  );
  return (
    <div className="mt-8 border-t border-white/10 pt-6">
      <h3 className="font-display text-lg font-bold text-white">{m.resultado}</h3>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
        {[[c.area, `${n(salida.areaM2)} m²`], [c.volumen, `${n(salida.volumenM3)} m³`]].map(([k, v]) => (
          <div key={k}><dt className="text-sm text-slate-400">{k}</dt><dd className="font-display text-2xl font-bold text-white">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label={m.resultado}>
        <table className="w-full min-w-[36rem] text-right text-sm tabular-nums">
          <thead className="text-slate-400"><tr>{[c.categoria, c.elementos, c.costados, c.fondos, c.area, c.volumen].map((x, i) => <th key={x} scope="col" className={`px-2 py-2 font-semibold ${i ? '' : 'text-left'}`}>{x}</th>)}</tr></thead>
          <tbody>
            {salida.categorias.map((x) => fila(m.categorias[x.categoria], x))}
            {salida.categorias.length > 1 && fila(m.total, { elementos: suma((x) => x.elementos), costadosM2: suma((x) => x.costadosM2), fondosM2: suma((x) => x.fondosM2), volumenM3: salida.volumenM3 }, true)}
          </tbody>
        </table>
      </div>
      {salida.abiertos.length > 0 && (
        <Aviso className="mt-4">{poner(m.abiertos, { n: salida.abiertos.length })} {salida.abiertos.slice(0, 5).map((i) => salida.medidos[i].nombre || salida.medidos[i].tipo).join('; ')}{salida.abiertos.length > 5 && '…'}</Aviso>
      )}
      {salida.volumenCompartidoM3 >= 0.01 && <p className="mt-4 text-sm text-slate-300">{poner(m.compartido, { n: n(salida.volumenCompartidoM3) })}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <Boton type="button" onClick={() => alPresupuestar(metradosDe(salida.categorias))}>{m.presupuestar}</Boton>
        {salida.completo && <Boton type="button" tono="suave" onClick={excel}>{m.excel}</Boton>}
      </div>
      <p className="mt-2 text-xs text-slate-400">{m.presupuestarAyuda}</p>
      {!salida.completo && <Aviso className="mt-4">{m.muestra} <a className="font-semibold underline hover:text-white" href={`${t.inicio}#precios`}>{t.licencia.comprar}</a></Aviso>}
      {error && <Aviso tipo="error" className="mt-3">{error}</Aviso>}
      <p className="mt-4 text-xs text-slate-400">{m.aviso}</p>
    </div>
  );
}
