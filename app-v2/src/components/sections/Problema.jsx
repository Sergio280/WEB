import Section from '../ui/Section.jsx';
import Reveal from '../ui/Reveal.jsx';
import { track } from '../../lib/track.js';
import { useLang } from '../../i18n/LanguageProvider.jsx';

// Problema → solución (PAS). Va justo después del hero: antes de enseñar
// funciones, el visitante tiene que reconocer SU día de trabajo. Cada fila
// pone la tarea manual al lado de lo que hace BIMS. Todo lo que se afirma
// aquí está descrito en detalle más abajo (Bento, Casos de uso).
export default function Problema() {
  const { t } = useLang();
  const p = t.problema;

  return (
    <Section id="problema">
      <Reveal className="mx-auto max-w-3xl text-center">
        <span className="eyebrow">{p.eyebrow}</span>
        <h2 className="section-title mt-4">{p.title}</h2>
        <p className="mt-4 text-lg text-slate-400">{p.desc}</p>
      </Reveal>

      <div className="mx-auto mt-12 max-w-5xl">
        {/* Cabecera de columnas: solo en pantallas anchas, donde las dos
            columnas van lado a lado. En móvil cada tarjeta lleva su etiqueta. */}
        <div className="mb-3 hidden grid-cols-[10rem_1fr_1fr] gap-4 px-5 text-xs font-bold uppercase tracking-wider md:grid">
          <span />
          <span className="text-rose-300/80">{p.sin}</span>
          <span className="text-accent-green">{p.con}</span>
        </div>

        <ul className="space-y-3">
          {p.filas.map((f, i) => (
            <Reveal as="li" key={f.tema} delay={i * 0.05}>
              <div className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5 md:grid-cols-[10rem_1fr_1fr] md:items-center md:gap-4">
                <p className="font-display text-base font-bold text-white">{f.tema}</p>
                <p className="flex gap-2 text-sm leading-relaxed text-slate-400">
                  <span aria-hidden="true" className="font-bold text-rose-300/80">✗</span>
                  <span>
                    <span className="mr-1 text-xs font-bold uppercase tracking-wider text-rose-300/80 md:hidden">{p.sin} ·</span>
                    {f.sin}
                  </span>
                </p>
                <p className="flex gap-2 text-sm leading-relaxed text-slate-200">
                  <span aria-hidden="true" className="font-bold text-accent-green">✓</span>
                  <span>
                    <span className="mr-1 text-xs font-bold uppercase tracking-wider text-accent-green md:hidden">{p.con} ·</span>
                    {f.con}
                  </span>
                </p>
              </div>
            </Reveal>
          ))}
        </ul>

        <Reveal className="mt-10 text-center">
          <a
            href="#trial"
            onClick={() => track('problema_cta_click', { cta: 'trial' })}
            className="btn-primary text-base"
          >
            {p.cta}
          </a>
          <p className="mt-3 text-sm text-slate-500">{p.ctaNote}</p>
        </Reveal>
      </div>
    </Section>
  );
}
