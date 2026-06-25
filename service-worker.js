// ══════════════════════════════════════════════
//  RPG Ablube — Service Worker
//  Cache Strategy: Cache First + Network Fallback
// ══════════════════════════════════════════════

const CACHE_NAME = 'rpg-ablube-v2';
const CACHE_VERSION = 2;

// Arquivos a serem cacheados na instalação
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  // Google Fonts (pode falhar offline — tratado abaixo)
  'https://fonts.googleapis.com/css2?family=Cinzel+Decorative:wght@400;700;900&family=Cinzel:wght@400;600;700&family=IM+Fell+English:ital@0;1&family=Share+Tech+Mono&display=swap'
];

// ── INSTALL: pre-cache dos arquivos principais ──
self.addEventListener('install', event => {
  console.log('[SW] Installing v' + CACHE_VERSION);
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        // Cacheia arquivos locais com garantia
        // Fontes externas: ignora falha (optional)
        const localAssets = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
        const externalAssets = PRECACHE_ASSETS.filter(a => !localAssets.includes(a));

        return cache.addAll(localAssets)
          .then(() => Promise.allSettled(
            externalAssets.map(url => cache.add(url).catch(() => null))
          ));
      })
      .then(() => {
        console.log('[SW] Pre-cache completo');
        return self.skipWaiting(); // Ativa imediatamente
      })
  );
});

// ── ACTIVATE: limpa caches antigos ──
self.addEventListener('activate', event => {
  console.log('[SW] Activating v' + CACHE_VERSION);
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames
            .filter(name => name !== CACHE_NAME)
            .map(name => {
              console.log('[SW] Deleting old cache:', name);
              return caches.delete(name);
            })
        );
      })
      .then(() => self.clients.claim()) // Controla todas as abas abertas
  );
});

// ── FETCH: Cache First → Network Fallback ──
self.addEventListener('fetch', event => {
  // Ignora requests não-GET e chrome-extension
  if (event.request.method !== 'GET') return;
  if (event.request.url.startsWith('chrome-extension://')) return;

  event.respondWith(
    caches.match(event.request)
      .then(cachedResponse => {
        if (cachedResponse) {
          // Encontrou no cache → retorna imediatamente
          // Em background, tenta atualizar o cache
          const fetchPromise = fetch(event.request)
            .then(networkResponse => {
              if (networkResponse && networkResponse.status === 200 && networkResponse.type !== 'opaque') {
                const responseClone = networkResponse.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseClone));
              }
              return networkResponse;
            })
            .catch(() => null); // Ignora falha de rede silenciosamente

          return cachedResponse;
        }

        // Não está no cache → busca na rede e cacheia
        return fetch(event.request)
          .then(networkResponse => {
            if (!networkResponse || networkResponse.status !== 200) {
              return networkResponse;
            }

            // Cacheia apenas recursos do mesmo domínio ou CORS explícito
            if (networkResponse.type !== 'opaque') {
              const responseClone = networkResponse.clone();
              caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseClone));
            }

            return networkResponse;
          })
          .catch(() => {
            // Offline e não está no cache
            // Para navegação (HTML), retorna o index.html como fallback
            if (event.request.destination === 'document') {
              return caches.match('./index.html');
            }
            return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
          });
      })
  );
});

// ── MESSAGE: força atualização quando solicitado ──
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
