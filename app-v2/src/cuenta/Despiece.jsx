import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { leerTabla, marcasDe, nombreBarra, UNIDADES } from './leerTabla.js';
import { numero } from './numero.js';
import { leerPesos } from './leerPesos.js';
import { aceroDe, cortesTexto, faltanEn, kgCompra, nombreTras, pesosUsados, sinPeso } from './acero.js';
import { hoyEn, poner, region } from './textos.js';
import { Aviso, Boton, Campo, FilaMovil, MOVIL, Tarjeta, claseCampo } from './piezas.jsx';
import { useBorrador } from './recordar.js';

const MAX_ERRORES = 5;

// El plan que compra menos metros, entre los que admiten todas las piezas.
const masCorto = (planes) => planes.filter((p) => !p.noCaben.length)
  .reduce((m, p) => (!m || p.metrosComprados < m.metrosComprados ? p : m), null);

/** @param traido {{ lista, nombre }} las barras del modelo, en mm, al pulsar «Llevarlas al despiece». */
export default function Despiece({ t, lang, pedir, alFallar, traido, alPresupuestar }) {
  const d = t.despiece;
  const id = useId();
  const [datos, setDatos] = useBorrador('despiece', { nombre: '', delModelo: '', lista: '', unidad: 'm', barras: '9 12', retazo: '1', catalogo: 'peru', pesos: '' });
  const { nombre, lista, unidad, barras, retazo, catalogo, pesos } = datos;
  const [errores, setErrores] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [salida, setSalida] = useState(null);
  const [elegida, setElegida] = useState(null);
  const refResultado = useRef(null), refAviso = useRef(null), enfocar = useRef(false);

  // Un resultado que ya no corresponde a lo escrito confunde: se quita al editar.
  const poner1 = (cambios) => { setDatos((x) => ({ ...x, ...cambios })); setSalida(null); };
  // Si lo pegado dice «Longitud (mm)», se elige mm: el cliente lo ve y puede cambiarlo.
  const pegar = (v) => {
    const suya = v.length > lista.length + 20 && leerTabla(v, unidad).errores[0]?.unidad;
    poner1({ lista: v, ...(suya && { unidad: suya }) });
  };
  useEffect(() => {
    if (!traido) return;
    poner1({ lista: traido.lista, unidad: 'mm', ...nombreTras(nombre, datos.delModelo, traido.nombre) }); setErrores([]);
    enfocar.current = true;
  }, [traido]);
  // El aviso no existe hasta que la lista cambia: el foco espera a que se dibuje.
  useEffect(() => { if (enfocar.current && refAviso.current) { enfocar.current = false; refAviso.current.focus({ preventScroll: true }); } });
  const deFila = (codigo, fila) => poner(t.errores.fila, { fila, error: t.errores[codigo] });

  async function calcular(ev) {
    ev.preventDefault();
    setErrores([]); setSalida(null);
    const tabla = leerTabla(lista, unidad);
    const barrasM = barras.trim().split(/[\s;]+/).map(numero);
    const retazoUtilM = numero(retazo);
    const fallos = tabla.errores.slice(0, MAX_ERRORES).map((e) => deFila(e.codigo, e.fila));
    if (tabla.errores.length > MAX_ERRORES) fallos.push(poner(t.errores.masFilas, { n: tabla.errores.length - MAX_ERRORES }));
    if (!tabla.piezas.length && !fallos.length) fallos.push(t.errores.sin_piezas);
    if (barrasM.some((b) => !(b >= 1 && b <= 30))) fallos.push(t.errores.barra_invalida);
    if (!(retazoUtilM >= 0)) fallos.push(t.errores.retazo_invalido);
    const suyos = catalogo === 'propios' ? leerPesos(pesos) : null;
    if (suyos && (suyos.errores.length || !suyos.pesos.length)) fallos.push(suyos.errores.length ? poner(t.errores.pesos_linea, { n: suyos.errores.slice(0, MAX_ERRORES).join(', ') }) : t.errores.sin_pesos);
    if (fallos.length) return setErrores(fallos);

    setOcupado(true);
    try {
      // Con pesos propios, lo que no esté en su tabla va con el teórico: igual que en BIMS.
      const r = await pedir('despiece', { piezas: tabla.piezas, barrasM, retazoUtilM, catalogo: suyos ? 'teorico' : catalogo, pesos: suyos?.pesos });
      // Con el nombre de los pesos en el idioma de la página, y las barras y marcas como las escribió.
      setSalida({ ...r, catalogo: suyos?.nombre || d.catalogos[catalogo], sinPeso: catalogo === 'teorico' ? [] : sinPeso(r.planes), rotulos: tabla.rotulos, piezas: tabla.piezas });
      setElegida((masCorto(r.planes) || r.planes[0]).barraM);
      requestAnimationFrame(() => refResultado.current?.focus());
    } catch (e) {
      // El servidor cuenta filas de la tabla ya limpia: se traduce a la línea pegada.
      setErrores([e.fila ? deFila(e.codigo, tabla.filas[e.fila - 1]) : alFallar(e)].filter(Boolean));
    }
    setOcupado(false);
  }

  return (
    <Tarjeta titulo={d.titulo} className="mt-5">
      <p className="-mt-2 mb-5 text-sm text-slate-400">{d.desc}</p>
      {traido && lista === traido.lista && <p ref={refAviso} tabIndex={-1} className="mb-5 rounded-xl bg-brand-500/15 px-4 py-3 text-sm text-slate-200 outline-none">{d.traido}</p>}
      <form onSubmit={calcular}>
        <fieldset disabled={ocupado} className="grid min-w-0 gap-5 lg:grid-cols-[3fr_2fr]">
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
            <label htmlFor={`${id}-l`} className="text-sm font-semibold text-slate-200">{d.lista}</label>
            <button type="button" className="text-sm text-brand-300 underline hover:text-white" onClick={() => poner1({ lista: d.textoEjemplo, unidad: 'm' })}>{d.ejemplo}</button>
          </div>
          <textarea id={`${id}-l`} aria-describedby={`${id}-la`} rows={9} spellCheck={false} wrap="off" value={lista}
            onChange={(e) => pegar(e.target.value)} className={`${claseCampo} font-mono sm:text-sm`} style={{ tabSize: 12 }} />
          <p id={`${id}-la`} className="mb-4 mt-1 text-xs text-slate-400">{d.ayuda}</p>
          <Campo etiqueta={d.nombre} value={nombre} maxLength={120} onChange={(v) => setDatos((x) => ({ ...x, nombre: v }))} />
        </div>
        <div className="space-y-4">
          <div>
            <label htmlFor={`${id}-u`} className="mb-1.5 block text-sm font-semibold text-slate-200">{d.unidad}</label>
            <select id={`${id}-u`} value={unidad} onChange={(e) => poner1({ unidad: e.target.value })} className={claseCampo}>
              {UNIDADES.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
          <Campo etiqueta={d.barras} ayuda={d.barrasAyuda} value={barras} onChange={(v) => poner1({ barras: v })} />
          <Campo etiqueta={d.retazo} ayuda={d.retazoAyuda} inputMode="decimal" value={retazo} onChange={(v) => poner1({ retazo: v })} />
          <div>
            <label htmlFor={`${id}-c`} className="mb-1.5 block text-sm font-semibold text-slate-200">{d.pesos}</label>
            <select id={`${id}-c`} value={catalogo} onChange={(e) => poner1({ catalogo: e.target.value })} className={claseCampo}>
              {Object.entries(d.catalogos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {catalogo === 'propios' && (
            <div>
              <label htmlFor={`${id}-pp`} className="mb-1.5 block text-sm font-semibold text-slate-200">{d.misPesos}</label>
              <textarea id={`${id}-pp`} aria-describedby={`${id}-ppa`} rows={5} spellCheck={false} value={pesos} placeholder={'3/8" = 0.560\n1/2" = 0.994'}
                onChange={(e) => poner1({ pesos: e.target.value })} className={`${claseCampo} font-mono sm:text-sm`} />
              <p id={`${id}-ppa`} className="mt-1 text-xs text-slate-400">{d.misPesosAyuda}</p>
            </div>
          )}
        </div>
        <div className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-4">
            <Boton disabled={ocupado}>{ocupado ? d.calculando : d.calcular}</Boton>
            <p className="min-w-0 flex-1 basis-64 text-xs text-slate-400">{d.envio}</p>
          </div>
          {errores.length > 0 && <Aviso tipo="error" className="mt-4">{errores.map((e) => <p key={e}>{e}</p>)}</Aviso>}
        </div>
        </fieldset>
      </form>
      {salida && <div ref={refResultado} tabIndex={-1} className="outline-none"><Resultado t={t} lang={lang} salida={salida} nombre={nombre.trim()} elegida={elegida} setElegida={setElegida} alPresupuestar={alPresupuestar} /></div>}
    </Tarjeta>
  );
}

function Resultado({ t, lang, salida, nombre, elegida, setElegida, alPresupuestar }) {
  const d = t.despiece;
  const [error, setError] = useState('');
  const reg = region(lang);
  const n = (v, dec = 0) => v.toLocaleString(reg, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const mejor = salida.planes.length > 1 ? masCorto(salida.planes) : null;
  const plan = salida.planes.find((p) => p.barraM === elegida);
  const piezas = plan?.diametros.reduce((s, x) => s + x.piezas, 0);
  const largo = (m) => n(m, Number.isInteger(m) ? 0 : 2);
  const mm = (v) => `${n(v, Number.isInteger(v) ? 0 : 1)} mm`;
  const barra = (v) => { const r = nombreBarra(salida.rotulos, v); return r ? `${r} (${mm(v)})` : mm(v); };

  const menudo = (x) => <FilaMovil columnas={3} datos={[[d.cols.piezas, n(x.piezas)], [d.cols.metros, n(x.metrosDemandados, 1)], [d.cols.kg, n(x.kg, 1)], [d.cols.chatarra, n(x.porcentajeChatarra, 2)]]} />;

  async function excel() {
    setError('');
    try {
      const [{ descargar }, { hojasDespiece }] = await Promise.all([import('./libro.js'), import('./excelDespiece.js')]);
      await descargar(hojasDespiece(salida, d, [nombre, hoyEn(lang)]), [d.archivo, nombre].filter(Boolean).join(' - '));
    } catch (e) { console.error(e); setError(d.excelError); }
  }

  return (
    <div className="mt-8 border-t border-white/10 pt-6">
      <h3 className="font-display text-lg font-bold text-white">{d.resultado}</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {salida.planes.map((p) => (
          <button key={p.barraM} type="button" aria-pressed={p.barraM === elegida} onClick={() => setElegida(p.barraM)}
            className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${p.barraM === elegida ? 'border-brand-400 bg-brand-500/10' : 'border-white/15 hover:border-white/40'}`}>
            <span className="block text-sm font-semibold text-slate-300">{poner(d.varilla, { m: largo(p.barraM) })}</span>
            <span className="mt-1 block font-display text-2xl font-bold text-white">{n(p.barras)} <span className="text-base font-semibold">{d.comprar}</span></span>
            {p.esMinimo && !p.noCaben.length && <span className="mt-1 block text-sm text-slate-300">{d.minimo}</span>}
            <span className="mt-2 block text-sm">{d.comprados}: {n(p.metrosComprados, 1)}</span>
            <span className="block text-sm">{d.chatarra}: {n(p.porcentajeChatarra, 2)} %</span>
            <span className="block text-sm">{d.retazos}: {n(p.retazoReutilizableM, 1)} m</span>
            {p === mejor && <span className="mt-2 block text-sm font-semibold text-accent-green">{d.menos}</span>}
            {p.noCaben.length > 0 && <span className="mt-2 block text-sm font-semibold text-accent-amber">{poner(d.noCaben, { n: p.noCaben.length })}</span>}
          </button>
        ))}
      </div>

      {plan && (
        <>
          {plan.noCaben.length > 0 && <Aviso className="mt-5">{poner(d.faltanBarras, faltanEn(plan, n, salida.rotulos))}</Aviso>}
          <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label={d.resultado}>
            <table className="w-full text-right text-sm tabular-nums sm:min-w-[42rem]">
              <thead className="text-slate-400"><tr>
                {Object.entries(d.cols).map(([k, c]) => <th key={k} scope="col" className={`px-2 py-2 font-semibold ${k === 'diametro' ? 'text-left' : k === 'varillas' || k === 'compra' ? '' : MOVIL}`}>{c}</th>)}
              </tr></thead>
              <tbody>
                {plan.diametros.map((x) => (
                  <Fragment key={x.diametroMm}><tr className="border-t border-white/10">
                    <th scope="row" className="px-2 py-2 whitespace-nowrap text-left font-semibold text-white">{barra(x.diametroMm)}</th>
                    <td className={`px-2 ${MOVIL}`}>{n(x.piezas)}</td><td className={`px-2 ${MOVIL}`}>{n(x.metrosDemandados, 1)}</td><td className={`px-2 ${MOVIL}`}>{n(x.kgPorMetro, 3)}</td>
                    <td className={`px-2 ${MOVIL}`}>{n(x.kg, 1)}</td><td className="px-2 text-white">{n(x.barras)}</td><td className="px-2 text-white">{n(kgCompra(x, plan.barraM), 1)}</td><td className={`px-2 ${MOVIL}`}>{n(x.porcentajeChatarra, 2)}</td>
                  </tr>{menudo(x)}</Fragment>
                ))}
                <tr className="border-t border-white/30 font-bold text-white">
                  <th scope="row" className="px-2 py-2 text-left">{d.total}</th>
                  <td className={`px-2 ${MOVIL}`}>{n(piezas)}</td><td className={`px-2 ${MOVIL}`}>{n(plan.metrosDemandados, 1)}</td><td className={MOVIL} />
                  <td className={`px-2 ${MOVIL}`}>{n(plan.kg, 1)}</td><td className="px-2 text-white">{n(plan.barras)}</td><td className="px-2 text-white">{n(plan.diametros.reduce((s, x) => s + kgCompra(x, plan.barraM), 0), 1)}</td><td className={`px-2 ${MOVIL}`}>{n(plan.porcentajeChatarra, 2)}</td>
                </tr>{menudo({ ...plan, piezas })}
              </tbody>
            </table>
          </div>

          <h4 className="mt-6 font-display font-bold text-white">{d.cortes}</h4>
          {plan.diametros.map((x) => {
            const faltan = (x.patronesTotal ?? x.patrones.length) - x.patrones.length;
            const marcas = marcasDe(salida.piezas, x.diametroMm, x.patrones.flatMap((p) => p.cortesM));
            return (
              <details key={x.diametroMm} className="mt-2 rounded-xl border border-white/10 px-4 py-3">
                <summary className="cursor-pointer font-semibold text-slate-200">Ø {barra(x.diametroMm)} · {n(x.barras)} {d.comprar}</summary>
                <div className="mt-2 max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={`Ø ${barra(x.diametroMm)}`}>
                  <table className="w-full text-sm tabular-nums">
                    <thead className="text-slate-400"><tr><th scope="col" className="py-1 pr-4 text-right font-semibold">{d.veces}</th><th scope="col" className="py-1 pr-4 text-left font-semibold">{d.corte}</th><th scope="col" className="py-1 text-right font-semibold">{d.resto}</th></tr></thead>
                    <tbody>{x.patrones.map((p, i) => (
                      <tr key={i} className="border-t border-white/10 align-top"><td className="py-1.5 pr-4 text-right text-white">{n(p.veces)}</td><td className="py-1.5 pr-4">{cortesTexto(p.cortesM, n)}</td><td className="py-1.5 text-right">{n(p.restoM, 3)}</td></tr>
                    ))}</tbody>
                  </table>
                  {marcas.length > 0 && <p className="mt-3 text-sm text-slate-400">{d.marcas}: {marcas.map(([l, m]) => `${n(l, 3)} → ${m}`).join(' · ')}</p>}
                  {faltan > 0 && <p className="mt-2 text-sm text-slate-400">{poner(d.faltan, { n: faltan })}</p>}
                </div>
              </details>
            );
          })}
        </>
      )}

      {plan && !plan.noCaben.length && (
        <Boton type="button" tono="suave" className="mt-6" onClick={() => alPresupuestar(aceroDe(plan), nombre)}>{d.presupuestar}</Boton>
      )}
      <div className="mt-6">
        {salida.completo
          ? <Boton type="button" onClick={excel}>{d.excel}</Boton>
          : <Aviso>{d.muestra} <a className="font-semibold underline hover:text-white" href={`${t.inicio}#precios`}>{t.licencia.comprar}</a></Aviso>}
        {error && <Aviso tipo="error" className="mt-3">{error}</Aviso>}
        <p className="mt-4 text-xs text-slate-400">{pesosUsados(salida, d, mm)} {d.aviso}</p>
      </div>
    </div>
  );
}
