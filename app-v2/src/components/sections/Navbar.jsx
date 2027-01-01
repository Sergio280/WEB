import { useEffect, useState } from 'react';
import { useLang } from '../../i18n/LanguageProvider.jsx';
import { track, trackYNavegar } from '../../lib/track.js';
import { MENU_CUENTA, RUTA_CUENTA } from '../../data/cuenta.js';

// Botón para cambiar de idioma (ES ⇄ EN). Muestra el idioma al que se cambia.
function LangToggle({ className = '' }) {
  const { t, lang, toggleLang } = useLang();
  return (
    <button
      type="button"
      onClick={() => {
        // Cambiar de idioma es ahora una navegación de verdad (cada idioma es
        // su propia página), así que hay que dar tiempo a que el evento salga.
        const destino = lang === 'es' ? 'en' : 'es';
        trackYNavegar('lang_switch', { to: destino }, toggleLang);
      }}
      aria-label={`${t.langSwitch.label}: ${t.langSwitch.aria}`}
      title={t.langSwitch.toGo}
      className={`flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-sm font-bold text-slate-200 transition-colors hover:border-brand-500/40 hover:text-white ${className}`}
    >
      {/* El globo se oculta por debajo de 400 px para dejar sitio al botón
          de prueba de la barra móvil sin desbordar la fila. */}
      <span aria-hidden="true" className="hidden min-[400px]:inline">🌐</span>
      {t.langSwitch.label}
    </button>
  );
}

