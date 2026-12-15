// ─────────────────────────────────────────────────────────────────────────────
// prerender.mjs — Escribe la landing ya pintada dentro del HTML publicado.
//
// POR QUÉ: la web es una app de React. Sin este paso, dist/index.html y
// dist/en/index.html llevan un <div id="root"></div> VACÍO y todo el contenido
// lo pinta JavaScript en el navegador. Google lo acaba ejecutando (tarde, en una
// segunda pasada), pero Bing, los rastreadores de IA (ChatGPT, Perplexity,
// Claude) y las vistas previas de enlaces no: para ellos la página no tenía
// titular, ni comandos, ni precios, ni preguntas frecuentes.
//
// CÓMO: este mismo script compila con Vite el MISMO <App /> para Node
// (src/entry-server.jsx → app-v2/.ssr, que no se publica); aquí se renderiza una vez por idioma y se mete en #root. En el
// navegador, main.jsx detecta el HTML y React se engancha a él (hydrateRoot).
//
// A PRUEBA DE FALLOS: si algo sale mal aquí —un componente nuevo que use
// `window` al pintar, por ejemplo—, el script AVISA en el log del despliegue y
// deja el HTML como estaba (#root vacío). La web se publica y funciona igual que
// antes; lo único que se pierde, hasta arreglarlo, es el contenido para los
// buscadores. Nunca se rompe un despliegue por esto.
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const dist = join(appDir, '..', 'dist');
const ssrDir = join(appDir, '.ssr');

const MARCA = '<div id="root"></div>';
const PAGINAS = [
  { lang: 'es', archivo: join(dist, 'index.html') },
  { lang: 'en', archivo: join(dist, 'en', 'index.html') },
];

function aviso(msg) {
  console.warn(`\n⚠️  [prerender] ${msg}\n⚠️  [prerender] Se publica la página SIN prerenderizar (funciona igual, pero los buscadores ven menos).\n`);
}

let ok = 0;
try {
  // La compilación para Node va DENTRO del try (y no como otro paso de
  // `npm run build`): si fallara, cortaría el despliegue entero.
  const { build } = await import('vite');
  await build({
    root: appDir,
    logLevel: 'warn',
    build: {
      ssr: 'src/entry-server.jsx',
      outDir: ssrDir,
      emptyOutDir: true,
      copyPublicDir: false,
    },
  });

  const entrada = join(ssrDir, 'entry-server.js');
  if (!existsSync(entrada)) throw new Error(`no existe ${entrada}: la compilación para Node no generó la entrada`);
  const { render } = await import(pathToFileURL(entrada).href);

  for (const { lang, archivo } of PAGINAS) {
    try {
      const html = readFileSync(archivo, 'utf8');
      const veces = html.split(MARCA).length - 1;
      if (veces !== 1) throw new Error(`${archivo}: se esperaba 1 "${MARCA}" y hay ${veces}`);

      const app = render(lang);
      // Comprobación de cordura: una landing completa ocupa cientos de KB de
      // HTML. Si sale casi vacía es que algo falló sin lanzar error.
      if (typeof app !== 'string' || app.length < 20000 || !app.includes('id="precios"')) {
        throw new Error(`${archivo}: el render salió incompleto (${app ? app.length : 0} caracteres)`);
      }

      writeFileSync(archivo, html.replace(MARCA, `<div id="root">${app}</div>`));
      ok++;
      console.log(`[prerender] ${lang}: ${archivo.replace(dist, 'dist')} · ${Math.round(app.length / 1024)} KB de contenido visible para buscadores`);
    } catch (e) {
      aviso(`${lang}: ${e && e.message}`);
    }
  }
} catch (e) {
  aviso(e && e.stack ? e.stack : String(e));
} finally {
  // El bundle de Node solo sirve para este paso: no se publica.
  try { rmSync(ssrDir, { recursive: true, force: true }); } catch { /* nada que limpiar */ }
}

console.log(`[prerender] ${ok}/${PAGINAS.length} páginas prerenderizadas`);
