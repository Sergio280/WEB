import { useEffect, useId, useRef, useState } from 'react';
import { ambiguo, numero, opciones } from './numero.js';
import { leerPartidas } from './leerPartidas.js';
import { cuantias, nombreTras } from './acero.js';
import { poner, region } from './textos.js';
import { Aviso, Boton, Campo, MOVIL, Tarjeta, claseCampo } from './piezas.jsx';
import { guardar, leerGuardado, useBorrador } from './recordar.js';

const MAX_ERRORES = 5;
const POR_REGION = ['PE', 'CO', 'MX', 'CL', 'EC', 'AR', 'ES', 'UY', 'PY', 'CR', 'GT', 'SV', 'PA', 'BO', 'VE', 'DO', 'HN', 'NI'];

// Los precios y porcentajes se quedan en este navegador, por país: nunca en el servidor.
// No son parte del proyecto: siguen ahí al empezar otro y al cerrar sesión.
const clave = (pais) => `bims_presupuesto_${pais}`;
const deSerie = (l) => (l.porcentaje == null ? '' : String(l.porcentaje));
const VACIO = { nombre: '', delModelo: '', metrados: {}, desperdicio: '5', usos: '6', otras: '' };

const paisInicial = (lang) => {
  const r = (navigator.languages || []).map((l) => l.split('-')[1]?.toUpperCase()).find((x) => POR_REGION.includes(x));
  return r || (lang === 'en' ? 'XX' : 'PE');   // XX = otro país: pide la moneda y el impuesto
};