export default function Navbar() {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Navegación a un ancla desde el MENÚ MÓVIL.
  //
  // El enlace hacía dos cosas a la vez: cerrar el menú (setOpen(false)) y dejar
  // que el navegador siguiera el href. Pero cerrar el menú DESMONTA el propio
  // <a> antes de que el navegador ejecute la acción por defecto, y entonces el
  // salto se pierde: el menú se cierra y la página no se mueve. Para el usuario
  // es un clic que no hizo nada — justo lo que registran las grabaciones.
  //
  // Aquí se hace el recorrido a mano: se cierra el menú, se actualiza el hash
  // (para que «atrás» y el enlace compartible sigan funcionando) y se baja a la
  // sección en el fotograma siguiente, ya con el menú plegado, para que el alto
  // que libera no descuadre el destino.
  function irAlAncla(e, href) {
    if (!href || !href.startsWith('#')) return; // enlaces externos: sin tocar
    const destino = document.getElementById(href.slice(1));
    if (!destino) return; // sin destino, que decida el navegador
    e.preventDefault();
    setOpen(false);
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => {
      destino.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
      if (window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState(null, '', href);
      }
    });
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <nav
      className={`sticky top-0 z-40 transition-all duration-300 ${
        scrolled ? 'border-b border-white/10 bg-ink-950/80 backdrop-blur-xl' : 'border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-3.5">
        <a href="#inicio" className="flex items-center gap-2.5 font-display text-lg font-extrabold text-white">
          <img src="/icono/favicon-32.png" alt="" className="h-7 w-7 rounded-md" />
          BIMS
        </a>

        {/* EL MENÚ COMPLETO EMPIEZA EN `lg`, NO EN `md`.
            Los seis enlaces más Descargar, el idioma y el CTA ocupan 870 px en
            español (805 px en inglés). En `md` (768 px) solo hay 728 px útiles
            tras el padding, así que la fila se salía y arrastraba con ella el
            scroll horizontal de TODA la página — en iPad vertical, que es
            exactamente 768 px, y hasta los 899 px.
            En `lg` (1024 px) quedan 984 px útiles: caben los 870 con holgura.
            Entre 768 y 1023 px se muestra la hamburguesa, que ya se medía
            limpia en todos esos anchos. */}
        <ul className="ml-auto hidden items-center gap-1 lg:flex">
          {t.nav.links.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="rounded-lg px-2.5 py-2 text-sm font-medium xl:px-3.5 text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
              >
                {l.label}
              </a>
            </li>
          ))}
          <li>
            <a href={RUTA_CUENTA[lang]} className="whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium xl:px-3.5 text-slate-300 transition-colors hover:bg-white/5 hover:text-white">
              {MENU_CUENTA[lang]}
            </a>
          </li>
          <li className="ml-1">
            <a
              href="#descargar"
              onClick={() => track('nav_download_click')}
              className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-slate-200 transition-colors hover:border-brand-500/40 hover:text-white"
            >
              <span aria-hidden="true">⬇</span>
              {t.nav.download}
            </a>
          </li>
          <li>
            <LangToggle />
          </li>
          <li>
            <a href="#trial" className="ml-2 whitespace-nowrap rounded-full bg-brand-550 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-600">
              {t.nav.cta}
            </a>
          </li>
        </ul>

        {/* Toggle de idioma + hamburguesa (hasta `lg`, ver el bloque de arriba) */}
        <div className="ml-auto flex items-center gap-2 lg:hidden">
          {/* Botón de prueba SIEMPRE visible en móvil. Antes, por debajo de
              1024 px la única llamada a la acción de la barra estaba dentro de
              la hamburguesa: quien bajaba por la página en el móvil —la mayoría
              de las visitas que llegan de anuncios— no tenía a la vista cómo
              empezar la prueba. Por debajo de 360 px no cabe sin desbordar la
              fila (y con ella el scroll horizontal de toda la página), así que
              ahí se queda solo en el menú, como antes. */}
          <a
            href="#trial"
            onClick={(e) => { track('nav_cta_click', { where: 'mobile_bar' }); irAlAncla(e, '#trial'); }}
            className="hidden whitespace-nowrap rounded-full bg-brand-550 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-brand-600 min-[360px]:inline-flex"
          >
            {t.nav.ctaShort}
          </a>
          <LangToggle />
          <button
            className="flex h-10 w-10 flex-col items-center justify-center gap-1.5"
            onClick={() => setOpen((v) => !v)}
            aria-label={t.nav.menu}
          >
            <span className={`h-0.5 w-6 rounded bg-slate-200 transition-all ${open ? 'translate-y-2 rotate-45' : ''}`} />
            <span className={`h-0.5 w-6 rounded bg-slate-200 transition-all ${open ? 'opacity-0' : ''}`} />
            <span className={`h-0.5 w-6 rounded bg-slate-200 transition-all ${open ? '-translate-y-2 -rotate-45' : ''}`} />
          </button>
        </div>
      </div>

      {/* Menú móvil desplegable.
          La barra es `sticky top-0`, así que el menú queda anclado con ella: si
          es más alto que la ventana (móvil en horizontal, o pantallas cortas),
          las últimas opciones quedarían fuera y sin forma de alcanzarlas. Se
          limita el alto a la ventana menos la barra (~4rem) y se deja que
          scrollee por dentro. */}
      {open && (
        <ul
          className="flex max-h-[calc(100vh-4rem)] flex-col gap-1 overflow-y-auto overscroll-contain border-t border-white/10 bg-ink-900/95 px-5 py-3 backdrop-blur-xl lg:hidden"
          style={{ maxHeight: 'calc(100dvh - 4rem)' }}
        >
          {t.nav.links.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                onClick={(e) => irAlAncla(e, l.href)}
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
              >
                {l.label}
              </a>
            </li>
          ))}
          <li>
            <a href={RUTA_CUENTA[lang]} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white">
              {MENU_CUENTA[lang]}
            </a>
          </li>
          <li>
            <a
              href="#descargar"
              onClick={(e) => { track('nav_download_click'); irAlAncla(e, '#descargar'); }}
              className="mt-1 block rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-center text-sm font-bold text-slate-200"
            >
              ⬇ {t.nav.download}
            </a>
          </li>
          <li>
            <a
              href="#trial"
              onClick={(e) => irAlAncla(e, '#trial')}
              className="mt-1 block rounded-full bg-brand-550 px-4 py-2.5 text-center text-sm font-bold text-white"
            >
              {t.nav.cta}
            </a>
          </li>
        </ul>
      )}
    </nav>
  );
}
