// ─────────────────────────────────────────────────────────────────────────────
// entry-server.jsx — Render de la landing en Node, SOLO al compilar.
//
// Lo usa scripts/prerender.mjs para escribir el HTML de "/" y de "/en/" dentro
// de <div id="root">. Sin esto el HTML servido llegaba vacío: quien no ejecuta
// JavaScript (la primera pasada de Google, Bing, los rastreadores de IA, las
// vistas previas de WhatsApp/LinkedIn) no veía ni un titular ni un precio.
//
// Es el MISMO <App /> que pinta el navegador. No hay una segunda versión de la
// página que mantener: cambiar un texto en translations.js lo cambia aquí.
// ─────────────────────────────────────────────────────────────────────────────
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import App from './App.jsx';
import { LanguageProvider } from './i18n/LanguageProvider.jsx';

export function render(lang) {
  return renderToString(
    <StrictMode>
      <LanguageProvider lang={lang}>
        <App />
      </LanguageProvider>
    </StrictMode>
  );
}
