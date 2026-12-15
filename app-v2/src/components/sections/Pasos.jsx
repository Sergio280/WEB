import Section from '../ui/Section.jsx';
import Reveal from '../ui/Reveal.jsx';
import { track } from '../../lib/track.js';
import { useLang } from '../../i18n/LanguageProvider.jsx';

// «Cómo empezar en 3 pasos». Quita el miedo al proceso: cuánto cuesta empezar
// (nada), cuánto tarda (minutos) y qué hay que hacer. Los tiempos son los del
// formulario de prueba (30 s) y del instalador (menos de un minuto), los mismos
// que se dicen en Prueba gratis y en las preguntas frecuentes.
export default function Pasos() {
  const { t } = useLang();
  const p = t.pasos;

  return (
    <Section id="como-empezar">
      <Reveal className="mx-auto max-w-3xl text-center">
        <span className="eyebrow">{p.eyebrow}</span>
        <h2 className="section-title mt-4">{p.title}</h2>
      </Reveal>

      <ol className="mx-auto mt-12 grid max-w-5xl gap-5 md:grid-cols-3">
        {p.steps.map((s, i) => (
          <Reveal as="li" key={s.t} delay={i * 0.08}>
            <div className="h-full rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500/15 font-display text-lg font-extrabold text-brand-300">
                {i + 1}
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-white">{s.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.d}</p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-accent-green">{s.time}</p>
            </div>
          </Reveal>
        ))}
      </ol>

      <Reveal className="mt-10 text-center">
        <a
          href="#trial"
          onClick={() => track('pasos_cta_click', { cta: 'trial' })}
          className="btn-primary text-base"
        >
          {p.cta}
        </a>
        <p className="mt-3 text-sm text-slate-500">{p.note}</p>
      </Reveal>
    </Section>
  );
}
