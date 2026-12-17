/**
 * Normaliza telefone brasileiro para o formato exigido pelo wa.me:
 * DDI 55 + DDD + número, só dígitos.
 *
 * Aceita "(11) 93922-2885", "11939222885", "+55 11 93922-2885" e
 * "5511939222885" — todos viram "5511939222885". Sem isso o wa.me
 * interpreta o DDD como código de país e o link abre errado.
 * Retorna "" quando não há dígitos suficientes para um número BR.
 */
export function normalizeBrazilWhatsApp(value?: string | null): string {
  let digits = (value ?? "").replace(/\D+/g, "");
  // Remove zero de tronco/operadora: 0 + DDD + número.
  if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return "";
}

/** Link wa.me normalizado; sem número válido, abre o compartilhamento. */
export function waMeLink(message: string, whatsapp?: string | null): string {
  const phone = normalizeBrazilWhatsApp(whatsapp);
  const text = encodeURIComponent(message);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
