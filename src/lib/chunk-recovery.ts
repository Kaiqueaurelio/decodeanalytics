// Após um deploy, uma aba aberta com o bundle antigo pode tentar carregar
// chunks (hashes) que não existem mais e cair na tela de erro. Detectamos
// esse erro específico e recarregamos uma única vez para pegar a versão nova.
const RELOAD_KEY = "decode:chunk-reload-at";

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|chunkloaderror|loading chunk \d+ failed/i.test(
    message,
  );
}

/** Recarrega no máximo uma vez a cada 30s. Retorna true se recarregou. */
export function reloadOnceForChunkError(error: unknown): boolean {
  if (!isChunkLoadError(error) || typeof window === "undefined") return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
