import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const pages = [
  'index.html', 'servicos/index.html', 'galeria/index.html', 'estudio/index.html', 'faq/index.html',
  'agendar/index.html', 'agendamento/index.html', 'privacidade/index.html',
  'painel/index.html', 'painel/app/index.html',
];

export default defineConfig({
  base: '/apps/rose-nail-studio/',
  build: {
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p.replace(/\/?index\.html$/, '') || 'home', resolve(__dirname, p)])) },
  },
});
