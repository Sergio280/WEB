// ─────────────────────────────────────────────────────────────────────────────
// paginas.mjs — Escribe en dist/ una página HTML por tarea e idioma, más la del
// plan Empresa, y las añade al sitemap. El contenido está en src/data/paginas.js
// y src/data/empresa.js; los pasos, en useCases de src/i18n/translations.js.
//
// Son HTML sin React: cargan rápido y el buscador lo lee todo a la primera.
// Un fallo aquí SÍ corta la compilación: publicar enlaces rotos en el pie sería
// peor que no desplegar.
// ─────────────────────────────────────────────────────────────────────────────
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGINAS, rutaPagina } from '../src/data/paginas.js';
import { EMPRESA, RUTA_EMPRESA } from '../src/data/empresa.js';
import { translations } from '../src/i18n/translations.js';
import { PRECIOS_PEN, PRECIOS_USD } from '../src/data/pricing.js';
import { APPSTORE_URL, EMAIL } from '../src/data/nav.js';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const SITIO = 'https://bimsaddin.com';
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const usd = `$${PRECIOS_USD.individual.monthly.toFixed(2)}`;

const T = {
  es: {
    prueba: 'Probar gratis 14 días',
    sinTarjeta: 'Sin tarjeta · Revit 2024 a 2027 · Windows 10 y 11',
    como: 'Cómo se hace con BIMS',
    despiece: 'Del modelo a la planilla de corte',
    video: 'Ver el video en YouTube',
    preguntas: 'Preguntas frecuentes',
    precioH: 'Cuánto cuesta',
    precio: `Desde S/${PRECIOS_PEN.individual['1m']} al mes en Perú y ${usd} al mes en otros países. Si en los primeros 7 días no te convence, te devolvemos el dinero.`,
    planes: 'Ver planes',
    privacidad: 'Política de privacidad',
    otras: 'Más tareas que resuelve BIMS',
    inicio: 'Inicio',
    tienda: 'Ficha en la tienda de Autodesk',
    otroIdioma: 'English',
  },
  en: {
    prueba: 'Try it free for 14 days',
    sinTarjeta: 'No card needed · Revit 2024 to 2027 · Windows 10 and 11',
    como: 'How it works with BIMS',
    despiece: 'From the model to the cutting list',
    video: 'Watch the video on YouTube',
    preguntas: 'Frequently asked questions',
    precioH: 'Pricing',
    precio: `From ${usd} a month. If you are not happy within the first 7 days, we refund your money.`,
    planes: 'See plans',
    privacidad: 'Privacy policy',
    otras: 'More tasks BIMS handles',
    inicio: 'Home',
    tienda: 'Autodesk store listing',
    otroIdioma: 'Español',
  },
};

const CSS = `*{box-sizing:border-box}
body{margin:0;background:#060a14;color:#cbd5e1;font:17px/1.65 "Plus Jakarta Sans",system-ui,sans-serif}
a{color:#7db3ff}a:focus-visible{outline:3px solid #fbbf24;outline-offset:3px}
.w{max-width:820px;margin:0 auto;padding:0 20px}
header .w{display:flex;justify-content:space-between;align-items:center;gap:16px;padding-top:18px;padding-bottom:18px}
header a{text-decoration:none;font-weight:600}.m{color:#fff;font-size:20px;font-weight:800}
h1,h2,h3{font-family:"Bricolage Grotesque",system-ui,sans-serif;color:#fff;line-height:1.2;text-wrap:balance}
h1{font-size:clamp(30px,5.5vw,46px);margin:36px 0 18px}h2{font-size:27px;margin:52px 0 16px}
h3{font-size:19px;margin:26px 0 6px}p{margin:0 0 14px}
.b{display:inline-block;background:#1a6ac8;color:#fff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:12px;margin:14px 0 8px}
.b:hover{background:#0f4d9e}.n{color:#94a3b8;font-size:15px}
.v{display:block;margin:30px 0;text-decoration:none}.v span{display:block;margin-top:8px}
.v img{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:14px;display:block}
table{width:100%;border-collapse:collapse;margin:0 0 16px;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:12px 10px;border-bottom:1px solid #1c2740}thead th{color:#94a3b8;font-size:15px}tbody th,tbody td:nth-child(2){color:#fff}
.p{font-family:"Bricolage Grotesque",system-ui,sans-serif;font-weight:700;font-size:23px;color:#fff;margin-bottom:6px}
ol,ul{padding-left:22px}li{margin-bottom:10px}
footer{border-top:1px solid #1c2740;margin-top:60px;padding:26px 0;color:#94a3b8;font-size:15px}`;

