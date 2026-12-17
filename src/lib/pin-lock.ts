// Trava PIN local do painel (neste aparelho). Não substitui login/senha:
// é uma barreira rápida contra uso casual com a sessão já aberta.
// O PIN nunca é guardado em texto: só hash SHA-256 com salt aleatório.
const KEY = "decode_pin_lock_v1";
const SESSION_KEY = "decode_pin_unlocked_tab";
export const PIN_LOCK_EVENT = "decode:pin-lock";

export type PinRecord = { salt: string; hash: string; fails: number; lockedUntil: number };

export function isValidPin(pin: string) {
  return /^\d{6}$/.test(pin);
}
export function waitSeconds(fails: number) {
  if (fails < 3) return 0;
  return Math.min(300, 15 * 2 ** (fails - 3));
}
function read(): PinRecord | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PinRecord) : null;
  } catch {
    return null;
  }
}
function write(rec: PinRecord | null) {
  try {
    rec ? localStorage.setItem(KEY, JSON.stringify(rec)) : localStorage.removeItem(KEY);
  } catch {}
}
export function hasPin() {
  return !!read();
}
async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function setPin(pin: string) {
  if (!isValidPin(pin)) throw new Error("O PIN precisa ter 6 dígitos.");
  const salt = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  write({ salt, hash: await sha256(`${salt}:${pin}`), fails: 0, lockedUntil: 0 });
  unlockTab();
}
export function removePin() {
  write(null);
  unlockTab();
}
export function unlockTab() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {}
}
export function lockTab() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {}
  window.dispatchEvent(new Event(PIN_LOCK_EVENT));
}
export function isUnlocked() {
  if (!hasPin()) return true;
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}
export async function verifyPin(pin: string): Promise<{ ok: boolean; wait: number }> {
  const rec = read();
  if (!rec) return { ok: true, wait: 0 };
  const now = Date.now();
  if (rec.lockedUntil > now) return { ok: false, wait: Math.ceil((rec.lockedUntil - now) / 1000) };
  const ok = isValidPin(pin) && (await sha256(`${rec.salt}:${pin}`)) === rec.hash;
  if (ok) {
    write({ ...rec, fails: 0, lockedUntil: 0 });
    unlockTab();
    return { ok: true, wait: 0 };
  }
  const fails = rec.fails + 1;
  const wait = waitSeconds(fails);
  write({ ...rec, fails, lockedUntil: wait ? now + wait * 1000 : 0 });
  return { ok: false, wait };
}
