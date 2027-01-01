import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import ErrorBoundary from '../components/ui/ErrorBoundary.jsx';
import Cuenta from './Cuenta.jsx';
import '../index.css';

// El idioma lo decide la página (/cuenta/ o /en/account/), no la IP.
const lang = document.documentElement.lang === 'en' ? 'en' : 'es';
const caida = <p className="p-10 text-center text-white">No pudimos cargar la página. Recárgala. · We couldn’t load the page. Please reload.</p>;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fallback={caida}>
      <Cuenta lang={lang} />
    </ErrorBoundary>
  </StrictMode>
);