function bajar(base64, nombre) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `${nombre}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** @param traido {{ de, metrados, desperdicio?, nota? }} lo que llega del despiece o del modelo al pulsar «Usar en el presupuesto». */
export default function Presupuesto({ t, lang, pedir, alFallar, traido, activa }) {
  const d = t.presupuesto;
  const id = useId();
  const [pais, setPais] = useBorrador('pais', paisInicial(lang));
  const [cat, setCat] = useState(null);             // el catálogo, con `pais`: el país al que corresponde
  const [proyecto, setProyecto] = useBorrador('presupuesto', VACIO);
  const { nombre, metrados, desperdicio, usos, otras } = proyecto;
  const [moneda, setMoneda] = useState('');
  const [precios, setPrecios] = useState({});
  const [pct, setPct] = useState({});
  const [errores, setErrores] = useState([]);       // { texto, campo? }
  const [malos, setMalos] = useState(new Set());    // campos con error, hasta que se tocan
  const [ocupado, setOcupado] = useState('');
  const [salida, setSalida] = useState(null);
  const [intento, setIntento] = useState(0);
  const [nota, setNota] = useState('');             // lo que hay que corregir en ellos: sigue a la vista mientras se corrige
  const [avisado, setAvisado] = useState('');       // de dónde se acaban de traer metrados
  const [senalar, setSenalar] = useState(false);    // marcar los precios que faltan
  const refTitulo = useRef(null), refResultado = useRef(null), refFormulario = useRef(null);

  const mensaje = (e) => { const texto = alFallar(e); return texto ? [{ texto }] : []; };
  const corregido = (campo) => {
    if (!malos.has(campo)) return;
    const resto = new Set([...malos].filter((c) => c !== campo));
    setMalos(resto); setErrores((x) => (resto.size ? x.filter((e) => e.campo !== campo) : []));
  };

  // Cada país trae sus palabras, su moneda y su pie.
  useEffect(() => {
    if (!activa || cat?.pais === pais) return undefined;   // sin sesión espera a que se vuelva a entrar
    let vigente = true;
    setErrores([]); setMalos(new Set()); setSalida(null); setSenalar(false);
    pedir('presupuesto_catalogo', { pais, idioma: lang }).then((c) => {
      if (!vigente) return;
      const g = leerGuardado(clave(pais)) || {};
      setCat({ ...c, pais });
      setPrecios(g.precios || {});
      setMoneda(c.moneda || g.moneda || '');
      setPct(Object.fromEntries(c.pie.map((l) => [l.clave, g.pct?.[l.clave] ?? deSerie(l)])));
    }, (e) => {
      if (!vigente) return;
      // Un país que ya no existe (guardado de otra versión) no debe dejar la página sin salida.
      if (!cat && e.codigo === 'pais_invalido') { setPais(POR_REGION[0]); return; }
      setErrores(mensaje(e));
      if (cat) setPais(cat.pais);   // el formulario sigue siendo el del país anterior
    });
    return () => { vigente = false; };
  }, [pais, lang, intento, activa]);
  const cargando = cat?.pais !== pais;
  const cuantia = cuantias(metrados);
  const dec1 = (v) => v.toLocaleString(region(lang), { maximumFractionDigits: 1 });

  // Se recuerda según se escribe. De los porcentajes, solo los cambiados: si un país
  // sube su impuesto, quien no lo tocó recibe el nuevo.
  useEffect(() => {
    if (!cat) return;
    const cambiados = cat.pie.filter((l) => pct[l.clave] !== undefined && pct[l.clave] !== deSerie(l)).map((l) => [l.clave, pct[l.clave]]);
    guardar(clave(cat.pais), { precios, moneda, pct: Object.fromEntries(cambiados) });
  }, [cat, precios, pct, moneda]);

  useEffect(() => {
    if (!traido) return;
    setProyecto((x) => ({ ...x, ...nombreTras(x.nombre, x.delModelo, traido.nombre), metrados: { ...x.metrados, ...traido.metrados }, ...(traido.desperdicio != null && { desperdicio: String(traido.desperdicio) }) }));
    setSalida(null); setAvisado(traido.de);
    if (traido.de === 'modelo') setNota(traido.nota || '');
    refTitulo.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    refTitulo.current?.focus({ preventScroll: true });
  }, [traido]);

  // Un resultado que ya no corresponde a lo escrito confunde: se quita al editar.
  const al = (f) => (v) => { f(v); setSalida(null); };
  const delProyecto = (k) => al((v) => setProyecto((x) => ({ ...x, [k]: v })));
  const cambiar = (f) => (k, v) => { f((m) => ({ ...m, [k]: v })); setSalida(null); };
  const setMetrado = (k, v) => { setProyecto((x) => ({ ...x, metrados: { ...x.metrados, [k]: v } })); setSalida(null); setAvisado(''); };
  const hayAlgo = nombre.trim() || otras.trim() || Object.values(metrados).some((v) => String(v).trim());
  function vaciar() {
    if (!window.confirm(d.vaciarSeguro)) return;
    setProyecto(VACIO); setSalida(null); setErrores([]); setMalos(new Set()); setAvisado(''); setNota(''); setSenalar(false);
    refTitulo.current?.focus();
  }
  const conMetrado = (k) => numero(metrados[k]) > 0;
  const partidas = cat ? cat.capitulos.flatMap((c) => c.partidas) : [];
  const usados = new Set(partidas.filter((p) => conMetrado(p.codigo)).flatMap((p) => p.insumos));

  /** Lee el formulario. Con errores los muestra y devuelve null. */
  function leer() {
    const fallos = [];   // { texto, campo }: el campo se marca y el mensaje lleva hasta él
    const falla = (texto, campo) => fallos.push({ texto, campo });
    const sinDecimales = cat.decimales === 0;   // «9.000» pesos chilenos solo puede ser nueve mil
    const tabla = (valores, filas, nombreDe, enMiles) => Object.fromEntries(filas.flatMap((k) => {
      const s = String(valores[k] ?? '').trim();
      if (!s) return [];
      const dudoso = ambiguo(s), v = numero(dudoso && enMiles ? s.replace(/[.,]/, '') : s);
      if (!(v >= 0)) falla(poner(t.errores.dato, { nombre: nombreDe(k) }), k);
      else if (dudoso && !enMiles) { const [a, b] = opciones(s); falla(poner(t.errores.ambiguo, { valor: s, nombre: nombreDe(k), a, b }), k); }
      return [[k, v]];
    }));
    const nombrePartida = (k) => partidas.find((p) => p.codigo === k).nombre;
    const nombreInsumo = (k) => cat.insumos.find((i) => i.codigo === k).nombre;
    const m = tabla(metrados, partidas.map((p) => p.codigo), nombrePartida, false);
    const p = tabla(precios, [...usados], nombreInsumo, sinDecimales);
    const pcts = {};
    for (const l of cat.pie) {
      const v = numero(pct[l.clave]);
      if (!(v >= 0 && v <= 100)) falla(poner(t.errores.porcentaje, { nombre: l.nombre }), l.clave);
      pcts[l.clave] = v;
    }
    const merma = numero(desperdicio);
    if (usados.has('acero') && !(merma >= 0 && merma <= 50)) falla(t.errores.desperdicio_invalido, 'd');
    const vecesTablero = numero(usos);
    if (usados.has('tablero') && !(vecesTablero >= 1 && vecesTablero <= 200)) falla(t.errores.usos_invalidos, 'u');
    if (!cat.moneda && !/^[A-Za-z]{3}$/.test(moneda.trim())) falla(t.errores.moneda_invalida, 'moneda');
    const o = leerPartidas(otras, sinDecimales);
    for (const e of o.errores) falla(poner(t.errores.fila, { fila: e.fila, error: t.errores[e.codigo] }), 'otras');
    if (!fallos.length && !Object.values(m).some((v) => v > 0) && !o.partidas.length) falla(t.errores.sin_metrados);
    if (fallos.length) {
      setMalos(new Set(fallos.map((f) => f.campo)));
      setErrores([...fallos.slice(0, MAX_ERRORES), ...(fallos.length > MAX_ERRORES ? [{ texto: poner(t.errores.masDatos, { n: fallos.length - MAX_ERRORES }) }] : [])]);
      return null;
    }
    return { pais, idioma: lang, nombre, moneda, metrados: m, precios: p, porcentajes: pcts, desperdicioAcero: usados.has('acero') ? merma : null, usosTablero: usados.has('tablero') ? vecesTablero : null, adicionales: o.partidas };
  }

  async function enviar(tipo, alLlegar) {
    setErrores([]); setMalos(new Set());
    const datos = leer();
    if (!datos) return;
    setOcupado(tipo);
    try { alLlegar(await pedir(tipo, datos)); } catch (e) { setErrores(mensaje(e)); }
    setOcupado('');
  }
  const calcular = (ev) => {
    ev.preventDefault();
    setSalida(null);
    enviar('presupuesto', (r) => { setSalida(r); setSenalar(r.sinPrecio.length > 0); requestAnimationFrame(() => refResultado.current?.focus()); });
  };
  const excel = () => enviar('presupuesto_excel', (r) => bajar(r.archivo, nombre.trim().replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80) || d.archivo));

  // Etiqueta a la izquierda y número a la derecha: se recorre como una tabla.
  const dato = (k, nombreDato, unidad, valores, set, falta) => (
    <label key={k} className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="min-w-0 text-slate-200">{nombreDato} <span className="whitespace-nowrap text-slate-400">({unidad})</span></span>
      <input inputMode="decimal" autoComplete="off" value={valores[k] ?? ''} onChange={(e) => { corregido(k); set(k, e.target.value); }} data-campo={k} data-falta={falta || undefined} aria-invalid={malos.has(k) || undefined}
        className={`${claseCampo} !w-28 shrink-0 !px-2.5 !py-1.5 text-right tabular-nums sm:!w-32 ${malos.has(k) ? '!border-red-400' : falta ? '!border-accent-amber' : ''}`} />
    </label>
  );
  // Tras un cálculo incompleto se señalan los precios vacíos hasta que se llenan, aunque el resultado ya no esté.
  const faltaPrecio = (k) => senalar && !String(precios[k] ?? '').trim();
  const irA = (selector) => { const x = refFormulario.current?.querySelector(selector); x?.scrollIntoView({ block: 'center', behavior: 'instant' }); x?.focus({ preventScroll: true }); };
  const irAPrecios = () => irA('[data-falta]');
  const grupo = 'min-w-0 rounded-xl border border-white/10 p-4';
  const leyenda = 'px-1 text-sm font-semibold text-white';

  return (
    <Tarjeta className="mt-5">
      <h2 ref={refTitulo} tabIndex={-1} className="scroll-mt-4 font-display text-lg font-bold text-white outline-none">{d.titulo}</h2>
      <p className="mb-5 mt-2 text-sm text-slate-400">{d.desc}</p>
      {(avisado || nota) && <p role="status" className="mb-5 rounded-xl bg-brand-500/15 px-4 py-3 text-sm text-slate-200">{d.traidos[avisado]} {nota}</p>}
      {!cat && !errores.length && <p role="status" className="text-sm text-slate-400">{t.cargando}</p>}
      {cat && (
        <form ref={refFormulario} onSubmit={calcular} className="space-y-5" noValidate>
          {/* El país queda fuera de lo que se bloquea: con el teclado no se pierde el sitio. */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor={`${id}-p`} className="mb-1.5 block text-sm font-semibold text-slate-200">{d.pais}</label>
              <select id={`${id}-p`} value={pais} disabled={!!ocupado} onChange={(e) => setPais(e.target.value)} className={claseCampo}>
                {cat.paises.map((p) => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)}
              </select>
            </div>
            <Campo etiqueta={d.moneda} value={moneda} disabled={cargando || !!ocupado} onChange={(v) => { corregido('moneda'); al(setMoneda)(v); }} readOnly={!!cat.moneda} maxLength={3} data-campo="moneda" aria-invalid={malos.has('moneda') || undefined} className={`uppercase read-only:text-slate-400 ${malos.has('moneda') ? '!border-red-400' : ''}`} />
            <div className="sm:col-span-2"><Campo etiqueta={d.nombre} value={nombre} disabled={cargando || !!ocupado} onChange={delProyecto('nombre')} maxLength={200} /></div>
          </div>

          <fieldset disabled={cargando || !!ocupado} className="min-w-0 space-y-5">

          <div className="grid items-start gap-4 md:grid-cols-2">
            {[0, 2, 1].map((i) => cat.capitulos[i]).map((c) => (
              <fieldset key={c.nombre} className={grupo}>
                <legend className={leyenda}>{c.nombre}</legend>
                {c.partidas.map((p) => dato(p.codigo, p.nombre, p.unidad, metrados, setMetrado))}
                {c.partidas.some((p) => p.insumos.includes('tablero')) && (
                  <>
                    {dato('u', d.usos, d.vez, { u: usos }, (_, v) => delProyecto('usos')(v))}
                    <p className="mt-1 text-xs text-slate-400">{d.usosAyuda}</p>
                  </>
                )}
                {c.partidas.some((p) => p.codigo === 'ace_refuerzo') && (
                  <>
                    {dato('d', d.desperdicio, '%', { d: desperdicio }, (_, v) => delProyecto('desperdicio')(v))}
                    <p className="mt-1 text-xs text-slate-400">{d.desperdicioAyuda}</p>
                  </>
                )}
              </fieldset>
            ))}
            <fieldset className={grupo}>
              <legend className={leyenda}>{d.pie}</legend>
              {cat.pie.map((l) => dato(l.clave, l.nombre, '%', pct, cambiar(setPct)))}
            </fieldset>
          </div>
          {cuantia && <p className="text-sm text-slate-300">{d.cuantia} {[['acero', 'kg'], ['encofrado', 'm²']].filter(([k]) => cuantia[k]).map(([k, u]) => `${dec1(cuantia[k])} ${u} ${d.cuantias[k]}`).join(' · ')}. <span className="text-slate-400">{d.cuantiaAyuda}</span></p>}

          <fieldset className={grupo}>
            <legend className={leyenda}>{poner(d.precios, { moneda: moneda.toUpperCase() || '—' })}</legend>
            <p className="mb-2 text-xs text-slate-400">{cat.nota} {d.preciosAyuda}</p>
            {usados.size
              ? <div className="grid gap-x-8 md:grid-cols-2">{cat.insumos.filter((i) => usados.has(i.codigo)).map((i) => dato(i.codigo, i.nombre, i.unidad, precios, cambiar(setPrecios), faltaPrecio(i.codigo)))}</div>
              : <p className="text-sm text-slate-300">{d.sinPrecios}</p>}
          </fieldset>

          <div>
            <label htmlFor={`${id}-o`} className="mb-1.5 block text-sm font-semibold text-slate-200">{d.otras}</label>
            <textarea id={`${id}-o`} aria-describedby={`${id}-oa`} rows={4} spellCheck={false} wrap="off" value={otras} onChange={(e) => { corregido('otras'); delProyecto('otras')(e.target.value); }} data-campo="otras" aria-invalid={malos.has('otras') || undefined} className={`${claseCampo} font-mono sm:text-sm ${malos.has('otras') ? '!border-red-400' : ''}`} style={{ tabSize: 12 }} />
            <p id={`${id}-oa`} className="mt-1 text-xs text-slate-400">{d.otrasAyuda}</p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Boton>{cargando ? t.cargando : ocupado === 'presupuesto' ? d.calculando : d.calcular}</Boton>
            {hayAlgo && <Boton type="button" tono="suave" onClick={vaciar}>{d.vaciar}</Boton>}
            <p className="min-w-0 flex-1 basis-64 text-xs text-slate-400">{d.envio}</p>
          </div>
          </fieldset>
        </form>
      )}
      {!cat && errores.length > 0 && <Boton type="button" tono="suave" onClick={() => setIntento((n) => n + 1)}>{t.reintentar}</Boton>}
      {errores.length > 0 && <Aviso tipo="error" className="mt-4 space-y-1.5">{errores.map((e) => <p key={e.texto}>{e.campo ? <button type="button" className="text-left underline decoration-red-200/40 underline-offset-2 hover:text-white" onClick={() => irA(`[data-campo="${e.campo}"]`)}>{e.texto}</button> : e.texto}</p>)}</Aviso>}
      {salida && <div ref={refResultado} tabIndex={-1} className="outline-none"><Resultado t={t} lang={lang} salida={salida} excel={excel} ocupado={ocupado} irAPrecios={irAPrecios} /></div>}
    </Tarjeta>
  );
}

// En el móvil solo caben la partida y su importe: lo demás va debajo del nombre.

function Resultado({ t, lang, salida, excel, ocupado, irAPrecios }) {
  const d = t.presupuesto;
  const reg = region(lang);
  const n = (v, dec = 2) => v.toLocaleString(reg, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const plata = (v) => n(v, salida.decimales);
  const faltan = salida.sinPrecio.length;
  const linea = (nombre, importe, fuerte, pct) => (
    <div key={nombre} className={`flex justify-between gap-4 border-t border-white/10 px-2 py-2 ${fuerte ? 'font-bold text-white' : ''}`}>
      <dt>{nombre}{pct != null && ` (${n(pct, Number.isInteger(pct) ? 0 : 2)} %)`}</dt><dd>{plata(importe)}</dd>
    </div>
  );

  return (
    <div className="mt-8 border-t border-white/10 pt-6">
      <h3 className="font-display text-lg font-bold text-white">{d.resultado}</h3>
      {faltan > 0 && <Aviso className="mt-4"><p className="font-semibold">{d.incompleto}</p><p>{poner(d.faltan, { lista: salida.sinPrecio.join(', ') })}</p><button type="button" className="mt-2 font-semibold underline hover:text-white" onClick={irAPrecios}>{d.irPrecios}</button></Aviso>}
      <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label={d.resultado}>
        <table className="w-full text-right text-sm tabular-nums sm:min-w-[38rem]">
          <thead className="text-slate-400"><tr>
            {d.cols.map((c, i) => <th key={c} scope="col" className={`px-2 py-2 font-semibold ${i < 1 ? 'text-left' : i < 4 ? MOVIL : ''}`}>{c}{i > 2 && ` (${salida.moneda})`}</th>)}
          </tr></thead>
          {salida.capitulos.map((c) => (
            <tbody key={c.item}>
              <tr className="border-t border-white/30 font-bold text-white"><th scope="rowgroup" className="px-2 py-2 text-left">{c.item} {c.nombre}</th><td className={MOVIL} colSpan={3} /><td className="px-2">{plata(c.parcial)}</td></tr>
              {c.partidas.map((p) => (
                <tr key={p.item} className="border-t border-white/10">
                  <th scope="row" className="px-2 py-2 text-left font-normal text-slate-200"><span className="text-slate-400">{p.item}</span> {p.nombre}{p.incompleta && <span className="text-accent-amber"> · {d.incompleta}</span>}
                    <span className="block text-slate-400 sm:hidden">{n(p.metrado)} {p.unidad} × {plata(p.precioUnitario)}</span></th>
                  <td className={`px-2 ${MOVIL}`}>{p.unidad}</td><td className={`px-2 ${MOVIL}`}>{n(p.metrado)}</td><td className={`px-2 ${MOVIL}`}>{plata(p.precioUnitario)}</td><td className="px-2 max-sm:py-2 max-sm:align-top">{plata(p.parcial)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {/* Fuera de la tabla: en el móvil se ve sin desplazarse de lado. */}
      <dl className="text-sm tabular-nums sm:ml-auto sm:max-w-sm">
        {linea(d.directo, salida.costoDirecto, true)}
        {salida.pie.filter((l) => !l.esImpuesto).map((l) => linea(l.nombre, l.importe, false, l.porcentaje))}
        {linea(d.subtotal, salida.subtotal, true)}
        {salida.pie.filter((l) => l.esImpuesto).map((l) => linea(l.nombre, l.importe, false, l.porcentaje))}
      </dl>
      <p className="mt-3 flex flex-wrap justify-between gap-2 rounded-xl bg-brand-500/15 px-4 py-3 font-display text-xl font-bold text-white">
        <span>{faltan ? d.totalIncompleto : d.total}</span><span className="tabular-nums">{salida.moneda} {plata(salida.total)}</span>
      </p>
      <div className="mt-6">
        {salida.completo
          ? <Boton type="button" disabled={!!ocupado} onClick={excel}>{ocupado === 'presupuesto_excel' ? d.creando : d.excel}</Boton>
          : <Aviso>{d.muestra} <a className="font-semibold underline hover:text-white" href={`${t.inicio}#precios`}>{t.licencia.comprar}</a></Aviso>}
        <p className="mt-4 text-xs text-slate-400">{d.aviso}</p>
      </div>
    </div>
  );
}
