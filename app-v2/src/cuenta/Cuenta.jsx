import { useEffect, useRef, useState } from 'react';
import { EMAIL } from '../data/nav.js';
import { RUTA_CUENTA } from '../data/cuenta.js';
import { calcular, cuenta, llamar } from './api.js';
import { TEXTOS, poner, region } from './textos.js';
import Despiece from './Despiece.jsx';
import Modelo from './Modelo.jsx';
import Presupuesto from './Presupuesto.jsx';
import { Aviso, Boton, Campo, Tarjeta } from './piezas.jsx';
import { borradoresDe, olvidarBorradores } from './recordar.js';

const Correo = () => <a className="text-brand-300 underline hover:text-white" href={`mailto:${EMAIL}`}>{EMAIL}</a>;
const textoDe = (t, e) => poner(t.errores[e.codigo] || t.errores.interno, e);

// Cada sección tiene su dirección (/cuenta/#modelo): se puede enlazar y el botón Atrás funciona.
const SECCIONES = ['cuenta', 'modelo', 'despiece', 'presupuesto'];
const seccionActual = () => SECCIONES.find((s) => s === window.location.hash.slice(1)) || 'cuenta';

export default function Cuenta({ lang }) {
  const t = TEXTOS[lang];
  const otro = lang === 'es' ? 'en' : 'es';
  // undefined = aún no se sabe · null = sin sesión · objeto = los datos
  const [datos, setDatos] = useState(undefined);
  const [caducada, setCaducada] = useState(false);
  const [error, setError] = useState('');
  const [traido, setTraido] = useState({}); // lo que una sección deja en otra: { presupuesto: { de, metrados, desperdicio?, nota? }, despiece: { lista, nombre } }
  const [seccion, setSeccion] = useState(seccionActual);
  // Una sección abierta no se desmonta al cambiar a otra: conserva el modelo y los resultados.
  const abiertas = useRef(new Set()).current;
  abiertas.add(seccion);

  function cargar() {
    setError('');
    return cuenta('ver').then((d) => {
      borradoresDe(d.correo);
      if (datos && datos.correo !== d.correo) setTraido({});   // entró otra persona
      setDatos(d); setCaducada(false);
    }, (e) => {
      if (e.codigo === 'sesion') setDatos(null);
      else setError(textoDe(t, e));
    });
  }
  useEffect(() => { cargar(); }, []);
  useEffect(() => {
    const alCambiar = () => setSeccion(seccionActual());
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) primera.current = false; else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [seccion]);

  async function salir() {
    try {
      await cuenta('salir');
      olvidarBorradores(); setTraido({}); setCaducada(false); setDatos(null);
    } catch (e) { setError(textoDe(t, e)); }
  }
  // Con la sesión caducada se vuelve a entrar sin perder lo que hay abierto: solo se oculta.
  // '' = no hay nada que decir en la herramienta, lo dice la pantalla de entrada.
  const alFallar = (e) => {
    if (e.codigo === 'sesion') { setCaducada(true); return ''; }
    return textoDe(t, e);
  };
  async function pedir(tipo, entrada, sigue) {
    const conCupo = (cupo) => setDatos((d) => d && { ...d, cupo });
    try {
      const r = await calcular(tipo, entrada, sigue);
      if (r.cupo) conCupo(r.cupo);
      return r;
    } catch (e) {
      if (e.codigo === 'limite_dia') conCupo({ limite: e.limite, quedan: 0 });
      throw e;
    }
  }
  function llevar(a, x) {
    setTraido((t) => ({ ...t, [a]: x }));
    window.location.hash = a;
    setSeccion(a);
  }
  // Con 200 al día no hace falta contarlos; cuando quedan pocos, sí.
  const cupo = datos?.cupo && datos.cupo.quedan <= 20 ? datos.cupo : null;

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-5 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3 py-5">
        <a href={t.inicio} className="flex items-center gap-2.5 font-display text-lg font-extrabold text-white">
          <img src="/icono/favicon-32.png" alt="" className="h-7 w-7 rounded-md" />BIMS
        </a>
        <div className="flex items-center gap-4 text-sm font-semibold">
          <a href={`${RUTA_CUENTA[otro]}${seccion === 'cuenta' ? '' : `#${seccion}`}`} lang={otro} hrefLang={otro} className="text-slate-300 hover:text-white">{t.otroIdioma}</a>
          {datos && !caducada && <button type="button" onClick={salir} className="text-slate-300 hover:text-white">{t.salir}</button>}
        </div>
      </header>

      <main>
        {error && <Aviso tipo="error" className="mb-5">{error}</Aviso>}
        {datos === undefined && (error
          ? <Boton type="button" tono="suave" onClick={cargar}>{t.reintentar}</Boton>
          : <p role="status" className="py-20 text-center text-slate-400">{t.cargando}</p>)}
        {(datos === null || caducada) && <Entrar t={t} lang={lang} alEntrar={cargar} aviso={caducada && t.errores.sesion} correoInicial={datos?.correo} />}
        {datos && (
          // key: si vuelve a entrar otra persona, no hereda lo que había abierto.
          <div key={datos.correo} hidden={caducada}>
            <h1 className="section-title">{t.titulo}</h1>
            <p className="mt-2 break-words text-slate-400">{datos.correo}</p>
            <nav aria-label={t.navegacion} className="mt-6 flex flex-wrap gap-2 border-b border-white/10 pb-4">
              {SECCIONES.map((s) => (
                <a key={s} href={`#${s}`} aria-current={s === seccion ? 'page' : undefined}
                  className={`rounded-full px-4 py-2 text-sm font-bold transition-colors ${s === seccion ? 'bg-brand-600 text-white' : 'border border-white/15 text-slate-300 hover:bg-white/10'}`}>{t.secciones[s]}</a>
              ))}
            </nav>
            {seccion !== 'cuenta' && cupo && (
              <p className="mt-4 text-sm text-slate-300">{cupo.quedan === 1 ? t.cupo.uno : poner(t.cupo.varios, { n: cupo.quedan, limite: cupo.limite })}</p>
            )}
            <div hidden={seccion !== 'cuenta'}>
              <div className="mt-5 grid items-start gap-5 md:grid-cols-2">
                <Licencia t={t} lang={lang} datos={datos} />
                <Equipos t={t} lang={lang} datos={datos} alCambiar={setDatos} alFallar={alFallar} />
                <Pagos t={t} lang={lang} pagos={datos.pagos} />
                <Perfil t={t} datos={datos} alCambiar={setDatos} alFallar={alFallar} />
              </div>
            </div>
            {abiertas.has('modelo') && (
              <div hidden={seccion !== 'modelo'}><Modelo t={t} lang={lang} pedir={pedir} alFallar={alFallar} alPresupuestar={(metrados, nombre, nota) => llevar('presupuesto', { de: 'modelo', metrados, nombre, nota })} alDespiezar={(lista, nombre) => llevar('despiece', { lista, nombre })} /></div>
            )}
            {abiertas.has('despiece') && (
              <div hidden={seccion !== 'despiece'}><Despiece t={t} lang={lang} pedir={pedir} alFallar={alFallar} traido={traido.despiece} alPresupuestar={(a, nombre) => llevar('presupuesto', { de: 'despiece', nombre, metrados: { ace_refuerzo: String(a.kg) }, desperdicio: a.desperdicio })} /></div>
            )}
            {abiertas.has('presupuesto') && (
              <div hidden={seccion !== 'presupuesto'}><Presupuesto t={t} lang={lang} pedir={pedir} alFallar={alFallar} traido={traido.presupuesto} activa={!caducada} /></div>
            )}
          </div>
        )}
      </main>
      <footer className="mt-12 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">{[t.privacidad, t.terminos].map((x) => <a key={x.href} className="underline hover:text-white" href={x.href}>{x.texto}</a>)}</footer>
    </div>
  );
}

