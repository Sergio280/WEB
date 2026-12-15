import AppStoreBadge from '../ui/AppStoreBadge.jsx';
import { useState } from 'react';
import { track } from '../../lib/track.js';
import { useLang } from '../../i18n/LanguageProvider.jsx';

// Entrada escalonada: cada elemento aparece una décima después del anterior.
// Lo hacía framer-motion con variantes y `custom`; ahora es una clase CSS
// (.anim-entrada) más el retardo en una variable. Mismos tiempos y misma curva.
const escalon = (i) => ({ '--anim-delay': `${i * 0.1}s` });

const REVIT_VERSIONS = ['Revit 2024', 'Revit 2025', 'Revit 2026', 'Revit 2027'];

export default function Hero() {
  const { t } = useLang();
  const h = t.hero;
  const [email, setEmail] = useState('');

  function irAPrueba(e) {
    e.preventDefault();
    const correo = email.trim();
    track('hero_cta_click', { cta: 'trial', con_email: correo ? 1 : 0 });
    if (correo) window.dispatchEvent(new CustomEvent('bims:trial-email', { detail: correo }));
    const destino = document.getElementById('trial');
    if (!destino) return;
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    destino.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
    if (window.history?.replaceState) window.history.replaceState(null, '', '#trial');
  }
  return (
    <header id="inicio" className="relative overflow-hidden">
      {/* Grid de ingeniería de fondo */}
      <div className="eng-grid eng-grid-fade pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute left-1/2 top-0 h-[40rem] w-[40rem] -translate-x-1/2 rounded-full bg-brand-500/10 blur-[120px]" />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:pt-24">
        {/* Columna texto */}
        <div>
          {/* La valoración vive AQUÍ, en la fila del eyebrow, y no abajo con la
              garantía: el hero es alto, y más abajo quedaba fuera del pliegue en
              cualquier portátil de 720-800 px y en móvil. Aquí se ve siempre, en
              hueco que estaba vacío, sin empujar nada. */}
          <div className="anim-entrada flex flex-wrap items-center gap-3" style={escalon(0)}>
            <span className="eyebrow">{h.eyebrow}</span>
            <AppStoreBadge />
          </div>

          <h1
            className="anim-entrada mt-5 font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl" style={escalon(1)}
          >
            {/* Sin <br> forzado: partía el título en «de 6 / horas / a 22
                minutos». Las cifras no se cortan por dentro (nowrap). */}
            {h.title.pre}<span className="whitespace-nowrap text-gradient">{h.title.h1}</span>{h.title.mid} {h.title.post}<span className="whitespace-nowrap text-gradient">{h.title.h2}</span>
          </h1>

          <p className="anim-entrada mt-6 max-w-xl text-lg leading-relaxed text-slate-400" style={escalon(2)}>
            {h.descPre}<strong className="text-slate-200">{h.descStrong}</strong>{h.descPost}
          </p>

          <div className="anim-entrada mt-7 flex flex-wrap items-center gap-2" style={escalon(3)}>
            {REVIT_VERSIONS.map((v) => (
              <span key={v} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300">
                {v}
              </span>
            ))}
          </div>

          {/* Captura de email en el hero. No registra nada: lleva el correo al
              formulario de prueba (#trial), lo rellena y pone el foco en el
              siguiente campo. Así el primer paso cuesta una tecla y un clic.
              Sin JS (antes de hidratar) el formulario sigue llevando a #trial. */}
          <form
            action="#trial"
            onSubmit={irAPrueba}
            className="anim-entrada mt-8 flex w-full max-w-xl flex-col gap-2 sm:flex-row" style={escalon(4)}
          >
            <label htmlFor="hero-email" className="sr-only">{h.emailLabel}</label>
            <input
              id="hero-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={h.emailPlaceholder}
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-ink-900/80 px-5 py-3.5 text-base text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
            <button type="submit" className="btn-primary animate-pulse-ring justify-center whitespace-nowrap text-base">
              {h.cta}
            </button>
          </form>

          <p className="anim-entrada mt-4 text-sm text-slate-500" style={escalon(5)}>
            {h.subNote}
            <a href="#video-demo" className="text-slate-300 underline underline-offset-2 hover:text-white">
              {h.subNoteLink}
            </a>
          </p>

          <div className="anim-entrada mt-5 flex items-center gap-2 text-sm text-slate-400" style={escalon(6)}>
            <span className="font-bold text-accent-green">✓</span>
            {h.guarantee}
          </div>
        </div>

        {/* Columna imagen: captura REAL de BIMS en Revit 2025 (comando
            «Encofrado Automatizado» generando paneles), no un mockup dibujado.
            Es un enlace a la demo en vídeo. En móvil se sirve un recorte
            vertical más ligero (vista 3D + diálogo) para que se lea bien. */}
        <div className="anim-mockup relative">
          <a
            href="#video-demo"
            onClick={() => track('hero_mockup_click', { target: 'video-demo' })}
            aria-label={h.shot.cta}
            className="group relative block overflow-hidden rounded-2xl border border-white/10 bg-ink-900 shadow-[0_30px_80px_-20px_rgba(45,125,255,0.45)] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
          >
            <picture>
              <source media="(max-width: 639px)" srcSet="/img/hero-encofrado-m.webp" width="720" height="459" />
              <img
                src="/img/hero-encofrado.webp"
                width="1280"
                height="650"
                alt={h.shot.alt}
                fetchpriority="high"
                className="block h-auto w-full transition-transform duration-500 group-hover:scale-[1.02]"
              />
            </picture>
            {/* Velo inferior para que el botón se lea sobre cualquier zona de la captura */}
            <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink-950/80 to-transparent" />
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-bold text-white shadow-glow transition-colors group-hover:bg-brand-400 sm:bottom-4 sm:left-4">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current"><path d="M8 5v14l11-7z" /></svg>
              {h.shot.cta}
            </span>
          </a>
          <p className="mt-3 text-center text-xs text-slate-500">{h.shot.caption}</p>
        </div>
      </div>
    </header>
  );
}
