# Operação Decode Analytics — backup, alerta e domínio (sem custo)

## Healthcheck / alerta gratuito
- Endpoint: `GET /api/public/health` — retorna `ok`/`degraded` e apenas booleanos de configuração (Supabase, IA, SumUp, Stripe, webhook), sem segredos.
- Monitor gratuito: criar monitor HTTP (ex.: UptimeRobot free ou similar) para `https://decodeanalyticsdev.vercel.app/api/public/health` a cada 5 min, alertando o e-mail da Decode. Limite: plano gratuito pode ter atraso e limite de monitores; não substitui logs da Vercel/SumUp/Stripe.
- Falha de pagamento: conferir Pagamentos > Conferir status; logs em Vercel > projeto decodeanalytics > Logs (rotas /api/billing/*).

## Backup sem custo
- Semanal: exportar CSV/PDF do Caixa/Pagamentos pelo app e guardar fora do site (Drive/e-mail da Decode).
- Mensal: no Lovable/Supabase, exportar tabelas críticas (clients, orders, receivables, cash_entries, services, company_settings sem expor pix_key em arquivo compartilhado).
- Código: GitHub Kaiqueaurelio/decodeanalytics é a fonte; migrations em supabase/migrations. Ressalva: DDL aplicado via query do Lovable não entra nas migrations Drizzle dele — manter migration correspondente no repo (já é a prática).
- Limite honesto: não há backup automático point-in-time no plano atual; restauração é manual a partir dos exports.

## Domínio próprio (não comprado)
- Hoje: decodeanalyticsdev.vercel.app (grátis). Subdomínio *.vercel.app adicional também é grátis na Vercel (ex.: decodeanalytics.vercel.app se livre — conferir disponibilidade antes de divulgar, não reservado aqui).
- Domínio próprio (.com.br/.com) é pago (registro anual no Registro.br/registrador) — decisão e compra só do Kaique. Ao comprar: Vercel > projeto > Settings > Domains > adicionar domínio, apontar DNS conforme a tela, aguardar HTTPS automático, atualizar PUBLIC_SITE_URL e redirect de auth no Supabase/Lovable, e manter o vercel.app redirecionando.
- SEO já usa URL absoluta atual; ao trocar domínio, atualizar canonical/OG/sitemap/robots num commit só.
