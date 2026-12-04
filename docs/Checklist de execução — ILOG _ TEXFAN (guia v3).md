# Checklist de execução — ILOG | TEXFAN (guia v3)

**Branch:** `work/offline-validation` (local). **Status geral:** em andamento; não concluído.

## Concluído ou preparado localmente

- [x] Estado remoto reconfirmado somente para leitura: GitHub `main` no SHA `8e2ad729aa5e8ea8bc5b51871b18e6ee033dc87f`, Vercel `READY` nessa revisão e Supabase operacional saudável com quatro migrations-base.
- [x] Manter migrations do guia anterior arquivadas fora do diretório ativo e não importar o ZIP de validação.
- [x] Preparar migrations v3 locais alinhadas às diferenças observadas de schema (status de OF como `status`, enums operacionais, `device_id text`, colunas de auditoria e tipos de terceiros).
- [x] Registrar a decisão expressa de Wesley: slots de capacidade internos usam `data_origin='app_local'`.
- [x] Fazer leitura e exibição da origem factual de cada slot em terceiros; a API não aceita origem enviada pelo cliente e a gravação define `app_local` no RPC.
- [x] Adicionar testes contratuais locais de perfis/capacidades, leitura global da inspetora, origem de slots e RPC de edição/auditoria.
- [x] Adicionar teste contratual local para as transições de evento da opção B e os retornos de conflito.
- [x] Atualizar o plano de execução para as restrições do guia v3.

## Pendências de decisão e implementação

- [x] **Decisão de Wesley recebida (03/12/2026): opção B.** A migration 08 registra o evento e aplica transições de rota/parada para eventos confirmados; duplicatas e conflitos não alteram o estado. A implementação continua local, sem aplicar a migration.
- [x] Passo 5 da seção 8.1 — integrar localmente ROI S1–S4 no dashboard via RPCs autorizadas e baselines reais; metas fixas mantidas e tabela-resumo adicionada. Código compilado, sem validação com sessão/dados autorizados.
- [x] Passo 5 da seção 8.1 — implementar MPS-G2 via `vw_mps_variacao_plano`, barras empilhadas por causa e estado vazio explícito, sob `mps_full`/`gestao`; ainda sem validação com dados reais.
- [ ] Integrar e validar os demais painéis/tabelas da seção 3.1, sem retirar módulos/gráficos, e testar os painéis ROI com usuário/dados autorizados em ambiente isolado.
- [ ] Concluir alinhamento do Kanban, filtros server-side, bundle offline e fluxos de campo com RLS/RPC real, sem considerar código não verificado como funcionalidade pronta.
- [x] Passo 6 — implementar localmente lock Web Locks `ilog-sync` quando suportado, gatilho ao retornar à aba visível, tentativa a cada 30 s quando houver fila e recuperação de estados `sending` travados há mais de 60 s.
- [x] Passo 6 — backoff exponencial limitado a 5 min, com jitter até 1 s; evento segue sendo gravado antes de qualquer tentativa de envio.
- [x] Passo 6 — cache IndexedDB segmentado por usuário, data e modo de visão; TTL de 36 h, solicitação de armazenamento persistente, `deviceId` em `meta`, atualização online/a cada 15 min e limpeza somente dos bundles no logout.
- [x] Passo 6 — página estática `/driver/offline` pré-renderizada e precache de seus assets públicos; fallback de navegação `/driver` em falha de rede, sem armazenar HTML de páginas dinâmicas ou respostas de API.
- [ ] Passo 6 — concluído teste Chromium somente do fallback: worker ativo, servidor desligado, `/driver` exibiu o shell estático `/driver/offline`, cacheou 13 assets estáticos e nenhuma resposta de API. Continuam pendentes sessão autenticada, navegação/cache de dados, fila IndexedDB, sync/reconexão multiaba, upgrade IndexedDB, persistência e limpeza real; as três telas/PWA não estão homologadas.
- [ ] Confirmar que as origens separadas de entidade, OF e capacidade são propagadas em todas as consultas/telas pertinentes.
- [ ] Revisar a migration 02 e as RPCs de capacidade contra a base real; se já existirem slots sem origem quando a migration for aplicada, classificar deliberadamente antes do backfill. A migration local agora interrompe com `capacity_slots_origin_backfill_required` em vez de atribuir origem às cegas.

## Verificações desta sessão

- [x] `npm run test:contracts`: 14/14 passaram após os contratos de autorização/integridade do ROI e de MPS-G2, além dos contratos de transições B, sincronização, cache por usuário/data/visão, logout e fallback offline.
- [x] `npm run lint`: passou.
- [x] `npx tsc --noEmit`: passou.
- [x] `npm run build`: passou; `/driver/offline` é estática; `/dashboard`, `/dashboard/terceiros` e `/driver` continuam dinâmicas e excluídas de pré-render por usuário.
- [x] `node --check public/sw.js` e `git diff --check`: passaram.
- [x] Verificar branch `work/offline-validation`, HEAD-base `8e2ad729aa5e8ea8bc5b51871b18e6ee033dc87f` e `git diff --check` sem erro.
- [x] Atualizar `EXECUTION_REPORT_v3.md` com resultados e limitações.
- [ ] Validar SQL com PostgreSQL/pgTAP em ambiente local isolado ou homologação autorizada. Nenhum `psql`, Supabase CLI ou Docker está instalado no Sandbox; nenhuma migration foi aplicada.
- [x] Revisar migration 08 e teste contratual da opção B após a decisão; confirmar branch e `git diff --check`.

## Fora do escopo/bloqueado

- Não aplicar migrations nem validar escrita contra o Supabase operacional. Não executar seed. Não usar banco local/homologação sem instância segura confirmada.
- SISPLAN permanece bloqueado: sem escrita/exportação/chamadas de API; a sync não é ativada. CSV/XLSX é contingência exclusiva para indisponibilidade da API.
- Não fazer commit, push, deploy, configuração remota ou alteração em `main`.
- Não criar alertas/notificações proativas; não inventar dados pessoais/fictícios fora de demo nem declarar simulações como operação real.
- Não executar pgTAP ou E2E em conta remota sem ambiente isolado autorizado.

## Ambiente de trabalho

- Repositório: `/home/ubuntu/work/ilog-guide-revision/repo`; Node e dependências disponíveis no Sandbox. Nenhuma ação depende de Node ou Git Bash no computador de Wesley neste ponto; se isso mudar, avisá-lo antes e fornecer o comando exato.
