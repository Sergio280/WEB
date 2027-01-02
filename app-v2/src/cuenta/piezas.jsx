import { useId } from 'react';

/** Columnas que en el móvil no caben: van aparte, para no tener que desplazar la tabla. */
export const MOVIL = 'max-sm:hidden';
/** La fila que las lleva, bajo la suya. `datos`: [rótulo, valor][] */
export const FilaMovil = ({ columnas, datos }) => (
  <tr className="text-left font-normal text-slate-400 sm:hidden"><td colSpan={columnas} className="px-2 pb-2">
    {datos.map(([k, v], i) => <span key={k}>{i > 0 && ' · '}<span className="whitespace-nowrap">{k}: {v}</span></span>)}
  </td></tr>
);

export function Tarjeta({ titulo, nota, className = '', children }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-white/10 bg-ink-800 p-5 sm:p-6 ${className}`}>
      {titulo && (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-white">{titulo}</h2>
          {nota && <p className="text-sm text-slate-400">{nota}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

// brand-600 y no 500: con texto blanco, el 500 no llega al contraste 4,5:1.
export function Boton({ tono = 'fuerte', className = '', ...resto }) {
  const estilo = tono === 'fuerte' ? 'bg-brand-600 text-white hover:bg-brand-700' : 'border border-white/20 text-slate-200 hover:bg-white/10';
  return <button className={`rounded-full px-5 py-2.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${estilo} ${className}`} {...resto} />;
}

export const claseCampo =
  'w-full rounded-lg border border-white/20 bg-ink-900 px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40';

export function Campo({ etiqueta, ayuda, onChange, className = '', ...resto }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-200">{etiqueta}</label>
      <input id={id} aria-describedby={ayuda ? `${id}-a` : undefined} className={`${claseCampo} ${className}`} onChange={(e) => onChange(e.target.value)} {...resto} />
      {ayuda && <p id={`${id}-a`} className="mt-1 text-xs text-slate-400">{ayuda}</p>}
    </div>
  );
}

export function Aviso({ tipo = 'nota', className = '', children }) {
  const error = tipo === 'error';
  return (
    <div role={error ? 'alert' : undefined}
      className={`rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-400/40 bg-red-500/10 text-red-200' : 'border-accent-amber/40 bg-accent-amber/10 text-amber-100'} ${className}`}>
      {children}
    </div>
  );
}
