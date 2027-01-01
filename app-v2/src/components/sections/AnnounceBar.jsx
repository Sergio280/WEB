import { useLang } from '../../i18n/LanguageProvider.jsx';

// Barra superior de anuncio. UNA sola línea en cualquier ancho: antes eran dos
// en escritorio (oferta + píldora de versión con su detalle), y una barra que
// ocupa dos líneas empuja el hero hacia abajo sin vender más.
// Orden: novedad (en sm+) · oferta · enlace. En móvil solo oferta + enlace.
export default function AnnounceBar() {
  const { t } = useLang();
  const a = t.announce;
  return (
    <aside className="relative z-50 border-b border-brand-500/20 bg-gradient-to-r from-ink-900 via-brand-800/40 to-ink-900 text-[0.8rem] font-semibold text-slate-200">
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-3 whitespace-nowrap px-5 py-2">
        {a.version && (
          <span className="hidden items-center gap-1.5 rounded-full bg-brand-500/15 px-2.5 py-0.5 text-[0.72rem] text-brand-200 ring-1 ring-brand-400/30 md:inline-flex">
            {a.version}
            {a.versionDetail && <span className="hidden font-normal text-brand-300/90 xl:inline">· {a.versionDetail}</span>}
          </span>
        )}
        <span>
          <strong className="text-white">{a.free}</strong>
          <span className="hidden sm:inline">{a.desc}</span>
        </span>
        <a href="#trial" className="text-brand-300 underline-offset-2 hover:text-white hover:underline">
          {a.cta}
        </a>
      </div>
    </aside>
  );
}