// Misma cuenta de Analytics que la portada, y el mismo registro de origen que
// src/lib/origen.js (si cambia uno, cambiar el otro).
const SCRIPTS = `<script async src="/ga4/gtag.js"></script>
<script>
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
gtag('js',new Date());gtag('config','G-P5ZL4FBL4S',{transport_url:'${SITIO}'});
try{
  var o=JSON.parse(localStorage.getItem('bims_origen')||'null');
  if(!o||Date.now()-o.at>7776000000){
    var q=new URLSearchParams(location.search),r='';
    try{r=new URL(document.referrer).hostname}catch(e){}
    if(r===location.hostname)r='';
    localStorage.setItem('bims_origen',JSON.stringify({s:q.get('utm_source')||'',m:q.get('utm_medium')||'',c:q.get('utm_campaign')||'',r:r,p:location.pathname,at:Date.now()}));
  }
}catch(e){}
</script>`;

const pasos = (caso) =>
  `<ol>${caso.steps.map((s) => `<li><strong>${esc(s.t)}.</strong> ${esc(s.d)}</li>`).join('')}</ol>`;

// Armazón común: cabecera, metadatos y pie. `ruta` es { es, en }.
function marco({ lang, d, ruta, cuerpo }) {
  const t = T[lang];
  const otro = lang === 'es' ? 'en' : 'es';
  const url = SITIO + ruta[lang];
  const casa = lang === 'en' ? '/en/' : '/';
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.title)}</title>
<meta name="description" content="${esc(d.desc)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="es" href="${SITIO}${ruta.es}">
<link rel="alternate" hreflang="en" href="${SITIO}${ruta.en}">
<link rel="alternate" hreflang="x-default" href="${SITIO}${ruta.es}">
<meta property="og:type" content="article"><meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(d.h1)}"><meta property="og:description" content="${esc(d.desc)}">
<meta property="og:image" content="${SITIO}/icono/og-cover.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icono/favicon.ico">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap">
<style>${CSS}</style>
${SCRIPTS}
</head>
<body>
<header><div class="w"><a class="m" href="${casa}">BIMS</a><a href="${ruta[otro]}" hreflang="${otro}" lang="${otro}">${t.otroIdioma}</a></div></header>
<main class="w">
${cuerpo}
</main>
<footer><div class="w"><a href="${casa}">${t.inicio}</a> · <a href="${APPSTORE_URL[lang]}">${t.tienda}</a> · <a href="mailto:${EMAIL}">${EMAIL}</a></div></footer>
</body>
</html>
`;
}


function html(p, lang) {
  const d = p[lang];
  const t = T[lang];
  const casos = translations[lang].useCases.cases;
  if (!casos[p.caso] || (p.extra && !casos[p.extra])) {
    throw new Error(`[paginas] falta el caso «${p.caso}» en ${lang}`);
  }
  const casa = lang === 'en' ? '/en/' : '/';
  const destino = p.soloPago ? '#precios' : '#trial';
  const boton = p.soloPago ? t.planes : t.prueba;
  const politica = lang === 'en' ? '/privacy-policy-en.html' : '/privacy-policy.html';
  const yt = typeof p.video === 'object' ? p.video[lang] : p.video;
  const cuerpo = `<h1>${esc(d.h1)}</h1>
