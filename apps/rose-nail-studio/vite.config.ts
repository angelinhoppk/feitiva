import { defineConfig, loadEnv, type Plugin } from 'vite';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const pages = [
  'index.html', 'servicos/index.html', 'galeria/index.html', 'estudio/index.html', 'faq/index.html',
  'agendar/index.html', 'agendamento/index.html', 'privacidade/index.html',
  'painel/index.html', 'painel/app/index.html',
];
const BASE = '/apps/rose-nail-studio/';

// Shared header/footer partials and SEO placeholders for the static pages.
//   <!--include:header-->  -> src/partials/header.html     %SITE% -> absolute site URL with base (canonical / og)
//   %ROBOTS% -> noindex unless VITE_INDEXABLE=true (private pages hard-code their own noindex)
function htmlParts(env: Record<string, string>): Plugin {
  const origin = (env.VITE_SITE_ORIGIN || 'https://feitiva.com.br').replace(/\/$/, '');
  const indexable = env.VITE_INDEXABLE === 'true';
  return {
    name: 'rn-html-parts',
    enforce: 'pre',
    // build: html is parsed before transformIndexHtml runs, so partials/placeholders must be resolved in `transform`; dev uses transformIndexHtml
    transform(html, id) { return id.endsWith('.html') ? { code: expand(html), map: null } : null; },
    transformIndexHtml: (html) => expand(html),
  };
  function expand(html: string): string {
    return html
        .replace(/<!--include:(\w+)-->/g, (_, n) => readFileSync(resolve(__dirname, `src/partials/${n}.html`), 'utf8'))
        .replace(/%SITE%/g, origin + BASE)
        .replace(/%BASE_URL%/g, BASE)
        .replace(/%ROBOTS%/g, indexable ? 'index,follow' : 'noindex,follow');
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  return {
    base: BASE,
    plugins: [htmlParts(env)],
    build: {
      rollupOptions: { input: Object.fromEntries(pages.map((p) => [p.replace(/\/?index\.html$/, '') || 'home', resolve(__dirname, p)])) },
    },
  };
});
