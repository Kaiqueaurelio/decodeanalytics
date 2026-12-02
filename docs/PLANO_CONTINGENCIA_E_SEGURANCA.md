# Plano de Contingência, Rollback e Testes de Carga

## 1. Rollback de Aplicação (Vercel)
- Em caso de regressão após deploy, utilizar **Instant Rollback** no painel da Vercel para a última versão estável.
- Variáveis de ambiente sensíveis (`SUPABASE_SERVICE_ROLE_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `LOVABLE_API_KEY`) permanecem exclusivamente no servidor.

## 2. Continuidade de Banco de Dados (Supabase)
- Todas as migrations devem ser aditivas (`CREATE INDEX IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) evitando `DROP` destrutivo em produção.
- Antes de alterações estruturais críticas, confirmar snapshot/backup ativo no painel do Supabase.

## 3. Pagamentos e Cobranças
- Atualmente a loja opera cobrança via **PIX manual / PDV / WhatsApp** registrada por equipe autenticada (`receivables`, `subscriptions`, `orders`).
- Caso seja integrado gateway automático (Stripe/Mercado Pago) no futuro: validar assinatura criptográfica de webhook no servidor, aplicar idempotência por `event_id`, e nunca liberar acesso apenas por parâmetro de URL ou estado do navegador.

## 4. Monitoramento e Health Checks
- `/api/public/health`: verifica disponibilidade da aplicação, configuração Supabase e gateway de IA (`Cache-Control: private, no-store`).
- `/api/public/ai-health`: verifica disponibilidade do gateway de IA.

## 5. Roteiro de Teste de Carga (Staging)
Executar apenas contra ambiente de staging (nunca contra produção sem autorização):
- Cenário 1 (Carga progressiva): 0 -> 100 -> 500 -> 1000 VUs em 5 minutos em `GET /` e `GET /api/public/health`.
- Cenário 2 (Spike): salto para 1000 VUs por 60s.
- Critérios alvo: taxa de erro HTTP < 1%, P95 < 800ms em rotas estáticas/CDN.
