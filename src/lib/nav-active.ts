// Rota ativa da navegação: casa por segmento inteiro, nunca por prefixo
// solto — "/ella-training" e "/ella-sandbox" NÃO são a rota "/ella"
// (com startsWith puro, o título e o destaque do menu caíam em
// "Assistente Ella" nas telas de Treinar/Testar Ella).

export function isNavPathActive(path: string, to: string): boolean {
  if (to === "/dashboard") return path === to;
  return path === to || path.startsWith(`${to}/`);
}

/** Item de navegação da rota atual: o match mais específico (mais longo). */
export function currentNavItem<T extends { to: string }>(
  path: string,
  items: readonly T[],
): T | undefined {
  return items
    .filter((item) => isNavPathActive(path, item.to))
    .sort((a, b) => b.to.length - a.to.length)[0];
}
