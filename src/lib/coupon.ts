// Estimativa de desconto exibida no checkout; o servidor confere o
// cupom de verdade ao finalizar (preço e cupom validados no backend).
export function estimateCouponDiscount(coupon: string, subtotal: number) {
  return coupon.trim().toUpperCase() === "BEMVINDO10" ? subtotal * 0.1 : 0;
}