function Entrar({ t, lang, alEntrar, aviso, correoInicial = '' }) {
  const e = t.entrar;
  const [correo, setCorreo] = useState(correoInicial);
  const [codigo, setCodigo] = useState('');
  const [paso, setPaso] = useState('correo');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [sinCuenta, setSinCuenta] = useState(false);

  async function hacer(evento, tarea) {
    evento?.preventDefault();
    setError(''); setSinCuenta(false); setOcupado(true);
    try { await tarea(); } catch (x) {
      if (x.codigo === 'sin_cuenta') { setSinCuenta(true); setPaso('correo'); setCodigo(''); }
      else setError(textoDe(t, x));
    }
    setOcupado(false);
  }
  const pedir = async () => {
    try { await llamar('/api/send-otp', { email: correo.trim(), lang }); } catch (x) {
      // send-otp responde con frases en español (las usa el plugin), no con códigos.
      throw x.codigo === 'conexion' ? x : Object.assign(x, { codigo: 'envio' });
    }
    setCodigo(''); setPaso('codigo');
  };
  const entrar = async () => { await cuenta('entrar', { email: correo.trim(), code: codigo }); await alEntrar(); };

  return (
    <Tarjeta className="mx-auto mt-10 max-w-md">
      <h1 className="font-display text-2xl font-bold text-white">{e.titulo}</h1>
      {aviso && <Aviso tipo="error" className="mt-4">{aviso} {e.conservado}</Aviso>}
      {paso === 'correo' ? (
        <form onSubmit={(ev) => hacer(ev, pedir)} className="mt-3 space-y-4">
          <p className="text-sm text-slate-400">{e.desc}</p>
          <Campo etiqueta={e.correo} type="email" required autoComplete="email" value={correo} onChange={setCorreo} />
          <Boton disabled={ocupado} className="w-full">{ocupado ? e.enviando : e.enviar}</Boton>
        </form>
      ) : (
        <form onSubmit={(ev) => hacer(ev, entrar)} className="mt-3 space-y-4">
          <p className="break-words text-sm text-slate-400" role="status">{poner(e.enviado, { correo: correo.trim() })}</p>
          <Campo etiqueta={e.codigo} required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}"
            value={codigo} onChange={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))} className="text-center text-2xl tracking-[0.4em]" />
          <Boton disabled={ocupado || codigo.length !== 6} className="w-full">{ocupado ? e.entrando : e.boton}</Boton>
          <p className="text-xs text-slate-400">{t.terminos.alEntrar} <a className="underline hover:text-white" href={t.terminos.href} target="_blank" rel="noopener">{t.terminos.texto.toLowerCase()}</a>.</p>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <button type="button" className="text-slate-300 underline hover:text-white" onClick={() => { setPaso('correo'); setError(''); }}>{e.otro}</button>
            <button type="button" disabled={ocupado} className="text-slate-300 underline hover:text-white" onClick={() => hacer(null, pedir)}>{e.reenviar}</button>
          </div>
        </form>
      )}
      {error && <Aviso tipo="error" className="mt-4">{error}</Aviso>}
      {sinCuenta && (
        <Aviso className="mt-4">{e.sinCuenta} <a className="font-semibold text-brand-300 underline hover:text-white" href={`${t.inicio}#trial`}>{e.probar}</a></Aviso>
      )}
      {paso === 'correo' && !aviso && (
        <div className="mt-6 border-t border-white/10 pt-5 text-sm text-slate-300">
          <p className="font-semibold text-slate-200">{e.dentro}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-brand-400">{e.cosas.map((x) => <li key={x}>{x}</li>)}</ul>
          {!sinCuenta && <p className="mt-4">{e.nuevo} <a className="font-semibold text-brand-300 underline hover:text-white" href={`${t.inicio}#trial`}>{e.probar}</a></p>}
        </div>
      )}
    </Tarjeta>
  );
}

