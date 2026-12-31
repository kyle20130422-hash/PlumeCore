/* PlumeCore offline application shell. */
const CACHE_PREFIX = 'plumecore-web-';
const CACHE_VERSION = '1.4.87';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const PRECACHE = ["index.html","editor/js/i18n.js","welcome.html","guide/index.html","llms.txt","manifest.webmanifest","hub/index.html","hub/styles.css","hub/app.js","video/index.html","video/styles.css","video/app.js","builder/index.html","editor/index.html","editor/css/editor.css","editor/assets/plumecore.svg","editor/native/plume_material_core.wasm","editor/js/app-archive.js","editor/js/priority-system.js","editor/js/command-system.js","editor/js/low-level-code.js","editor/js/script-language.js","editor/js/template-system.js","editor/js/room-system.js","editor/js/world-streaming-system.js","editor/js/collision-filter-system.js","editor/js/contact-event-system.js","editor/js/component-system.js","editor/js/embedded-command-system.js","editor/js/ui-system.js","editor/js/post-process-system.js","editor/js/shape-geometry.js","editor/js/contact-physics.js","editor/js/physics-advanced.js","editor/js/spatial-index.js","editor/js/physics-query.js","editor/js/asset-database.js","editor/js/material-core.js","editor/js/color-replace.js","editor/js/material-renderer.js","editor/js/lighting-system.js","editor/js/engine-source-access.js","editor/js/editor-panels.js","editor/js/electron-fs-adapter.js","editor/js/hub-project-bridge.js","editor/js/browser-storage.js","editor/js/engine-suite.js","editor/js/engine-commands.js","editor/js/multiplayer-network.js","editor/js/particle-contact-events.js","editor/js/appearance-audio.js","editor/js/three-d-system.js","editor/js/external-editor.js","editor/js/external-tools.js","editor/vendor/three.module.js","editor/vendor/three.core.js","editor/vendor/three.LICENSE","editor/js/three-d-renderer.mjs","editor/js/core.js","editor/js/player-map-system.js","editor/js/extension-sdk.js","editor/js/runtime-profiler.js","editor/js/authoring-system.js","editor/js/plumecore-ai.js","editor/js/browser-platform.js"];
const scopeUrl = new URL(self.registration.scope);
const absoluteAssets = PRECACHE.map(path => new URL(path, scopeUrl).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(absoluteAssets);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        const cached = await caches.match(request);
        return cached || caches.match(new URL('index.html', scopeUrl).href);
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return new Response('PlumeCore 離線資源尚未快取。請先連線開啟一次編輯器。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
