// Service worker mínimo: permite instalar o painel como aplicativo.
// Não guarda nenhum dado de paciente em cache: tudo vem sempre do servidor.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
