// Limitador simples em memória para a Ella pública.
// A Vercel não tem service_role (por desenho) e o RPC durável exige essa
// chave — sem ela, toda mensagem caía em "muitas mensagens". Este limitador
// por instância mantém a proteção anti-abuso sem travar visitante legítimo.
const WINDOW_MS = 60_000;
const PER_IP_LIMIT = 20;
const GLOBAL_LIMIT = 300;

const hits = new Map<string, number[]>();
let globalHits: number[] = [];

export function consumePublicRateLimit(key: string, now = Date.now()): boolean {
  const cutoff = now - WINDOW_MS;
  globalHits = globalHits.filter((t) => t > cutoff);
  const mine = (hits.get(key) ?? []).filter((t) => t > cutoff);
  if (mine.length >= PER_IP_LIMIT || globalHits.length >= GLOBAL_LIMIT) {
    hits.set(key, mine);
    return false;
  }
  mine.push(now);
  globalHits.push(now);
  hits.set(key, mine);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => t > cutoff)) hits.delete(k);
  }
  return true;
}
