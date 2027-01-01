import { useEffect, useRef, useState } from 'react';
import Section from '../ui/Section.jsx';
import Reveal from '../ui/Reveal.jsx';
import CulqiModal from './CulqiModal.jsx';
import { CATALOG } from '../../data/culqi.js';
import {
  PRECIOS_USD, ahorroMaximoPct, ahorroMaximoPctUsd, formatoPen, formatoUsd,
  precioListaMensualPen, precioListaUsd,
} from '../../data/pricing.js';
import { leerPromo, consultarPromo } from '../../lib/promo.js';
import { track } from '../../lib/track.js';
import { useLang } from '../../i18n/LanguageProvider.jsx';

const accentMap = {
  brand: { ring: 'border-brand-500/30', btn: 'bg-brand-500 hover:bg-brand-400', text: 'text-brand-300' },
  violet: { ring: 'border-violet-400/40 shadow-glow', btn: 'bg-violet-500 hover:bg-violet-400', text: 'text-violet-300' },
  emerald: { ring: 'border-emerald-400/30', btn: 'bg-accent-emerald hover:bg-emerald-500', text: 'text-accent-green' },
};

// Precio "desde" en USD para la región de pago internacional (Lemon Squeezy):
// el mensual de cada plan. Sale de pricing.js igual que el resto de precios.
const USD_FROM = {
  individual: PRECIOS_USD.individual.monthly,
  profesional: PRECIOS_USD.profesional.monthly,
};

