/* Decode Analytics — offline básico (reels @ovinifontes + @dev.matheusreis).
 * Cacheia só a vitrine pública. Nunca cacheia área logada, PDV, financeiro,
 * API, autenticação nem respostas do Supabase. */
const CACHE = "decode-public-v2";
const PRECACHE = ["/offline.html", "/manifest.webmanifest", "/brand/decode-logo.png"];
const PRIVATE_PREFIXES = [
  "/api",
  "/auth",
  "/pdv",
  "/cash",
  "/vendas",
  "/catalog-admin",
  "/dashboard",
  "/admin",
  "/assistente",
  "/carrinho",
  "/orcamento",
  "/settings",
  "/profile",
  "/clients",
  "/orders",
  "/quotes",
  "/receivables",
  "/pagamentos",
  "/inventory",
  "/services",
  "/users",
  "/brand",
  "/contracts",
  "/subscriptions",
  "/closures",
  "/calculator",
  "/ella",
  "/ella-sandbox",
  "/ella-training",
  "/ai-logs",
  "/sandbox-run",
];

function isPrivatePath(pathname) {
  return PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isPrivatePath(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || caches.match("/offline.html");
        }),
    );
    return;
  }

  const isStatic =
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/brand/") ||
    url.pathname.startsWith("/ella/") ||
    /\.(?:css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname);
  if (!isStatic) return;

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
