import Reveal from '../ui/Reveal.jsx';
import { CLIENTES } from '../../data/clientes.js';
import { useLang } from '../../i18n/LanguageProvider.jsx';

// Franja de logos de clientes. No se pinta nada mientras data/clientes.js esté
// vacío: el hueco queda preparado para cuando haya logos reales autorizados.
export default function Clientes() {
  const { t } = useLang();
  if (!CLIENTES.length) return null;

  return (
    <section aria-label={t.clientes.title} className="px-5 py-10">
      <Reveal className="mx-auto max-w-5xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">{t.clientes.title}</p>
        <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
          {CLIENTES.map((c) => (
            <li key={c.nombre}>
              <img
                src={c.logo}
                alt={c.nombre}
                loading="lazy"
                className="h-8 w-auto opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0"
              />
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
