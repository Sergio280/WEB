import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.jsx';
import { LanguageProvider } from './i18n/LanguageProvider.jsx';
import ErrorBoundary from './components/ui/ErrorBoundary.jsx';
import './index.css';
import { captureGclid } from './lib/gclid.js';
import { captureOrigen } from './lib/origen.js';

// Último recurso: si algo revienta en el render y no lo atrapa ninguna frontera
// más cercana, React vacía #root y el visitante ve una página EN BLANCO sin
// ninguna pista de qué hacer. Al menos se le dice que recargue — la mayoría de
// estos fallos (un trozo del bundle que ya no existe tras un despliegue) se
// arreglan solos al recargar. El texto va en los dos idiomas porque a estas
// alturas el proveedor de idioma puede ser justamente lo que ha fallado.
const PaginaCaida = (
  <div style={{ maxWidth: '32rem', margin: '4rem auto', padding: '0 1.25rem', textAlign: 'center', fontFamily: 'system-ui, sans-serif', color: '#cbd5e1' }}>
    <p style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff' }}>
      No pudimos cargar la página · We couldn’t load the page
    </p>
    <p style={{ marginTop: '.75rem', fontSize: '.9rem' }}>
      Vuelve a cargarla para reintentar. Si sigue fallando, escríbenos a soporte@bimsaddin.com.
    </p>
    <button
      onClick={() => window.location.reload()}
      style={{ marginTop: '1.25rem', borderRadius: '999px', border: 0, background: '#2d7dff', color: '#fff', padding: '.7rem 1.6rem', fontWeight: 700, cursor: 'pointer' }}
    >
      Recargar · Reload
    </button>
  </div>
);

// Captura el gclid del anuncio apenas carga la app (antes de que el usuario
// navegue). Se lee al enviar el formulario de trial.
captureGclid();
captureOrigen();

const arbol = (
  <StrictMode>
    <ErrorBoundary fallback={PaginaCaida}>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>
);

const contenedor = document.getElementById('root');

// El HTML de la página ya trae la landing pintada (scripts/prerender.mjs la
// genera al compilar), así que React se ENGANCHA a ese HTML en vez de borrarlo
// y volver a pintarlo: el visitante ve el contenido antes y sin parpadeo.
//
// Si #root llega vacío —`npm run dev`, o un despliegue en el que el
// prerenderizado falló y se publicó la versión de siempre— se pinta desde cero,
// exactamente como antes. Cualquier diferencia entre el HTML generado y el
// primer render la corrige React solo, repintando: nunca deja la página rota.
if (contenedor.firstElementChild) {
  hydrateRoot(contenedor, arbol, {
    onRecoverableError(error) {
      // Se repintó por una diferencia con el HTML generado. La página funciona
      // igual; se avisa a Clarity para poder detectarlo si se repite.
      try {
        if (typeof window.clarity === 'function') window.clarity('event', 'hydration_recovered');
      } catch {
        /* la analítica nunca puede romper la página */
      }
      if (import.meta.env.DEV) console.warn(error);
    },
  });
} else {
  createRoot(contenedor).render(arbol);
}
