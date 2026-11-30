# Decode Analytics

[![CI](https://github.com/Kaiqueaurelio/decodeanalytics/actions/workflows/ci.yml/badge.svg)](https://github.com/Kaiqueaurelio/decodeanalytics/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)

Aplicação web da Decode Analytics para apresentar produtos e serviços e apoiar a operação de uma gráfica. O repositório contém uma vitrine pública, fluxos de orçamento e uma área autenticada com módulos operacionais.

[Aplicação publicada](https://decodeanalyticsdev.vercel.app)

## O que o código reúne

- Vitrine de produtos, categorias e páginas de produto.
- Fluxo público de orçamento e carrinho.
- Área autenticada com módulos de clientes, pedidos, produção, estoque, caixa e catálogo.
- Componentes de cotação e cálculo de serviços gráficos.
- Integrações com Supabase para autenticação, banco de dados e arquivos.
- Testes unitários, testes end-to-end e verificações de tipos configuradas no projeto.

O projeto está em evolução. O plano de implementação registra quais fluxos ainda precisam de validação ponta a ponta; consulte docs/IMPLEMENTACAO_DECODE_ANALYTICS.md antes de considerar qualquer módulo pronto para produção. A revisão de segurança disponível está em docs/REVISAO_SEGURANCA_2026-11-26.md.

## Tecnologias

- React, TypeScript e TanStack Start/Router
- Supabase Auth, PostgreSQL, Storage e funções de servidor
- Drizzle e migrações SQL
- Vitest e Playwright
- Bun, Vite e Tailwind CSS

## Executar localmente

Requisitos: Node.js compatível com o projeto e Bun.

```bash
git clone https://github.com/Kaiqueaurelio/decodeanalytics.git
cd decodeanalytics
bun install
bun run dev
```

Crie a configuração local a partir de .env.example e use somente credenciais de desenvolvimento. Não grave segredos no repositório.

## Verificações

Os scripts do projeto incluem lint, typecheck, testes unitários e Playwright:

```bash
bun run lint
bun run typecheck
bun run test
bun run test:e2e
bun run build
```

Alguns fluxos end-to-end dependem de usuários e dados de teste configurados. Consulte playwright.config.ts e os workflows antes de interpretar uma execução como validação de produção.

## Organização do código

```text
src/routes/                  Páginas públicas e área autenticada
src/components/              Componentes de interface e módulos operacionais
src/integrations/supabase/   Clientes e tipos da integração
supabase/                    Configuração, funções e migrações
drizzle/                     Esquema e migrações de dados
tests/                       Testes automatizados
docs/                        Plano, segurança e procedimentos
.github/workflows/           CI e automação
```

## Segurança e dados

Use migrations versionadas e revise políticas RLS antes de alterar dados ou permissões. Configure segredos no ambiente de deploy. Não compartilhe dados reais de clientes em testes ou issues públicas.

## Licença

Consulte o arquivo LICENSE e as informações de licença deste repositório.

## Dependências de plataforma

A configuração Vite usa `@lovable.dev/vite-tanstack-config`, e alguns recursos de IA da Ella chamam o Lovable AI Gateway. Essas partes dependem dos pacotes e credenciais correspondentes (`LOVABLE_API_KEY`). A remoção do Lovable exige substituir a configuração de build e o provedor de IA, além de validar novamente os fluxos afetados.
