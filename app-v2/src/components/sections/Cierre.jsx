import Reveal from '../ui/Reveal.jsx';
import { WHATSAPP_URL } from '../../data/nav.js';
import { track } from '../../lib/track.js';
import { useLang } from '../../i18n/LanguageProvider.jsx';

// Cierre con inversión del riesgo. Es la última decisión de la página: quien
// llega hasta aquí ya leyó precios y preguntas, y lo que le frena es el miedo a
// equivocarse. Se responde con las tres garantías reales (prueba sin tarjeta,
// devolución en 7 días, proyectos intactos) y una vía humana (WhatsApp).
export default function Cierre() {
  const { t } = useLang();
  const c = t.cierre;

  return (
    <section id="sin-riesgo" className="px-5 py-16 sm:py-24">
      <Reveal className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-brand-500/25 bg-gradient-to-br from-brand-500/[0.14] via-ink-800/40 to-ink-900/40 px-6 py-12 shadow-glow sm:px-12">
        <div className="text-center">
          <span className="eyebrow">{c.eyebrow}</span>
          <h2 className="mx-auto mt-4 max-w-3xl font-display text-3xl font-extrabold leading-tight text-white sm:text-4xl">
            {c.title}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-slate-300">{c.desc}</p>
        </div>

        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {c.items.map((it) => (
            <li key={it.t} className="rounded-2xl border border-white/10 bg-ink-900/50 p-5">
              <p className="flex items-center gap-2 font-display font-bold text-white">
                <span aria-hidden="true" className="text-accent-green">✓</span>
                {it.t}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{it.d}</p>
            </li>
          ))}
        </ul>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <a
            href="#trial"
            onClick={() => track('cierre_cta_click', { cta: 'trial' })}
            className="btn-primary text-base"
          >
            {c.cta}
          </a>
          <a
            href={`${WHATSAPP_URL}?text=${c.whatsappText}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('whatsapp_click', { context: 'cierre' })}
            className="btn-ghost text-base"
          >
            {c.whatsapp}
          </a>
        </div>
      </Reveal>
    </section>
  );
}
