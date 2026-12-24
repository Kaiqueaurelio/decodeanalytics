/** Modo Natal: ligado em Configurações e só na temporada (1–26/dez). */
export function isChristmasSeason(date = new Date()): boolean {
  return date.getMonth() === 11 && date.getDate() >= 1 && date.getDate() <= 26;
}
export function christmasActive(setting: boolean | null | undefined, date = new Date()): boolean {
  return setting !== false && isChristmasSeason(date);
}

/** Dia atual em America/Sao_Paulo (YYYY-MM-DD), para o pop-up aparecer 1x/dia. */
export function christmasDayKey(date = new Date()): string {
  return date.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
export function shouldShowChristmasPopup(lastShownDay: string | null, todayKey: string): boolean {
  return lastShownDay !== todayKey;
}
