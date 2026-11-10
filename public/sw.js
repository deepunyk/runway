const CACHE = 'runway-v1'
const SHELL = [
  './', './index.html', './manifest.webmanifest', './apple-touch-icon.png',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './assets/indoor.png', './assets/urban.png',
]
const indexURL = new URL('./index.html', self.location.href).href

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((name) => name.startsWith('runway-') && name !== CACHE).map((name) => caches.delete(name)),
  )).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    if (request.mode === 'navigate') {
      try {
        const response = await fetch(request)
        if (!response.ok) throw new Error('Navigation failed')
        await cache.put(indexURL, response.clone()).catch(() => {})
        return response
      } catch {
        const saved = await cache.match(indexURL)
        return saved || Response.error()
      }
    }
    const saved = await cache.match(request)
    if (saved) return saved
    const response = await fetch(request)
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone()).catch(() => {})
    return response
  })())
})