export default function Pricing() {
  const { t, lang, region, setRegionOverride } = useLang();
  const p = t.pricing;
  // Moneda y monto por REGIÓN (no por idioma): un visitante de México ve el sitio
  // en español pero con precios en USD (Culqi/soles solo aplica a Perú). Ver
  // LanguageProvider → region.
  const intlPay = region === 'INTL';
  const curSym = intlPay ? '$' : 'S/';
  const [modalPlan, setModalPlan] = useState(null);
  // Motivo de un pago que falló DESPUÉS de cerrarse el modal (ver más abajo).
  const [errorPago, setErrorPago] = useState('');
  const planEnCurso = useRef(null); // último plan cuyo checkout se abrió
  const sectionRef = useRef(null);

  // Promoción por enlace (?promo=CODIGO): si hay una vigente, la tarjeta enseña
  // ya el precio rebajado en vez de esperar a que abran el modal. Quien recibe
  // un enlace de promoción espera ver el descuento de entrada, no después de
  // pulsar «Comprar».
  //
  // Se consulta el precio "desde" de cada plan, que es el de 1 mes. Si el código
  // está reservado a un correo concreto, aquí todavía no se conoce: el servidor
  // concede el beneficio de la duda y el modal lo confirma al teclearlo.
  const [promoPorPlan, setPromoPorPlan] = useState({});

  useEffect(() => {
    const codigo = leerPromo();
    // Sin código no se llama a nada: la inmensa mayoría de visitas no traen
    // promoción y no tienen por qué pagar una petición extra.
    if (!codigo || intlPay) return;

    let vigente = true;
    const planes = CATALOG.filter((c) => c.priceFrom != null).map((c) => c.key);

    Promise.all(
      planes.map((k) =>
        consultarPromo({ codigo, plan: k, duration: '1m' }).then((p) => [k, p])
      )
    ).then((pares) => {
      if (!vigente) return;
      const m = {};
      for (const [k, p] of pares) if (p) m[k] = p;
      setPromoPorPlan(m);
    });

    return () => { vigente = false; };
  }, [intlPay]);

  // view_pricing: se dispara una vez cuando la sección entra en viewport.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    let fired = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !fired) {
          fired = true;
          track('view_pricing');
          io.disconnect();
        }
      },
      { threshold: 0.3 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  function openPlan(key) {
    track('select_plan', { plan: key });
    planEnCurso.current = key;
    setErrorPago('');
    setModalPlan(key);
  }

  // El formulario de tarjeta de Culqi se dibuja ENCIMA del modal y sigue vivo
  // aunque el modal se cierre, así que un pago puede fallar cuando ya no hay
  // modal donde enseñarlo: el mensaje moría en un componente desmontado y el
  // comprador se quedaba creyendo que había pagado. Esta sección no se
  // desmonta nunca, así que puede recoger el aviso y reabrir el modal del plan
  // que estaba comprando, con el motivo delante.
  function reportarErrorPago(msg) {
    if (!planEnCurso.current) return;
    setErrorPago(msg);
    setModalPlan(planEnCurso.current);
  }

  return (
    <Section id="precios">
      <div ref={sectionRef} />
      <Reveal className="text-center">
        <span className="eyebrow">{p.eyebrow}</span>
        <h2 className="section-title mt-4">{p.title}</h2>
        <p className="mt-3 text-slate-400">{p.subtitle}</p>
      </Reveal>

      {/* Garantía */}
      <Reveal delay={0.05} className="mx-auto mt-8 flex max-w-2xl items-center gap-4 rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.07] p-5">
        <span className="text-3xl">🛡️</span>
        <p className="text-sm leading-relaxed text-slate-300">
          <strong className="text-white">{p.guaranteeStrong}</strong>{p.guaranteeRest}
        </p>
      </Reveal>

      {/* Tarjetas */}
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {CATALOG.map((c, i) => {
          const a = accentMap[c.accent];
          const txt = p.catalog[c.key];
          return (
            <Reveal key={c.key} delay={i * 0.08}>
              <div
                className={`relative flex h-full flex-col rounded-2xl border ${a.ring} glass p-7 transition-transform hover:-translate-y-1 ${
                  c.featured ? 'lg:scale-[1.03]' : ''
                }`}
              >
                {txt.ribbon && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-violet-500 px-4 py-1 text-xs font-extrabold uppercase tracking-wide text-white shadow-glow">
                    {txt.ribbon}
                  </span>
                )}
                <span className={`text-xs font-bold uppercase tracking-wider ${a.text}`}>{txt.badge}</span>
                <h3 className="mt-2 font-display text-xl font-extrabold text-white">{txt.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-400 md:min-h-[2.75rem]">{txt.desc}</p>
                {/* Alto mínimo para que precio y botón queden a la misma altura en
                    las tres tarjetas (Empresa no tiene tachado ni rótulo). */}
                <div className="mt-5 flex flex-col justify-end md:min-h-[6rem]">
                  {c.priceFrom != null ? (
                    <>
                      {/* Sin promoción, el PRECIO DE LISTA tachado va en su propia
                          línea (S/120 al mes de base; ver data/pricing.js). En línea
                          con el precio cabía a 1440 px pero partía "/mes" en cuanto
                          la tarjeta se estrechaba, y cada tarjeta rompía por un
                          sitio distinto. Con promoción no se pinta: ya hay un
                          tachado abajo y dos seguidos no se leen como oferta. */}
                      {!promoPorPlan[c.key] && (
                        <p className="font-display text-lg font-semibold text-slate-500 line-through">
                          {curSym}{intlPay ? formatoUsd(precioListaUsd(c.key, 'monthly')) : precioListaMensualPen(c.key)}
                        </p>
                      )}
                      <p className="font-display text-3xl font-extrabold text-white">
                        {p.priceFrom}
                        {/* Con promoción se tacha el precio de lista al lado para
                            que se lea como un descuento y no como el precio normal. */}
                        {promoPorPlan[c.key] && (
                          <span className="mr-2 text-xl font-semibold text-slate-500 line-through">
                            {curSym}{c.priceFrom}
                          </span>
                        )}
                        {curSym}{intlPay ? (USD_FROM[c.key] != null ? formatoUsd(USD_FROM[c.key]) : c.priceFrom) : (promoPorPlan[c.key]?.total ?? c.priceFrom)}
                        <span className="text-sm font-semibold text-slate-500">{p.perMonth}</span>
                      </p>
                      {promoPorPlan[c.key] ? (
                        <p className="mt-1 text-xs font-bold text-accent-green">
                          {p.promoBadge.replace('{ahorro}', promoPorPlan[c.key].ahorro)}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs font-bold text-accent-green">{p.launchBadge}</p>
                      )}
                    </>
                  ) : (
                    // Empresa: precio anual en soles; fuera de Perú se cotiza.
                    intlPay ? (
                      <p className="font-display text-2xl font-extrabold text-white">{p.custom}</p>
                    ) : (
                      <p className="font-display text-3xl font-extrabold text-white">
                        {p.priceFrom}{formatoPen(c.anualDesde)}
                        <span className="text-sm font-semibold text-slate-500">{p.perYear}</span>
                      </p>
                    )
                  )}
                </div>

                {c.pagina ? (
                  <>
                    <a
                      href={c.pagina[lang]}
                      onClick={() => track('select_plan', { plan: c.key })}
                      className={`mt-5 rounded-xl ${a.btn} px-5 py-3 text-center font-bold text-white transition-colors`}
                    >
                      {p.verEmpresa}
                    </a>
                    <p className="mt-2 text-center text-xs text-slate-500">{p.verEmpresaNota}</p>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => openPlan(c.key)}
                      className={`mt-5 rounded-xl ${a.btn} px-5 py-3 font-bold text-white transition-colors`}
                    >
                      {p.buy}{txt.badge}
                    </button>
                    <p className="mt-2 text-center text-xs text-slate-500">{p.buyNote}</p>
                    <a href="#trial" className="mt-1 text-center text-xs font-semibold text-brand-300 hover:text-white">
                      {p.orTrial}
                    </a>
                  </>
                )}
                {/* Qué incluye, en la tarjeta: se decide sin bajar a la tabla. Va bajo
                    el botón (orden habitual: plan → precio → botón → qué incluye)
                    para que el precio y el botón queden alineados entre tarjetas. */}
                <ul className="mt-6 space-y-2.5 border-t border-white/10 pt-5 text-sm text-slate-300">
                  {(txt.features || []).map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <svg aria-hidden="true" viewBox="0 0 20 20" className={`mt-0.5 h-4 w-4 flex-none fill-current ${a.text}`}><path d="M7.7 14.3 3.4 10l1.4-1.4 2.9 2.9 7.5-7.5 1.4 1.4z" /></svg>
                      {f}
                    </li>
                  ))}
                </ul>

              </div>
            </Reveal>
          );
        })}
      </div>

      {/* Nota de duraciones y descuento — POR REGIÓN, igual que el aviso de IGV
          de abajo. Las dos ofertas no son la misma: en soles se venden cuatro
          duraciones (1/3/6/12 meses) y en el pago internacional Lemon Squeezy
          solo tiene mensual y anual, con otro porcentaje de ahorro. Antes se
          pintaba siempre la versión en soles, así que a quien compraba desde
          fuera se le prometían opciones que su checkout no le iba a ofrecer. */}
      <p className="mx-auto mt-6 max-w-xl text-center text-sm text-slate-500">
        {intlPay ? (
          <>
            {p.footnoteIntlPre}<strong className="text-slate-300">{p.footnoteIntlDurations}</strong>{p.footnoteIntlMid}<strong className="text-slate-300">{p.footnoteIntlDiscount.replace('{pct}', ahorroMaximoPctUsd())}</strong>{p.footnoteIntlPost}
          </>
        ) : (
          <>
            {p.footnotePre}<strong className="text-slate-300">{p.footnoteDurations}</strong>{p.footnoteMid}<strong className="text-slate-300">{p.footnoteDiscount.replace('{pct}', ahorroMaximoPct())}</strong>{p.footnotePost}
          </>
        )}
      </p>

      {/* El tachado de las tarjetas solo es honesto si en algún sitio se dice
          cuál es el precio regular y qué es el número rebajado. Los importes NO
          se escriben aquí: salen de data/pricing.js, igual que el tachado, para
          que no puedan contradecirse. */}
      <p className="mx-auto mt-2 max-w-xl text-center text-xs text-slate-500">
        {p.launchNote
          .replace('{ind}', intlPay ? `$${formatoUsd(precioListaUsd('individual', 'monthly'))}` : `S/${precioListaMensualPen('individual')}`)
          .replace('{pro}', intlPay ? `$${formatoUsd(precioListaUsd('profesional', 'monthly'))}` : `S/${precioListaMensualPen('profesional')}`)}
      </p>

      {/* Aviso de IGV: solo en la región Perú, donde cobra Culqi en soles y el
          precio de lista ya lleva el impuesto dentro. Fuera de Perú cobra Lemon
          Squeezy como Merchant of Record y los impuestos los gestiona él, así
          que este aviso no aplica y confundiría. */}
      {!intlPay && (
        <p className="mx-auto mt-2 max-w-xl text-center text-xs text-slate-500">{p.igvNote}</p>
      )}

      {/* Corrección manual de región: la geo-IP a veces falla (ISPs peruanos con
          bloques de IP registrados en el extranjero) y muestra USD a un usuario
          de Perú, o viceversa. Este link deja al usuario corregirlo sin depender
          de que la detección automática acierte. */}
      <p className="mx-auto mt-2 text-center text-xs">
        <button
          type="button"
          onClick={() => setRegionOverride(intlPay ? 'PE' : 'INTL')}
          className="text-slate-500 underline decoration-dotted underline-offset-2 hover:text-slate-300"
        >
          {intlPay ? p.regionAskIntl : p.regionAskPe}
        </button>
      </p>

      {/* Tabla comparativa */}
      <Reveal delay={0.1} className="mx-auto mt-10 max-w-3xl overflow-hidden rounded-2xl border border-white/10">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-ink-900 text-white">
              <th className="px-4 py-3 text-left font-bold">{p.tableHead}</th>
              {p.compare.cols.map((col, i) => (
                <th key={col} className={`px-4 py-3 text-center font-bold ${i === 1 ? 'bg-violet-500/15 text-violet-200' : ''}`}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.compare.rows.map((row) => (
              <tr key={row.label} className="border-t border-white/5">
                <td className="px-4 py-3 text-slate-300">{row.label}</td>
                {row.cells.map((cell, i) => (
                  <td
                    key={i}
                    className={`px-4 py-3 text-center ${i === 1 ? 'bg-violet-500/[0.06]' : ''} ${
                      cell === '✓' ? 'font-bold text-accent-green' : cell === '—' ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Reveal>

      {modalPlan && (
        <CulqiModal
          planKey={modalPlan}
          errorInicial={errorPago}
          onErrorTrasCierre={reportarErrorPago}
          onClose={() => setModalPlan(null)}
        />
      )}
    </Section>
  );
}
