export function traduzErroAuth(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (m.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar.";
  if (m.includes("user already registered")) return "Este e-mail já tem conta. Entre ou recupere a senha.";
  if (m.includes("password should be at least")) return "A senha precisa ter pelo menos 6 caracteres.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (m.includes("invalid email")) return "Informe um e-mail válido.";
  if (m.includes("network") || m.includes("fetch")) return "Falha de conexão. Verifique a internet e tente de novo.";
  return "Não foi possível concluir. Verifique os dados e tente novamente.";
}
