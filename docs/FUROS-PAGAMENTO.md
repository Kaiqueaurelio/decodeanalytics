# Furos de pagamento — auditoria 17/12/2026 (Reel do Kaique)

1. **Preço no navegador** — PASSOU/CORRIGIDO: cobrança nasce de
   `receivables.amount` no servidor (admin-only); `body.amount` é ignorado.
   Baixa agora exige valor pago no provedor (reconsultado) igual ao valor
   da conta, centavo a centavo, BRL — polling e webhook, Stripe e SumUp
   (`AMOUNT_MISMATCH` 409, sem baixar).
2. **Página de obrigado** — NÃO SE APLICA/PASSOU: não há página que libere
   produto/acesso; `success_url` volta para `/receivables?stripe=ok` e nada
   é liberado por ela. Baixa só por webhook/polling com pago confirmado.
3. **Webhook falso** — PASSOU: Stripe exige assinatura HMAC válida (5 min)
   e reconsulta a sessão; SumUp ignora o payload e reconsulta o checkout
   com a chave do servidor. Baixa via RPC com segredo (hash no banco).
4. **Cupom 100%** — NÃO SE APLICA: não existe cupom no site. Desconto só
   manual do admin no PDV/orçamento, com teto no subtotal. Se um dia houver
   cupom, validar uso único/limite no servidor antes de lançar.
5. **Reembolso** — CORRIGIDO: `charge.refunded` (Stripe) e status
   `REFUNDED` (SumUp) desfazem a baixa via `unsettle_receivable_refund`:
   conta volta a pendente, caixa ganha lançamento de estorno, cobrança
   marcada `reembolsado`. Não há acesso digital para revogar. Para o evento
   chegar, habilitar `charge.refunded` no webhook da Stripe.
