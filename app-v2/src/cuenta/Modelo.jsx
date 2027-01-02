import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CATEGORIAS, esPieza, familia, marcaDe, materialesIniciales, parecePrefabricada, sinMedir } from './ifc/concreto.js';
import { aligeradas, sobreLamina } from './ifc/losas.js';
import { medirModelo } from './ifc/envio.js';
import { abrirIfcZip } from './ifc/ifczip.js';
import { listaDeBarras } from './acero.js';
import { hoyEn, poner, region } from './textos.js';
import { Aviso, Boton, FilaMovil, MOVIL, Tarjeta, claseCampo } from './piezas.jsx';

const MAX_MB = 200, MAX_TAMANO = MAX_MB * 1024 * 1024;
const MAX_LISTA = 200;   // filas a la vez en la lista de elementos

// Una pieza con decenas de miles de caras y huecos puede no terminar nunca: tras 90 s se lee el modelo sin ella.
// No menos: las hay que tardan 40 s y salen bien.
const PULSO_MS = 5000, LENTO = 3, PULSOS = 18, MAX_SALTOS = 3;

/** Lee el IFC (Blob) en un worker, que se cierra al terminar para soltar su memoria. `refCancelar.current()` lo detiene. */
function leer(ifc, alAvanzar, refCancelar, alTardar) {
  return new Promise((si, no) => {
    const saltar = [];
    let w, reloj;
    const parar = () => { clearInterval(reloj); w.terminate(); };
    const fin = (f, v) => { refCancelar.current = null; parar(); f(v); };
    const empezar = () => {
      // Se cuentan pulsos y no la hora: si el equipo se suspende, al volver no se da nada por atascado.
      let pieza = null, pulsos = 0;
      w = new Worker(new URL('./ifc/ifc.worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => {
        if (pulsos >= LENTO) alTardar(saltar.length ? 'saltando' : '');
        pulsos = 0;
        if ('pieza' in data) pieza = data.pieza;
        else if ('avance' in data) { pieza = null; alAvanzar(data.avance); }
        else if (data.modelo) fin(si, data.modelo);
        else fin(no, new Error(data.error));
      };
      w.onerror = (e) => fin(no, new Error(e.message || 'worker'));
      reloj = setInterval(() => {
        if (pieza === null) return;
        if (++pulsos === LENTO) alTardar('lento');
        if (pulsos < PULSOS) return;
        saltar.push(pieza);
        if (saltar.length > MAX_SALTOS) return fin(no, new Error('atascado'));
        parar(); alAvanzar(0); alTardar('saltando'); empezar();
      }, PULSO_MS);
      w.postMessage({ ifc, saltar });
    };
    refCancelar.current = () => fin(no, new Error('cancelado'));
    empezar();
  });
}

/** Lo que el presupuesto entiende: m² de encofrado y m³ de concreto por categoría. */
export const metradosDe = (categorias) => Object.fromEntries(CATEGORIAS.flatMap((c) => {
  const x = categorias.find((g) => g.categoria === c), dos = (v) => (v > 0 ? String(Math.round(v * 100) / 100) : '');
  return [[`enc_${c}`, dos(x ? x.costadosM2 + x.fondosM2 : 0)], [`con_${c}`, dos(x?.volumenM3)]];
}));

const PREVIO = 'previo';   // no se mide, pero está ahí al vaciar y hace de molde
const MAX_PIEZAS = 40;   // en la lista de lo ya puesto: las más repetidas

export default function Modelo({ t, lang, pedir, alFallar, alPresupuestar, alDespiezar }) {
  const m = t.modelo;
  const id = useId();
  const [lectura, setLectura] = useState(null);      // null | 0..1
  const [espera, setEspera] = useState('');          // 'lento': una pieza tarda · 'saltando': se lee el modelo sin ella
  const [modelo, setModelo] = useState(null);        // { nombre, elementos, plantas, escena }
  const [materiales, setMateriales] = useState(new Set());
  const [puestos, setPuestos] = useState(new Set());      // materiales y piezas que ya están ahí al vaciar: tapan y no se miden
  const [cambios, setCambios] = useState({});        // id del elemento → categoría elegida a mano, '' (no medir) o PREVIO
  const [planta, setPlanta] = useState('');
  const [verResto, setVerResto] = useState(true);
  const [verEncofrado, setVerEncofrado] = useState(true);
  const [elegido, setElegido] = useState(-1);
  const [iguales, setIguales] = useState(false);     // cambiar a la vez todos los del mismo tipo
  const [busca, setBusca] = useState('');
  const [salida, setSalida] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [avance, setAvance] = useState('');          // «Calculando 2 de 5…» en los modelos que van por trozos
  const [error, setError] = useState('');
  const [sin3d, setSin3d] = useState(false);
  const refTurno = useRef(0);   // cada lectura tiene su turno: al cancelar, lo que llegue de la anterior ya no cuenta
  const refLienzo = useRef(null), refEscena = useRef(null), refCancelar = useRef(null), refResultado = useRef(null), refElegido = useRef(null);
  useEffect(() => () => refCancelar.current?.(), []);

  const elementos = modelo?.elementos;
  const categoriaDe = (e) => cambios[e.id] ?? e.categoria;
  const seMide = (e) => (e.id in cambios ? CATEGORIAS.includes(cambios[e.id]) : CATEGORIAS.includes(e.categoria) && materiales.has(e.material));
  const yaPuesto = (e) => (e.id in cambios ? cambios[e.id] === PREVIO : puestos.has(marcaDe(e)) && !materiales.has(marcaDe(e)) && (!!e.categoria || esPieza(e)));
  const enPlanta = (e) => planta === '' || e.planta === Number(planta);

  async function abrir(archivo) {
    if (!archivo || lectura !== null || ocupado) return;   // al soltar un archivo, el campo bloqueado no lo impide
    setError('');
    if (!/\.ifc(zip)?$/i.test(archivo.name)) return setError(m.soloIfc);
    const pesado = poner(m.pesado, { n: MAX_MB });
    if (archivo.size > MAX_TAMANO) return setError(pesado);
    const turno = ++refTurno.current, vale = () => turno === refTurno.current;
    let ifc = archivo;
    setLectura(0); setEspera('');
    try {
      if (/zip$/i.test(archivo.name)) ifc = await abrirIfcZip(await archivo.arrayBuffer(), MAX_TAMANO);
      if (!(await ifc.slice(0, 400).text()).includes('ISO-10303-21')) throw new Error('no es un IFC');
    } catch (e) { if (vale()) { setLectura(null); setError(e.codigo === 'pesado' ? pesado : m.ilegible); } return; }
    if (!vale()) return;
    setModelo(null); setSalida(null); setElegido(-1); setCambios({}); setPlanta(''); setBusca(''); setIguales(false); setVerResto(true); setSin3d(false);
    try {
      const [leido, escena] = await Promise.all([leer(ifc, setLectura, refCancelar, setEspera), import('./ifc/escena.js')]);
      if (!vale()) return;
      if (!leido.elementos.length && !leido.acero.barras.length) throw new Error('vacío');
      setMateriales(materialesIniciales(leido.elementos)); setPuestos(new Set());
      setModelo({ nombre: archivo.name.replace(/\.ifc(zip)?$/i, ''), ...leido, escena });
    } catch (e) { if (!vale()) return; console.error('[modelo]', e); setError(m.ilegible); }
    setLectura(null);
  }

  async function abrirEjemplo() {
    setError(''); setLectura(0);   // ya mientras se descarga: el botón desaparece y no se pide dos veces
    const turno = ++refTurno.current;
    try {
      const r = await fetch(`/ejemplo/edificio-${lang}.ifczip`);
      if (!r.ok) throw new Error(String(r.status));
      const datos = await r.arrayBuffer();
      if (turno === refTurno.current) abrir(new File([datos], `${m.ejemploNombre}.ifczip`));
    } catch { if (turno === refTurno.current) { setLectura(null); setError(t.errores.conexion); } }
  }

  const cancelar = () => { refTurno.current++; refCancelar.current?.(); setLectura(null); };

  // ── La escena sigue al estado ──
  useEffect(() => {
    if (!modelo?.elementos.length) return undefined;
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
  const alternar = (poner) => al((nombre) => poner((s) => { const n = new Set(s); if (!n.delete(nombre)) n.add(nombre); return n; }));
  const marcar = alternar(setMateriales), marcarPuesto = alternar(setPuestos);
  const cambiarPlanta = al((v) => {
    setPlanta(v); setElegido(-1);
    refEscena.current?.centrar((i) => v === '' || elementos[i].planta === Number(v));
  });
  const gemelos = useMemo(() => {
    if (!elementos?.[elegido]) return [];
    const f = familia(elementos[elegido]);
    return elementos.filter((e) => familia(e) === f);
  }, [elementos, elegido]);
  const recategorizar = al((c) => setCambios((s) => ({ ...s, ...Object.fromEntries((iguales ? gemelos : [elementos[elegido]]).map((e) => [e.id, c])) })));
  const elegirDeLista = (i) => { setElegido(i); if (!elementos[i].lejos) refEscena.current?.centrar((k) => k === i, 2.5); };

  const lista = useMemo(() => {
    const cuenta = new Map();
    for (const e of elementos || []) if (e.categoria) cuenta.set(e.material, (cuenta.get(e.material) || 0) + 1);
    return [...cuenta].sort((a, b) => b[1] - a[1]);
  }, [elementos]);
  const piezas = useMemo(() => {
    const cuenta = new Map();
    for (const e of elementos || []) if (esPieza(e) && marcaDe(e)) cuenta.set(marcaDe(e), (cuenta.get(marcaDe(e)) || 0) + 1);
    return [...cuenta].sort((a, b) => b[1] - a[1]).slice(0, MAX_PIEZAS);
  }, [elementos]);
  const otros = [...lista.filter(([nombre]) => !materiales.has(nombre)), ...piezas.filter(([nombre]) => !lista.some(([x]) => x === nombre))];
  const yaPuestos = otros.map(([nombre]) => nombre).filter((x) => puestos.has(x));
  const aMedir = (elementos || []).filter((e) => seMide(e) && enPlanta(e));
  // Concreto que no entra en la cuenta. Lo que el cliente ya ha decidido deja de avisarse.
  const aparte = (elementos || []).filter((e) => enPlanta(e) && !(e.id in cambios) && sinMedir(e, materiales));
  const gruposAparte = ['otros', 'pilotes'].map((g) => [g, aparte.filter((e) => sinMedir(e, materiales) === g).length]).filter(([, n]) => n);
  const revisar = (cuales) => { elegirDeLista(elementos.indexOf(cuales[0])); refElegido.current?.focus(); };
  const dejar = (cuales, como = '') => setCambios((s) => ({ ...s, ...Object.fromEntries(cuales.map((e) => [e.id, como])) }));
  const hechas = aMedir.filter((e) => parecePrefabricada(e) && !(e.id in cambios));
  const sueltos = (elementos || []).filter((e) => cambios[e.id] === PREVIO).length;
  const enSuelo = aMedir.filter((e) => e.suelo && !(e.id in cambios));
  const contarFondo = al(() => setCambios((s) => ({ ...s, ...Object.fromEntries(enSuelo.map((e) => [e.id, e.suelo])) })));
  const ligeras = useMemo(() => aligeradas((salida?.medidos || []).filter((e) => e.categoria === 'losas')), [salida]);
  const laminas = useMemo(() => (salida ? sobreLamina(salida) : { cuantas: 0 }), [salida]);
  const lejanos = aMedir.filter((e) => e.lejos && !(e.id in cambios));   // engordan el total sin que se vean
  const acero = useMemo(() => modelo && listaDeBarras(modelo.acero.barras, planta, t.despiece.textoEjemplo.split('\n')[0]), [modelo, planta]);
  const porCategoria = CATEGORIAS.map((c) => [c, aMedir.filter((e) => categoriaDe(e) === c).length]).filter(([, n]) => n);

  async function calcular() {
    setError(''); setSalida(null); setOcupado(true);
    try {
      const r = await medirModelo(elementos.map((e) => ({ ...e, categoria: categoriaDe(e) })), seMide, enPlanta,
        (datos, sigue) => pedir('encofrado', datos, sigue), (i, de) => setAvance(de > 1 ? poner(m.calculandoParte, { i, de }) : ''), undefined, yaPuesto);
      setSalida(r); setVerEncofrado(true); setVerResto(false); setElegido(-1);
      requestAnimationFrame(() => refResultado.current?.focus({ preventScroll: true }));
    } catch (e) { setError(alFallar(e)); }
    setOcupado(false); setAvance('');
  }

  const reg = region(lang);
  const n = (v, dec = 2) => v.toLocaleString(reg, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const notaLosas = [ligeras.macizas > 0 && poner(m.ligeras, { n: n(ligeras.macizas, 0), a: n(ligeras.volumen) }), ligeras.real > 0 && poner(m.ligerasCon, { b: n(ligeras.real, 1) }),
    ligeras.nervadas > 0 && poner(m.nervadas, { n: n(ligeras.nervadas, 0) }), laminas.cuantas > 0 && poner(m.laminas, { n: n(laminas.cuantas, 0), a: n(laminas.fondoM2, 1) })].filter(Boolean).join(' ');
  const actual = elementos?.[elegido];
  const medidas = useMemo(() => new Map((salida?.elementos || []).map((x, i) => [salida.medidos[i].id, x])), [salida]);
  const medida = actual && medidas.get(actual.id);
  // La misma elección que con el ratón, para quien usa teclado o busca un elemento por su nombre.
  const buscado = busca.trim().toLowerCase();
  const filas = (elementos || []).map((e, i) => [e, i]).filter(([e]) => (e.categoria || sinMedir(e, materiales)) && enPlanta(e) && (!buscado || `${e.nombre} ${e.tipo} ${e.material}`.toLowerCase().includes(buscado)));
  const check = 'h-4 w-4 shrink-0 accent-brand-500';

  const casillas = (filas, marcados, alMarcar) => (
    <div className="max-h-52 space-y-1.5 overflow-auto rounded-lg border border-white/10 p-3">
      {filas.map(([nombre, cuantos]) => (
        <label key={nombre} className="flex items-start gap-2 text-sm">
          <input type="checkbox" className={`${check} mt-0.5`} checked={marcados.has(nombre)} onChange={() => alMarcar(nombre)} />
          <span className="min-w-0 flex-1 break-words">{nombre || m.sinMaterial}</span><span className="tabular-nums text-slate-400">{n(cuantos, 0)}</span>
        </label>
      ))}
    </div>
  );

  const cajaAcero = acero?.cantidad > 0 && (
    <div className="rounded-xl border border-white/10 p-4 text-sm text-slate-300">
      <p>{poner(m.acero, { n: n(acero.cantidad, 0) })}{modelo.acero.sinLargo > 0 && ` ${poner(m.aceroSinLargo, { n: n(modelo.acero.sinLargo, 0) })}`}{modelo.acero.mallas > 0 && ` ${poner(m.aceroMallas, { n: n(modelo.acero.mallas, 0) })}`}</p>
      <Boton type="button" tono="suave" className="mt-3" onClick={() => alDespiezar(acero.lista, modelo.nombre)}>{m.despiezar}</Boton>
      <p className="mt-2 text-xs text-slate-400">{m.despiezarAyuda}</p>
    </div>
  );

  return (
    <Tarjeta titulo={m.titulo} className="mt-5">
      <p className="-mt-2 mb-5 text-sm text-slate-400">{m.desc}</p>
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); abrir(e.dataTransfer.files[0]); }}>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor={`${id}-f`} className="text-sm font-semibold text-slate-200">{m.archivo}</label>
          {!modelo && lectura === null && <button type="button" className="text-sm text-brand-300 underline hover:text-white" onClick={abrirEjemplo}>{m.ejemplo}</button>}
        </div>
        {/* El botón propio del navegador sale en su idioma y dice «sin archivo» con uno ya abierto. */}
        <label className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-white/25 bg-ink-900 p-4 text-sm text-slate-300 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-500/40 hover:border-white/50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
          <input id={`${id}-f`} type="file" accept=".ifc,.ifczip" disabled={lectura !== null || ocupado} aria-describedby={`${id}-fa`} className="sr-only"
            onChange={(e) => { abrir(e.target.files[0]); e.target.value = ''; }} />
          <span className="rounded-full bg-brand-600 px-4 py-2 font-bold text-white">{elementos ? m.otroArchivo : m.elegir}</span>
          <span className="max-sm:hidden">{m.soltar}</span>
        </label>
        <p id={`${id}-fa`} className="mt-1 text-xs text-slate-400">{m.archivoAyuda}</p>
      </div>
      {lectura !== null && (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          {/* El aviso se anuncia una vez; el porcentaje, que cambia sin parar, va en la barra. */}
          <p role="status" className="text-sm text-slate-300">{m[espera || 'leyendo']}</p>
          <progress value={lectura} max={1} aria-label={m.leyendo} className="h-2 min-w-32 flex-1 accent-brand-500" />
          <Boton type="button" tono="suave" onClick={cancelar}>{m.cancelar}</Boton>
        </div>
      )}
      {error && <Aviso tipo="error" className="mt-4">{error}</Aviso>}

      {/* Un IFC solo con acero no tiene nada que ver ni que medir: basta el paso al despiece. */}
      {modelo && !elementos.length && <div className="mt-6"><p className="mb-2 break-words font-semibold text-white">{modelo.nombre}</p>{cajaAcero}</div>}
      {elementos?.length > 0 && (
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
            <details className="mt-4 rounded-xl border border-white/10 px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold text-slate-200">{poner(m.lista, { n: n(filas.length, 0) })}</summary>
              <label htmlFor={`${id}-b`} className="mb-1.5 mt-3 block text-sm font-semibold text-slate-200">{m.buscar}</label>
              <input id={`${id}-b`} type="search" value={busca} onChange={(e) => setBusca(e.target.value)} className={claseCampo} />
              <ul className="mt-3 max-h-72 divide-y divide-white/10 overflow-auto">
                {filas.slice(0, MAX_LISTA).map(([e, i]) => {
                  const x = medidas.get(e.id);
                  return (
                    <li key={e.id}>
                      <button type="button" aria-pressed={i === elegido} onClick={() => elegirDeLista(i)}
                        className={`flex w-full items-baseline justify-between gap-3 px-2 py-2 text-left text-sm hover:bg-white/5 ${i === elegido ? 'bg-brand-500/15 text-white' : ''}`}>
                        <span className="min-w-0 break-words">{e.nombre || e.tipo}</span>
                        <span className="shrink-0 text-right text-slate-400">{seMide(e) ? m.categorias[categoriaDe(e)] : yaPuesto(e) ? m.previo : m.noMedir}{x && ` · ${n(x.costadosM2 + x.fondosM2)} m²`}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {filas.length > MAX_LISTA && <p className="mt-2 text-xs text-slate-400">{poner(m.listaCorta, { n: n(MAX_LISTA, 0) })}</p>}
            </details>
          </div>

          <fieldset disabled={ocupado} className="min-w-0 space-y-5">
            <div>
              <label htmlFor={`${id}-p`} className="mb-1.5 block text-sm font-semibold text-slate-200">{m.planta}</label>
              <select id={`${id}-p`} value={planta} onChange={(e) => cambiarPlanta(e.target.value)} className={claseCampo}>
                <option value="">{m.todo}</option>
                {modelo.plantas.map((p, i) => <option key={i} value={i}>{p.nombre}</option>)}
              </select>
            </div>
            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-sm font-semibold text-slate-200">{m.materiales}</legend>
              {lista.length === 0 ? <p className="text-sm text-slate-400">{m.sinEstructura}</p> : casillas(lista, materiales, marcar)}
              <p className="mt-1 text-xs text-slate-400">{m.materialesAyuda}</p>
            </fieldset>
            {otros.length > 0 && (
              <fieldset className="min-w-0">
                <legend className="mb-1.5 text-sm font-semibold text-slate-200">{m.puestos}</legend>
                {casillas(otros, puestos, marcarPuesto)}
                <p className="mt-1 text-xs text-slate-400">{m.puestosAyuda}</p>
              </fieldset>
            )}

            <div ref={refElegido} tabIndex={-1} className="rounded-xl border border-white/10 bg-ink-900 p-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-400" aria-live="polite">
              {actual ? (
                <>
                  <p className="break-words font-semibold text-white">{actual.nombre || actual.tipo}</p>
                  <p className="mt-1 break-words text-slate-400">{[actual.material || m.sinMaterial, modelo.plantas[actual.planta]?.nombre].filter(Boolean).join(' · ')}</p>
                  {medida && <p className="mt-2 text-white">{poner(m.medida, { area: n(medida.costadosM2 + medida.fondosM2), volumen: n(medida.volumenM3) })}</p>}
                  <label htmlFor={`${id}-c`} className="mb-1.5 mt-3 block font-semibold text-slate-200">{m.medirComo}</label>
                  <select id={`${id}-c`} value={seMide(actual) ? categoriaDe(actual) : yaPuesto(actual) ? PREVIO : ''} onChange={(e) => recategorizar(e.target.value)} className={claseCampo}>
                    <option value="">{m.noMedir}</option>
                    <option value={PREVIO}>{m.previo}</option>
                    {CATEGORIAS.map((c) => <option key={c} value={c}>{m.categorias[c]}</option>)}
                  </select>
                  {gemelos.length > 1 && (
                    <label className="mt-3 flex items-start gap-2">
                      <input type="checkbox" className={`${check} mt-0.5`} checked={iguales} onChange={(e) => setIguales(e.target.checked)} />{poner(m.iguales, { n: n(gemelos.length, 0) })}
                    </label>
                  )}
                </>
              ) : <p className="text-slate-400">{m.elige}</p>}
            </div>

            <div>
              <p className="mb-3 text-sm text-slate-300">{porCategoria.length ? poner(m.seMediran, { lista: porCategoria.map(([c, k]) => `${m.categorias[c].toLowerCase()} (${n(k, 0)})`).join(', ') }) : m.nada}</p>
              {modelo.sinForma > 0 && <Aviso className="mb-4">{poner(m.sinForma, { n: n(modelo.sinForma, 0) })}</Aviso>}
              {aparte.length > 0 && (
                <Aviso className="mb-4">
                  <p>{poner(m.aparte, { lista: gruposAparte.map(([g, k]) => poner(m.grupos[g], { n: n(k, 0) })).join('; ') })}</p>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-semibold">
                    <button type="button" className="underline hover:text-white" onClick={() => { revisar(aparte); setIguales(true); setVerResto(true); }}>{m.revisarAparte}</button>
                    <button type="button" className="underline hover:text-white" onClick={() => dejar(aparte)}>{m.dejarAparte}</button>
                  </div>
                </Aviso>
              )}
              {lejanos.length > 0 && (
                <Aviso className="mb-4">
                  <p>{poner(m.lejanos, { n: n(lejanos.length, 0) })}</p>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-semibold">
                    <button type="button" className="underline hover:text-white" onClick={() => { revisar(lejanos); setIguales(false); }}>{m.revisarAparte}</button>
                    <button type="button" className="underline hover:text-white" onClick={() => al(dejar)(lejanos)}>{m.dejarLejanos}</button>
                  </div>
                </Aviso>
              )}
              {hechas.length > 0 && (
                <Aviso className="mb-4">
                  <p>{poner(m.prefabricadas, { n: n(hechas.length, 0) })}</p>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-semibold">
                    <button type="button" className="underline hover:text-white" onClick={() => { revisar(hechas); setIguales(false); }}>{m.revisarAparte}</button>
                    <button type="button" className="underline hover:text-white" onClick={() => al(() => dejar(hechas, PREVIO))()}>{m.yaHechas}</button>
                  </div>
                </Aviso>
              )}
              {enSuelo.length > 0 && (
                <Aviso className="mb-4">
                  <p>{poner(m.suelo, { n: n(enSuelo.length, 0) })}</p>
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-semibold">
                    <button type="button" className="underline hover:text-white" onClick={() => { revisar(enSuelo); setIguales(false); }}>{m.revisarSuelo}</button>
                    <button type="button" className="underline hover:text-white" onClick={contarFondo}>{m.contarFondo}</button>
                  </div>
                </Aviso>
              )}
              <Boton type="button" disabled={ocupado || !aMedir.length} onClick={calcular}>{ocupado ? avance || m.calculando : m.calcular}</Boton>
              <p className="mt-3 text-xs text-slate-400">{m.envio}</p>
            </div>
            {cajaAcero}
          </fieldset>
        </div>
      )}

      {salida && <div ref={refResultado} tabIndex={-1} className="outline-none"><Resultado t={t} n={n} salida={salida} modelo={modelo} planta={planta} notas={[yaPuestos.length + sueltos > 0 && poner(m.puestosResultado, { lista: [...yaPuestos.map((x) => x || m.sinMaterial), sueltos && poner(m.sueltos, { n: n(sueltos, 0) })].filter(Boolean).join(', ') }), enSuelo.length > 0 && poner(m.sueloResultado, { n: n(enSuelo.length, 0) }),
        salida.ajenos > 0 && poner(m.capas, { n: n(salida.ajenos, 0), a: n(salida.ajenoM3) }), notaLosas].filter(Boolean)} nota={notaLosas} lang={lang} alPresupuestar={alPresupuestar} /></div>}
      <p className="mt-6 text-xs text-slate-500">{m.creditos} <a className="underline hover:text-white" href="/licencias-terceros.txt">web-ifc (MPL-2.0), three.js (MIT)</a></p>
    </Tarjeta>
  );
}

function Resultado({ t, n, salida, modelo, planta, notas, nota, lang, alPresupuestar }) {
  const m = t.modelo, c = m.cols;
  const [error, setError] = useState('');
  const suma = (f) => salida.categorias.reduce((s, x) => s + f(x), 0);

  async function excel() {
    setError('');
    try {
      const [{ descargar }, { hojasEncofrado }] = await Promise.all([import('./libro.js'), import('./excelEncofrado.js')]);
      // Un Excel de una sola planta tiene que decirlo: si no, parece el edificio entero.
      const piso = modelo.plantas[planta]?.nombre;
      await descargar(hojasEncofrado(salida, salida.medidos, modelo.plantas, m, [modelo.nombre, piso ? `${m.planta}: ${piso}` : m.todo, ...notas, hoyEn(lang)].filter(Boolean)), [m.excelNombre, modelo.nombre, piso].filter(Boolean).join(' - '));
    } catch (e) { console.error(e); setError(t.despiece.excelError); }
  }
  const fila = (nombre, x, total) => (
    <Fragment key={nombre}><tr className={total ? 'border-t border-white/30 font-bold text-white' : 'border-t border-white/10'}>
      <th scope="row" className="px-2 py-2 text-left font-semibold text-white">{nombre}</th>
      <td className={`px-2 ${MOVIL}`}>{n(x.elementos, 0)}</td><td className={`px-2 ${MOVIL}`}>{n(x.costadosM2)}</td><td className={`px-2 ${MOVIL}`}>{n(x.fondosM2)}</td>
      <td className="px-2 text-white">{n(x.costadosM2 + x.fondosM2)}</td><td className="px-2">{n(x.volumenM3)}</td>
    </tr><FilaMovil columnas={3} datos={[[m.leyenda.costado, n(x.costadosM2)], [m.leyenda.fondo, n(x.fondosM2)]]} /></Fragment>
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
        <table className="w-full text-right text-sm tabular-nums sm:min-w-[36rem]">
          <thead className="text-slate-400"><tr>{[c.categoria, c.elementos, c.costados, c.fondos, c.area, c.volumen].map((x, i) => <th key={x} scope="col" className={`px-2 py-2 font-semibold ${i ? (i < 4 ? MOVIL : '') : 'text-left'}`}>{x}</th>)}</tr></thead>
          <tbody>
            {salida.categorias.map((x) => fila(m.categorias[x.categoria], x))}
            {salida.categorias.length > 1 && fila(m.total, { elementos: suma((x) => x.elementos), costadosM2: suma((x) => x.costadosM2), fondosM2: suma((x) => x.fondosM2), volumenM3: salida.volumenM3 }, true)}
          </tbody>
        </table>
      </div>
      {salida.abiertos.length > 0 && (
        <Aviso className="mt-4">{poner(m.abiertos, { n: salida.abiertos.length })} {salida.abiertos.slice(0, 5).map((i) => salida.medidos[i].nombre || salida.medidos[i].tipo).join('; ')}{salida.abiertos.length > 5 && '…'}</Aviso>
      )}
      {notas.map((x) => <p key={x} className="mt-4 break-words text-sm text-slate-300">{x}</p>)}
      {salida.volumenCompartidoM3 >= 0.01 && <p className="mt-4 text-sm text-slate-300">{poner(m.compartido, { n: n(salida.volumenCompartidoM3) })}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <Boton type="button" onClick={() => alPresupuestar(metradosDe(salida.categorias), modelo.nombre, nota)}>{m.presupuestar}</Boton>
        {salida.completo && <Boton type="button" tono="suave" onClick={excel}>{m.excel}</Boton>}
      </div>
      <p className="mt-2 text-xs text-slate-400">{m.presupuestarAyuda}</p>
      {!salida.completo && <Aviso className="mt-4">{m.muestra} <a className="font-semibold underline hover:text-white" href={`${t.inicio}#precios`}>{t.licencia.comprar}</a></Aviso>}
      {error && <Aviso tipo="error" className="mt-3">{error}</Aviso>}
      <p className="mt-4 text-xs text-slate-400">{m.aviso}</p>
    </div>
  );
}