<p>${esc(d.resumen)}</p>
<a class="b" href="${casa}${destino}">${boton}</a>
<p class="n">${d.aviso ? esc(d.aviso) : t.sinTarjeta}</p>
${yt ? `<a class="v" href="https://www.youtube.com/watch?v=${yt}" target="_blank" rel="noopener"><img src="https://i.ytimg.com/vi/${yt}/hqdefault.jpg" width="480" height="270" alt="" loading="lazy"><span>${t.video}</span></a>` : ''}
<h2>${t.como}</h2>
${pasos(casos[p.caso])}
${p.extra ? `<h2>${t.despiece}</h2><p>${esc(casos[p.extra].intro)}</p>${pasos(casos[p.extra])}` : ''}
<h2>${t.preguntas}</h2>
${d.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n')}
${p.soloPago ? `<p><a href="${politica}">${t.privacidad}</a></p>` : ''}
<h2>${t.precioH}</h2>
<p>${esc(t.precio)} <a href="${casa}#precios">${t.planes}</a></p>
<a class="b" href="${casa}${destino}">${boton}</a>
<h2>${t.otras}</h2>
<ul>${PAGINAS.filter((x) => x !== p).map((x) => `<li><a href="${rutaPagina(x, lang)}">${esc(x[lang].menu)}</a></li>`).join('')}</ul>`;
  return marco({ lang, d, ruta: { es: rutaPagina(p, 'es'), en: rutaPagina(p, 'en') }, cuerpo });
}

// Plan Empresa: no es una tarea, así que tiene su propio cuerpo.
function htmlEmpresa(lang) {
  const d = EMPRESA[lang];
  const boton = (contexto) =>
    `<a class="b" href="${esc(d.whatsapp)}" target="_blank" rel="noopener" onclick="gtag('event','whatsapp_click',{context:'${contexto}'})">${esc(d.boton)}</a>
<p class="n">${esc(d.nota)} <a href="mailto:${EMAIL}?subject=${encodeURIComponent(d.asunto)}">${EMAIL}</a>.</p>`;
  const lista = (items) => `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const cuerpo = `<h1>${esc(d.h1)}</h1>
<p>${esc(d.resumen)}</p>
${boton('empresa_inicio')}
<h2>${esc(d.pilotoH)}</h2>
<p class="p">${esc(d.pilotoPrecio)}</p>
<p>${esc(d.pilotoDetalle)}</p>
${pasos({ steps: d.pasos.map(([t, x]) => ({ t, d: x })) })}
<h3>${esc(d.noIncluyeH)}</h3>
<p>${esc(d.noIncluye)}</p>
<h2>${esc(d.planH)}</h2>
${d.tabla ? `<table><thead><tr>${d.tabla.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
<tbody>${d.tabla.filas.map(([eq, ...r]) => `<tr><th scope="row">${esc(eq)}</th>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
<p>${esc(d.tablaNota)}</p>
<h3>${esc(d.incluyeH)}</h3>
${lista(d.incluye)}
${boton('empresa_plan')}
<h2>${esc(d.tareasH)}</h2>
<ul>${PAGINAS.map((x) => `<li><a href="${rutaPagina(x, lang)}">${esc(x[lang].menu)}</a></li>`).join('')}</ul>
<h2>${esc(d.faqH)}</h2>
${d.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n')}
<p><a href="${lang === 'en' ? '/privacy-policy-en.html' : '/privacy-policy.html'}">${T[lang].privacidad}</a></p>`;
  return marco({ lang, d, ruta: RUTA_EMPRESA, cuerpo });
}

const entradas = [];
const salidas = [
  ...PAGINAS.map((p) => ({ ruta: { es: rutaPagina(p, 'es'), en: rutaPagina(p, 'en') }, html: (lang) => html(p, lang) })),
  { ruta: RUTA_EMPRESA, html: htmlEmpresa },
];
for (const { ruta, html: escribir } of salidas) {
  for (const lang of ['es', 'en']) {
    const dir = join(dist, ...ruta[lang].split('/').filter(Boolean));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), escribir(lang));
    entradas.push(`  <url>
    <loc>${SITIO}${ruta[lang]}</loc>
    <xhtml:link rel="alternate" hreflang="es" href="${SITIO}${ruta.es}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${SITIO}${ruta.en}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITIO}${ruta.es}"/>
  </url>`);
  }
}

const mapa = join(dist, 'sitemap.xml');
const xml = readFileSync(mapa, 'utf8');
if (!xml.includes('</urlset>')) throw new Error('[paginas] sitemap.xml sin </urlset>');
writeFileSync(mapa, xml.replace('</urlset>', `${entradas.join('\n')}\n</urlset>`));
console.log(`[paginas] ${entradas.length} páginas escritas y añadidas al sitemap`);