const formatoFecha = (iso, lang) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(region(lang), { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
};

function Licencia({ t, lang, datos }) {
  const l = t.licencia;
  const { tipo, plan, estado, vence } = datos.licencia;
  const activa = estado === 'activa';
  const dias = Math.floor((Date.parse(vence) - Date.now()) / 86400000);
  const quedan = dias < 1 ? l.hoy : dias === 1 ? l.dia : poner(l.dias, { n: dias });
  const sub = datos.suscripcion;
  return (
    <Tarjeta titulo={l.titulo}>
      {estado !== 'sin_licencia' && <p className="font-display text-2xl font-bold text-white">{l.planes[plan] || l.tipos[tipo] || tipo}</p>}
      <p className={`mt-1 font-semibold ${activa ? 'text-accent-green' : 'text-accent-amber'}`}>{l.estados[estado]}</p>
      {tipo === 'Lifetime' && activa && <p className="mt-3 text-sm">{l.noVence}</p>}
      {vence && estado !== 'desactivada' && (
        <p className="mt-3 text-sm">{activa ? l.vence : l.vencio} {formatoFecha(vence, lang)}{activa && ` · ${quedan}`}</p>
      )}
      {sub?.estado === 'active' && activa && sub.proximoCobro && <p className="mt-1 text-sm text-slate-400">{l.cobro}: {formatoFecha(sub.proximoCobro, lang)}</p>}
      {sub?.estado === 'canceled' && activa && <p className="mt-2 text-sm text-slate-400">{l.suscripcionCancelada}</p>}
      {sub?.estado === 'past_due' && <Aviso className="mt-3">{l.pagoFallido}</Aviso>}
      {!(tipo === 'Lifetime' && activa) && <a href={`${t.inicio}#precios`} className="mt-5 inline-block rounded-full bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700">
        {plan === 'prueba' || estado === 'sin_licencia' ? l.comprar : activa ? l.ampliar : l.renovar}
      </a>}
      {sub && <p className="mt-4 text-sm text-slate-400">{l.ayuda} <Correo />.</p>}
      {datos.corporativa && plan !== 'empresa' && <p className="mt-4 text-sm text-slate-400">{l.equipo} <a href={t.empresa} className="font-semibold text-brand-400 hover:underline">{l.verEmpresa}</a></p>}
    </Tarjeta>
  );
}

function Equipos({ t, lang, datos, alCambiar, alFallar }) {
  const q = t.equipos;
  const [pendiente, setPendiente] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  async function liberar(id) {
    setOcupado(true); setError('');
    try { alCambiar(await cuenta('liberar', { equipo: id })); setPendiente(null); } catch (e) { setError(alFallar(e)); }
    setOcupado(false);
  }
  return (
    <Tarjeta titulo={q.titulo} nota={poner(q.uso, { n: datos.equipos.length, max: datos.licencia.equipos })}>
      {datos.equipos.length === 0 && <p className="text-sm text-slate-400">{q.vacio} <a className="font-semibold text-brand-300 underline hover:text-white" href={`${t.inicio}#descargar`}>{q.descargar}</a></p>}
      <ul className="divide-y divide-white/10">
        {datos.equipos.map((e) => (
          <li key={e.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold text-white">{e.nombre || q.sinNombre}</p>
                <p className="text-sm text-slate-400">{q.ultimo} {formatoFecha(e.ultimoUso, lang)}</p>
              </div>
              {pendiente !== e.id && (
                <Boton tono="suave" type="button" disabled={ocupado} onClick={() => { setPendiente(e.id); setError(''); }}>{q.liberar}</Boton>
              )}
            </div>
            {pendiente === e.id && (
              <div className="mt-3 rounded-xl border border-white/10 bg-ink-900 p-4" role="group">
                <p className="text-sm">{poner(q.confirmar, { equipo: e.nombre || q.sinNombre })}</p>
                <p className="mt-2 text-sm text-slate-400">{q.aMano}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Boton type="button" disabled={ocupado} onClick={() => liberar(e.id)}>{ocupado ? q.liberando : q.si}</Boton>
                  <Boton tono="suave" type="button" disabled={ocupado} onClick={() => setPendiente(null)}>{q.no}</Boton>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && <Aviso tipo="error" className="mt-4">{error}</Aviso>}
    </Tarjeta>
  );
}

function Pagos({ t, lang, pagos }) {
  const p = t.pagos;
  const importe = (x) => (x.importe && x.moneda ? x.importe.toLocaleString(region(lang), { style: 'currency', currency: x.moneda }) : p.sinImporte);
  return (
    <Tarjeta titulo={p.titulo}>
      {pagos.length === 0 ? <p className="text-sm text-slate-400">{p.vacio}</p> : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={p.titulo}>
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-slate-400"><tr>{[p.fecha, p.plan, p.importe, p.comprobante].map((c, i) => <th key={c} scope="col" className={`py-2 pr-3 font-semibold ${i === 3 ? 'max-sm:hidden' : ''}`}>{c}</th>)}</tr></thead>
            <tbody>
              {pagos.map((x, i) => (
                <tr key={i} className="border-t border-white/10">
                  <td className="py-2 pr-3">{new Date(x.fecha).toLocaleDateString(region(lang))}</td>
                  <td className="py-2 pr-3">{t.licencia.planes[x.plan] || x.plan}{p.tipos[x.comprobante] && <span className="block text-slate-400 sm:hidden">{p.tipos[x.comprobante]}</span>}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-white">{importe(x)}{x.devuelto && <span className="text-accent-amber"> · {p.devuelto}</span>}</td>
                  <td className="py-2 max-sm:hidden">{p.tipos[x.comprobante] || p.sinImporte}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-sm text-slate-400">{p.nota} {p.pedir} <Correo />.</p>
    </Tarjeta>
  );
}

function Perfil({ t, datos, alCambiar, alFallar }) {
  const p = t.perfil;
  const [nombre, setNombre] = useState(datos.perfil.nombre);
  const [empresa, setEmpresa] = useState(datos.perfil.empresa);
  const [estado, setEstado] = useState('');
  const [error, setError] = useState('');
  async function guardar(ev) {
    ev.preventDefault();
    setEstado('guardando'); setError('');
    try { alCambiar(await cuenta('perfil', { nombre, empresa })); setEstado('guardado'); } catch (e) { setError(alFallar(e)); setEstado(''); }
  }
  return (
    <Tarjeta titulo={p.titulo}>
      <form onSubmit={guardar} className="space-y-4">
        <Campo etiqueta={p.nombre} autoComplete="name" maxLength={80} value={nombre} onChange={(v) => { setNombre(v); setEstado(''); }} />
        <Campo etiqueta={p.empresa} autoComplete="organization" maxLength={120} value={empresa} onChange={(v) => { setEmpresa(v); setEstado(''); }} />
        <div className="flex items-center gap-3">
          <Boton disabled={estado === 'guardando'}>{estado === 'guardando' ? p.guardando : p.guardar}</Boton>
          <span role="status" className="text-sm text-accent-green">{estado === 'guardado' && p.guardado}</span>
        </div>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </form>
    </Tarjeta>
  );
}
