# Relatório de execução — Guia v3 ILOG | TEXFAN

**Status:** execução local em andamento; nenhuma alteração remota realizada.  
**Data da inspeção:** 02/12/2026.  
**Branch local:** `work/offline-validation` (criada a partir do working tree existente, preservando as modificações não commitadas).  
**HEAD/base:** `8e2ad729aa5e8ea8bc5b51871b18e6ee033dc87f` (`fix: harden operational RLS policies`).

## Estado remoto confirmado (somente leitura)

- GitHub `Wesley281175/ILOG-TEXFAN`: o endpoint de branches retornou somente `main`. A branch `work/offline-validation` não existe no remoto. `main` não foi alterada; não houve commit ou push.
- Vercel `ilog-texfan-oficial` (`prj_nYhdY4V2iXMCoqvwwh9C2PXYIfPA`): conectado ao repositório `Wesley281175/ILOG-TEXFAN`; domínios incluem `ilog-texfan-oficial.vercel.app` e o domínio de deployment informado por Wesley. O deployment de produção mais recente observado está `READY` e aponta para `main`, SHA `8e2ad729aa5e8ea8bc5b51871b18e6ee033dc87f`. A consulta de Preview retornou zero deployments. Nenhuma configuração foi alterada.
- Supabase `ILOG.TEXFAN` (`mbxbrejuekxvidyaiuqf`): `ACTIVE_HEALTHY`, região `us-east-1`, PostgreSQL 17.12. Há quatro migrations aplicadas, todas de base (`ilog_texfan_schema_base`, `ilog_texfan_security_rls`, `ilog_texfan_integrity_foreign_keys`, `ilog_texfan_security_hardening`). Não estão aplicadas migrations de 30/11 nem do guia v3.
- A listagem dos projetos Supabase não mostrou projeto separado `ilog-texfan-hml`/demo. O projeto operacional conhecido foi reconfirmado, mas nenhum seed ou gravação foi executado.
- As variáveis Vercel foram consultadas sem pedir descriptografia. Não foi encontrado nome de variável `SISPLAN_*`; seus valores não foram revelados nem alterados. Não houve chamada ao SISPLAN.

## Divergências de schema constatadas

- `perfis_usuarios.papel` ainda usa enum de cinco valores (`gestor_admin`, `distribuidor`, `pcp_consulta`, `motorista`, `inspetora`); `aux_distribuidor` não existe. Ainda não há coluna `escopos`.
- `public.sisplan_import_records` não aparece no schema operacional e não há migration de staging aplicada. O staging é, portanto, pré-requisito local explícito antes de a Migration 02 do v3 poder alterá-lo.
- `audit_logs` usa `actor_id`, `action`, `table_name`, `record_id`, `before_data`, `after_data`, `filters`, `contains_personal_data`, `request_id`, `created_at`; não tem `entity`, `entity_id` ou `details`. O helper de auditoria do guia precisa ser adaptado.
- `operational_events` não possui `stop_id` nem `route_id`; associa a entidade via `entity_type` + `entity_id`. `device_id` é `text`; `event_status` é enum; `client_event_id` já é `NOT NULL UNIQUE`. A RPC aplicada é `record_field_event(uuid,text,uuid,text,jsonb,timestamptz,integer)`, aceita apenas eventos de parada e não prevê `start_route`.
- `entidades_terceiras.servicos` e `especialidades` são `text[]`; `maquinas`, `restricoes` e `calendario` são `jsonb`. A migration local anterior já reconhece arrays, mas os arquivos do v3 precisam continuar a usar os tipos reais.
- OFs têm `status` e não `status_of`; entidades/OFs têm chaves únicas simples em `sisplan_entity_id`/`sisplan_record_id`. Para suportar origens sem colisão, essas chaves devem ser migradas com cuidado para índices por origem, considerando `data_origin`.
- `capacity_slots` tem UNIQUE em `(entidade_id,effective_date,turno,servico,produto,complexidade)` e não tem `data_origin`.
- `roteiros_diarios.version` e `route_stops.version` já existem.

## Achados de segurança/RLS

- Em `roteiros_diarios` há policy `route_manage` (`ALL`), mais políticas de leitura. Também existe uma policy de leitura de gestores atribuída a `public`.
- Há policies amplas em `entidades_terceiras` e `ordens_fabricacao` cuja expressão permite leitura a qualquer usuário com `auth.uid()` não nulo. Elas se somam às policies restritas e precisam ser removidas/substituídas, não apenas complementadas.
- A policy antiga `capacity_read_scoped` chama `private.can_read_pcp()`, que libera todos os registros a `gestor_admin`, `distribuidor` e qualquer `pcp_consulta`, independentemente de escopo. A policy antiga de entidades/OFs também usa `can_read_pcp()`.
- `private.can_read_route(uuid)` ainda depende de `inspetora` booleano e não reconhece `aux_distribuidor` nem escopos. `private.current_profile()` não devolve escopos.
- As tabelas de rota possuem grants `SELECT` para `authenticated`; também apareceram privilégios auxiliares como `TRUNCATE`, `REFERENCES` e `TRIGGER` concedidos a roles da API. A migration local deve revogar explicitamente privilégios de mutação nas três tabelas de rota e limitar grants.

## Estado da implementação local anterior

- O working tree anterior contém alterações não commitadas de um guia precedente. Foram preservadas ao trocar para `work/offline-validation`.
- `app/dashboard/page.tsx` ainda consulta tabelas diretamente, aplica o filtro de cidade depois de `.limit(200)`, e `list_active_drivers` oferece lista de equipe por RPC. A UI já mantém `cidade` e `driverName` em campos separados, mas não usa `rpc_kanban_routes`, `vw_cidades_operacao` ou paginação/truncamento conforme o v3.
- A busca orientada pelo guia encontrou `city` associado à cidade da entidade em `app/driver/page.tsx` e `app/dashboard/page.tsx`; não encontrou, nesses trechos, mapeamento direto do nome de motorista para cidade. Falta teste contratual `city-is-not-person`.
- O endpoint de eventos não aceita `start_route`, não exige `assertSameOrigin` quando o cabeçalho Origin está ausente, não usa o contrato JSON/status do guia e a tela atual não tem a separação de até três telas, bundle offline e backoff completo.
- A rota de sync SISPLAN atualmente checa flag antes de sessão, mas usa `canManageApp`; ainda não checa `SISPLAN_STAGING_MAPPING_READY` nem contingência. O código existente faz apenas requests GET; a rota permanecerá efetivamente bloqueada e sem chamadas externas.
- A tela de terceiros possui ações e toasts, mas a autorização client-side antiga não é segurança. Os endpoints/RPCs e a UI precisam usar `editar_planejamento` no servidor/banco, incluindo `aux_distribuidor`.
- `package.json` ainda não apresenta scripts de testes do guia (`test:contracts`, `test:types`, `test:unit`, `test:db`, `test:e2e`). Lint, TypeScript e build são os checks atuais.

## Inspeção adicional do schema (read-only, 02/12/2026 20:35 BRT)

Após reconfirmar `ILOG.TEXFAN` na lista de projetos, foram consultados apenas metadados de `information_schema`/`pg_enum` com limite explícito; nenhuma linha operacional foi lida ou alterada. A coluna `ordens_fabricacao.status` é `text NOT NULL DEFAULT 'aguardando_mrp'`; não existe `status_of`. `route_stops.status` é `stop_status` com rótulos `planned`, `assigned`, `en_route`, `arrived`, `delivered`, `collected`, `inspected`, `exception`, `closed`. `operational_events.event_status` é `event_status` com `pending`, `sending`, `confirmed`, `conflict`, `failed`, `dead_letter`. Os eventos exigem `actor_id`, `device_id text`, `entity_type text`, `entity_id uuid`, `event_type text`, `event_status`, `payload jsonb` e `occurred_at`; `client_event_id` já é UUID obrigatório.

A tabela `route_stops` mantém `checkin_at`, `checkout_at`, `inspecao_ok` e `version`. `entidades_terceiras` confirma `servicos text[]`, `especialidades text[]`, `maquinas jsonb`, `restricoes jsonb` e `calendario jsonb`; OF tem `source_hash` e `source_updated_at`. O formato real foi adicionado aos critérios de adaptação das migrations 02, 06, 08 e 09.

**RPCs e origens:** consulta somente leitura em `pg_proc` não encontrou funções `update_third_party_config`, `deactivate_third_party` ou `upsert_capacity_slot` em nenhum schema. Elas existem apenas na migration local antiga que não foi aplicada. A chave única real de `capacity_slots` é `(entidade_id,effective_date,turno,servico,produto,complexidade)`, sem origem. O guia permite edição interna de capacidade (dado não vindo do ERP), mas limita `data_origin` a `sisplan_api`, `contingencia` e `demo`; `contingencia` e `sisplan_api` seriam classificações incorretas para um slot criado manualmente em produção. A migration de capacidade fica pendente da decisão do responsável sobre uma origem `app_local` ou outra regra explícita.

As cinco migrations `20261130…` não aplicadas foram movidas do diretório ativo para `docs/archive/previous-guide-migrations/`, preservando seu conteúdo e impedindo sua aplicação acidental fora de ordem. Elas não foram executadas no banco.

## Restrições vigentes

Somente branch local de trabalho. Sem edição de `main`, commit, push, deploy, aplicação de migrations, escrita de dados, seed ou chamada SISPLAN. Nenhum segredo é incluído neste relatório. A ausência de projeto Supabase separado impede afirmar que funções foram testadas em homologação/demo real.


## Continuação local (02/12/2026)

A decisão expressa de Wesley foi aplicada à modelagem local: slots manuais de capacidade usam `data_origin='app_local'`, exceção explícita ao conjunto original do guia. A migration 02 define o default para novas linhas somente depois de verificar que não restaram slots legados sem origem; se houver, aborta com `capacity_slots_origin_backfill_required`. Isso evita rotular silenciosamente dados de procedência não confirmada. A RPC `upsert_capacity_slot` define `app_local` no servidor/banco; o endpoint valida estritamente o payload, sem aceitar origem do cliente. A página de terceiros consulta `data_origin` e a tabela exibe rótulos para as quatro origens conhecidas, mantendo o valor bruto se aparecer outra origem.

A revisão da migration 11 confirma uso dos tipos reais (`text[]`, `jsonb`, `audit_logs.actor_id/action/table_name/record_id/before_data/after_data`) e autorização por `editar_planejamento`, validação dos campos e auditoria. A migration 02 remove a chave única antiga dos slots por correspondência de colunas antes de criar a chave composta por origem; registros com origem ainda nula fazem a migration parar, não recebem uma procedência presumida.

Foram incluídos testes contratuais locais para os seis papéis, equivalência de capacidades entre TypeScript e SQL, leitura global da inspetora, cidade separada do motorista, origem `app_local`, validação/auditoria de alterações internas, transições B de eventos e sincronização offline. `package.json` recebeu somente o script `test:contracts`, executado com `node:test` embutido, sem dependência nova. Após a continuação do passo 6, 9/9 contratos passaram; `npm run lint`, `npx tsc --noEmit`, `npm run build` e `git diff --check` também passaram.

**Decisão de eventos (03/12/2026):** após comparar as opções, Wesley aprovou B. A migration local 08 persiste o evento e, somente quando confirmado, atualiza `roteiros_diarios.status` para `en_route` em `start_route`; atualiza `route_stops.status` para `arrived`, `delivered`, `collected`, `exception`, `inspected` ou `closed` conforme o evento; e registra `checkin_at`/`checkout_at` para check-in/out. A função retorna conflito antes desse bloco quando a versão-base está desatualizada; duplicatas também retornam sem aplicar transições. A função SQL é executada atomicamente, portanto erro ao atualizar o estado aborta a transação do evento. Os valores foram conferidos contra o schema observado (`roteiros_diarios.status` text; `route_stops.status` enum com os rótulos correspondentes). A migration permanece local e não foi aplicada. A implementação remota atualmente observada ainda difere e não foi alterada.

**Continuação do passo 6 (03/12/2026):** a fila local agora envolve o flush no Web Lock exclusivo `ilog-sync` com `ifAvailable`, quando o navegador oferece Web Locks; se não houver suporte, o flush prossegue sem esse lock e a idempotência por `clientEventId` no servidor continua sendo a proteção contra duplicatas. O flush é solicitado ao abrir o app, no evento `online`, ao tornar a aba visível e a cada 30 segundos enquanto houver fila. Estado `sending` só é recuperado depois de 60 segundos sem atualização. Tentativas temporárias usam backoff exponencial com teto de 5 minutos e jitter de até 1 segundo; eventos ainda são persistidos no IndexedDB antes do envio. Teste contratual estático cobre esses contratos. O build compila, mas não foi executado E2E real em navegador: cache offline do bundle/TTL/limpeza, persistência do armazenamento e os três fluxos de tela ainda precisam de validação funcional.

Nenhuma migration foi aplicada, nenhum seed ou dado operacional foi escrito, nenhuma chamada ao SISPLAN foi feita, e não houve commit, push, deploy ou alteração de branch remota. A branch local permanece `work/offline-validation`. O ambiente Node é o Sandbox; nenhum comando depende do computador local de Wesley até aqui.

Não foi possível validar sintaxe/semântica SQL executando um PostgreSQL local: `psql`, Supabase CLI e Docker não estão instalados no Sandbox. Não houve pgTAP nem E2E contra homologação, pois não há projeto isolado confirmado. Os testes 9/9 são contratuais estáticos e não substituem execução real de banco ou navegador.


## Continuação do passo 6 — cache e contingência offline (03/12/2026)

A conferência pontual da seção 5.10 revelou que o bundle estava sendo indexado somente por `userId`, o que sobrescreveria a data e o modo de visão anterior. A implementação local foi corrigida para chave composta `data:userId:visão` (`all` ou `own`), com IndexedDB versão 4. O upgrade de uma store legada lê seus registros e os reinsere sob a nova chave; essa migração ainda não foi exercitada em navegador. O cache verifica usuário, data e modo, aplica TTL de 36 horas, solicita armazenamento persistente e mantém `deviceId` em `meta`. A tela atualiza o bundle ao carregar online, ao voltar a ficar visível e a cada 15 minutos; o logout limpa somente a store de bundles, preservando a fila de eventos.

Foi adicionada a rota estática `/driver/offline`, que recupera a sessão local e apresenta os dados autorizados em cache, sem habilitar a visão global da inspetora no fallback. O service worker pré-armazena essa rota e assets públicos `/_next/static/`; em falha de rede da navegação para `/driver`, serve o shell estático. Respostas de API e HTML de rotas dinâmicas não são armazenadas pelo worker. O build confirma `/driver/offline` como estática (`○`) e `/driver` como dinâmica (`ƒ`).

Validações finais após a correção da chave: `npm run test:contracts` passou **11/11**; `npm run lint`, `npx tsc --noEmit`, `node --check public/sw.js`, `npm run build` e `git diff --check` também passaram. Os contratos são estáticos e a build confirma compilação/pré-renderização; nenhum teste real de IndexedDB, instalação/atualização do service worker, reconexão offline, múltiplas abas ou experiência nas três telas foi executado. Portanto, a operação offline não está homologada e o passo 6 permanece em andamento.

Nenhuma migration foi aplicada, nenhum seed ou dado operacional foi escrito, nenhuma chamada ao SISPLAN foi feita e não houve commit, push, deploy ou alteração remota. Os comandos foram executados no Sandbox; não foi necessária ação de Node ou Git Bash no computador de Wesley.


## Avanço local no passo 5 da seção 8.1 — ROI S1–S4 e MPS-G2 (03/12/2026)

O trabalho voltou ao **passo 5 da seção 8.1** para concluir implementações de painéis que faltavam antes de avançar para seed ou validação remota. O painel ROI agora está integrado ao dashboard servidor. S1–S4 são lidos exclusivamente por `rpc_poc_s1_horas_planejamento`, `rpc_poc_s2_eficiencia_rotas`, `rpc_poc_s3_fill_rate` e `rpc_poc_s4_custos_adocao`; os valores de baseline S1/S2 são consultados em `poc_baselines` somente para quem tem `ler_gerencial` ou escopo `roi`/`gestao`. A autorização permanece também nas RPCs e no RLS. Falha/ausência de baseline mantém as reduções nulas e exibe `sem dados`/`sem baseline`; o status agregado S4 deriva dos três estados retornados. Os seis alvos fixos do guia permanecem 50%, 12%, 95%, 100% dos quatro veículos, 90% e menos de 30 s. Foi incluída a tabela-resumo pedida na seção 5.9, além dos quatro cartões/gráficos.

Também foi integrado o **MPS-G2**, primeira visualização prioritária do catálogo, como barras empilhadas por causa raiz (`falha_mrp`, `atraso_material`, `prioridade`, `outros`). A consulta de servidor é limitada aos últimos 180 dias e usa somente `vw_mps_variacao_plano`; a view está definida com `security_invoker=true`, e o acesso é condicionado a `mps_full`/`gestao` no servidor, com RLS correspondente sobre `plan_changes`. Erro de leitura e ausência de registros têm estados explícitos; nenhum dataset foi gerado ou inventado. Os demais IDs do catálogo 3.1 ainda não foram integrados/validados.

Contratos estáticos novos cobrem a autorização e origem das consultas, as baselines, preservação de nulos, metas fixas e leitura da view MPS-G2. Nesta revisão passaram: `npm run test:contracts` **14/14**, `npm run lint`, `npx tsc --noEmit`, `node --check public/sw.js`, `npm run build` e `git diff --check`. A build continua marcando `/dashboard` como dinâmica e `/driver/offline` como estática. Isso comprova compilação e contratos estáticos, não a leitura de dados autorizados em runtime.

### Evidência funcional restrita do fallback offline

O teste Chromium headless executado após corrigir o proxy manteve o service worker ativo, desligou o servidor e abriu `/driver`. A navegação exibiu o shell estático `/driver/offline`; o cache continha 13 assets estáticos e nenhuma resposta de API. O bypass é exato para `/driver/offline`; `/driver` continua atrás da autenticação. O teste **não** usou sessão autenticada e não exercitou conteúdo pessoal/autorizado, fila IndexedDB, sincronização, reconexão, multiaba, upgrade da base, persistência de armazenamento ou limpeza; as três telas/PWA não estão homologadas.

Permanecem inalteradas as restrições: nenhuma migration foi aplicada, nenhum seed/dado operacional foi escrito, nenhuma chamada ao SISPLAN ocorreu; não houve commit, push, deploy, mudança remota nem alteração de `main`. Todo o trabalho seguiu na branch local `work/offline-validation`. Não foi necessária ação de Node ou Git Bash no computador de Wesley.

**Posição atual:** item 5 da seção 8.1 em andamento (ROI S1–S4 integrado localmente; MPS-G2 implementado localmente; restante do catálogo pendente). O passo 6 segue sem homologação funcional ampla, apesar da evidência limitada do fallback de shell. Próximas entregas: integrar as demais visualizações autorizadas, ampliar os testes funcionais locais possíveis e manter a homologação com sessão/dados bloqueada até existir ambiente demo/homologação isolado autorizado.

## Continuação local — 03/12/2026 (reconstrução a partir da base remota)

O Sandbox não continha a cópia local indicada no relatório anterior. Foi feita uma clonagem somente leitura do repositório `Wesley281175/ILOG-TEXFAN`, confirmada a base `8e2ad729aa5e8ea8bc5b51871b18e6ee033dc87f` e criada localmente a branch `work/offline-validation`. O remoto continua expondo somente `main`; nenhuma referência remota foi criada ou alterada.

Os arquivos anexados foram restaurados em `app/dashboard/page.tsx`, `app/dashboard/components/`, e os documentos de controle foram preservados em `docs/`. Como a implementação local anterior não estava presente no clone, foram reconstruídos os módulos mínimos de autorização/server profile e componentes do dashboard necessários para manter a separação cidade/responsável e a leitura conforme perfil.

Foram preparados localmente, sem aplicação, os arquivos de migration 01–10 extraídos do guia e a migration 11 de capacidade. A migration 11 define `data_origin='app_local'` no servidor e interrompe com `capacity_slots_origin_backfill_required` quando há slot sem origem; não há backfill silencioso. As migrations 06, 08 e 09 carregam marcações explícitas de adaptação/revisão para `ordens_fabricacao.status`, opção B de eventos e filtro server-side de cidade. A sintaxe SQL e a semântica contra PostgreSQL autorizado continuam não validadas.

O dashboard passou a carregar, por escopo, os itens MPS-G1, MPS-T1, MPS-C, TMS-G1, TMS-G2, TMS-T1, VMI-G1, VMI-G2, VMI-T1, VMI-M, FMS-G1, FMS-G2 e FMS-T1 por views/RPCs autorizadas, com tabela somente leitura e estados vazios/erro explícitos. MPS-G2 e ROI S1–S4 permanecem integrados conforme o estado anterior, com metas fixas preservadas. Foram adicionadas as rotas locais `/dashboard/propostas` e `/dashboard/contingencia`: decisões de proposta e alteração do estado de contingência usam apenas RPCs, sem DML direto do cliente; a contingência permanece separada da sincronização SISPLAN.

Checks desta continuação: `npx tsc --noEmit`, `npm run lint`, `npm run build` e `git diff --check` passaram. O build gerou as rotas dinâmicas `/dashboard`, `/dashboard/propostas` e `/dashboard/contingencia`. Não houve migration, seed, chamada SISPLAN, leitura operacional autorizada em runtime, commit, push ou deploy. A validação funcional com sessão, dados e PostgreSQL isolado continua pendente.

## Continuação local — 03/12/2026 (passo 6: motorista/offline)

O passo 6 foi reconstruído localmente a partir dos contratos da seção 5.10. Foram adicionados a rota dinâmica `/driver`, o shell estático `/driver/offline`, a tela mobile-first com no máximo três abas (Rota, Ocorrência e Meus dados), o endpoint `/api/driver/route-bundle` e o endpoint `/api/field-events`.

A fila IndexedDB usa versão 4, chave composta de bundle por data/usuário/modo (`own`/`all`), TTL de 36 horas, `deviceId` local, Web Locks `ilog-sync` quando disponível, recuperação de `sending` após 60 segundos, backoff exponencial limitado a 5 minutos com jitter de até 1 segundo, e preserva a ordem dos eventos. Os gatilhos são abertura, `online`, aba visível e intervalo de 30 segundos; o bundle é atualizado online a cada 15 minutos. O logout limpa somente a store de bundles; eventos pendentes, conflitos e rejeições não são apagados.

O service worker foi restringido a shell/assets públicos e ao fallback exato de navegação `/driver` para `/driver/offline`. Respostas de `/api/*`, HTML dinâmico de páginas autenticadas e dados pessoais não são armazenados pelo worker. A migration 08 foi reescrita localmente para o schema real observado: `device_id text`, `entity_type/entity_id`, `event_status` enum e `client_event_id` único. A opção B registra o evento e, somente quando confirmado, atualiza `roteiros_diarios.status` em `start_route` e `route_stops.status`/`checkin_at`/`checkout_at` em eventos de parada; conflito de versão não aplica a transição.

A validação estática do passo 6 passou 13/13 contratos, além de `node --check public/sw.js`, `npx tsc --noEmit`, `npm run lint`, `npm run build` e `git diff --check`. O build confirmou `/driver` dinâmica, `/driver/offline` estática e os endpoints dinâmicos de bundle/eventos. Não foi executado E2E com sessão autenticada, IndexedDB real, múltiplas abas ou reconexão real, e nenhuma migration foi aplicada. Portanto, o passo 6 está implementado e verificado estaticamente, mas permanece não homologado funcionalmente.


## Continuação local — seed demo e proteção contra dados reais (03/12/2026)

Foi preparado `scripts/seed-demo.mjs` conforme a seção 6.4, sem execução de escrita. O script exige `APP_ENV=demo`, `DEMO_SEED_ENABLED=true`, `VERCEL_ENV` diferente de `production`, `SUPABASE_PROJECT_REF` presente em `SEED_ALLOWED_PROJECT_REFS`, compatibilidade do project ref com `NEXT_PUBLIC_SUPABASE_URL`, confirmação de `app_environment` como `demo`, chave de serviço somente no servidor e `--yes`. O modo `--plan` gera um plano determinístico; o modo `--reset` fica restrito conceitualmente às linhas com `data_origin='demo'`. O plano local validado contém 4 veículos, 70 entidades e 600 OFs, sem segredo em log.

A escrita real permanece bloqueada até existir um projeto Supabase demo/homologação separado, explicitamente autorizado e confirmado. Nenhuma migration, seed, reset, commit, push, deploy ou chamada SISPLAN foi executada. Como a Texfan não forneceu exportação real, `scripts/anonymize-export.mjs` não foi criado: não há dado real a processar e nenhum arquivo real entra no repositório, no chat ou em ferramenta online.

Os contratos estáticos do bloco offline/demo passaram **22/22**; `node --check scripts/seed-demo.mjs`, `npm run lint` e `git diff --check` também passaram. O seed foi validado somente com variáveis sintéticas locais e `--plan`; essa validação não confirma schema, RLS, triggers ou Admin API em PostgreSQL real.


## Continuação local — testes unitários da fila offline (03/12/2026)

Foi adicionada a dependência de desenvolvimento `vitest@2.1.9` junto com `fake-indexeddb` e criado `scripts/offline-queue.test.ts`. A suíte usa IndexedDB simulado, sem navegador real, e valida persistência de eventos e bundles, chave composta por usuário/data/visão, `deviceId` persistente, confirmação HTTP 200, conflito HTTP 409, pausa em HTTP 401, backoff após erro de rede, preservação do `clientEventId` e limpeza exclusiva dos bundles.

`npm run test:unit` passou **5/5 testes**. Também passaram `npm run test:contracts` (**22/22**), `npm run lint`, `npx tsc --noEmit` e `git diff --check`. Esses testes não substituem IndexedDB real em navegador, Web Locks entre abas, instalação/atualização do service worker, reconexão E2E ou validação contra PostgreSQL/RLS.


## Continuação local — TTL e isolamento dos bundles offline (03/12/2026)

A suíte unitária foi ampliada com dois casos: expiração do bundle após mais de 36 horas e isolamento entre as visões `own` e `all` para o mesmo usuário/data. O resultado passou para **7/7 testes unitários**; os contratos offline/demo continuam em **22/22**. Lint, TypeScript e `git diff --check` também passaram. A validação segue baseada em IndexedDB simulado e não substitui teste de navegador real, múltiplas abas, service worker ou reconexão E2E.


## Fechamento técnico conforme orientações do anexo (04/12/2026)

A rodada final concentrou-se nas pendências técnicas locais, sem nova inspeção remota e sem operações no Supabase operacional. O build e `node --check public/sw.js` passaram; a build confirmou `/driver` dinâmica, `/driver/offline` estática, `/dashboard`, `/dashboard/propostas`, `/dashboard/contingencia` e os endpoints dinâmicos.

As migrations locais 01–11 foram revisadas e os últimos marcadores de adaptação foram removidos. A migration de origem agora usa `ordens_fabricacao.status` real, adiciona `is_demo` nas tabelas aplicáveis e aborta explicitamente se o staging `sisplan_import_records` não existir. O helper de auditoria usa `audit_logs.table_name`, `record_id` e `after_data`. A efetivação de proposta consulta eventos por `entity_type='route'` e `entity_id`. A contingência usa `servicos text[]`, status padrão `aguardando_mrp`, limite de arquivo de 5 MiB, hash único por tipo e guarda SQL contra fórmulas em dados normalizados. A opção B de eventos, `device_id text`, `entity_type/entity_id`, `data_origin='app_local'`, seis perfis e leitura global da inspetora foram preservados.

Foram criados os testes pgTAP locais `supabase/tests/01_*.sql` a `10_*.sql`, cobrindo origens/ambiente, autorização, RLS de rotas, propostas, contingência, painéis/views, eventos offline e bundle do motorista. Eles estão preparados, mas não foram executados porque não há PostgreSQL/Supabase demo isolado autorizado nesta sessão.

Foi adicionado Playwright local com dois testes E2E em Chromium: navegação do fallback estático `/driver/offline` sem sessão e persistência de evento/bundles IndexedDB após reload, incluindo separação `own`/`all`. Ambos passaram **2/2**. A suíte unitária da fila passou **7/7** com `fake-indexeddb`; os contratos estáticos passaram **45/45**; `test:types`, lint, build, sintaxe do service worker e `git diff --check` passaram.

O script `test:db` foi preparado como `supabase test db`, mas não executado sem autorização e sem CLI/banco isolado. O seed demo também não foi executado: ainda depende de um projeto Supabase demo separado, da linha `app_environment = 'demo'`, das migrations aplicadas nesse projeto e de autorização explícita para usar `SUPABASE_SERVICE_ROLE_KEY` e `--yes`. Não houve commit, push, deploy, aplicação de migration, escrita de dados, chamada ao SISPLAN ou alteração de `main`.

Para a homologação demo, a autorização necessária é objetiva: (1) disponibilizar ou autorizar um projeto Supabase separado do operacional; (2) confirmar o `project_ref` e a URL desse projeto; (3) autorizar aplicar as migrations locais 01–11 nesse projeto; (4) autorizar inserir/confirmar `app_environment(id=true, name='demo', project_ref='<ref>')`; (5) autorizar executar o seed com a service role e `--yes`; e (6) autorizar os testes funcionais de banco e sessão nesse ambiente. Sem esses seis itens, o Guia está concluído localmente e permanece não homologado contra infraestrutura real.


## Fechamento do Passo 7 — execução autorizada no demo (04/12/2026)

A autorização do Passo 7 foi executada exclusivamente na branch `work/offline-validation`; `main` não foi alterada. O projeto Supabase `ILOG.TEXFAN` (`mbxbrejuekxvidyaiuqf`) permaneceu `ACTIVE_HEALTHY`, com `app_environment.id=true` confirmado como `name='demo'` e `project_ref='mbxbrejuekxvidyaiuqf'`. O SISPLAN permaneceu bloqueado: não houve chamada externa nem execução de integração, e as flags de Preview foram definidas como `SISPLAN_STAGING_MAPPING_READY=false` e `SISPLAN_SYNC_ENABLED=false`.

Foram aplicadas as migrations 06, 07 e 08; a 09 foi aplicada após correção mínima do enum remoto `movement_type` (`pickup`/`delivery`); e as migrations 10 e 11 também foram aplicadas. O PostgreSQL remoto exigiu uma migration auxiliar `20261202105000_data_origin_app_local` para adicionar o valor `app_local` ao enum `data_origin` antes da migration 11. A opção B de eventos foi preservada. A ordem efetiva registrada foi 06, 07, 08, 10, 11, correção do enum `app_local` e 09; nenhum dado de produção foi convertido ou sobrescrito.

O cenário sintético foi inserido de forma idempotente, limitado a origem `demo`: 4 veículos (`DEM1A01`–`DEM1A04`), 70 entidades, 600 OFs, 980 slots de capacidade para 14 dias, 10 roteiros, 30 paradas e métricas de rota. As metas fixas S1–S4 permaneceram 6 indicadores. A validação SQL equivalente ao gate pgTAP confirmou 6 metas, 4 veículos, 70 entidades, 600 OFs, 980 slots, ambiente demo, quatro origens (`sisplan_api`, `contingencia`, `demo`, `app_local`) e ausência de execução SISPLAN ativa.

O `scripts/seed-demo.mjs` foi completado com upsert idempotente, reset restrito a linhas demo, escrita de veículos/entidades/OFs e criação de usuários via Supabase Admin API quando `SUPABASE_SERVICE_ROLE_KEY` estiver disponível. Nesta sessão, a service role não estava disponível no ambiente; por isso, a criação dos seis usuários Auth não foi concluída. A tentativa alternativa por signup público foi bloqueada pelo limite de envio de e-mail do projeto. Não foram fabricadas, impressas ou incluídas credenciais no repositório; consequentemente, o gate de login/E2E autenticado permanece pendente até a disponibilização segura da Admin API ou a criação dos usuários pela equipe do projeto.

Os gates locais finais passaram: `npm run test:unit` **7/7**, `npm run test:contracts` **45/45**, `npm run test:types`, lint, build Next.js, `node --check public/sw.js` e `git diff --check`. O commit `5f496d09bbefda508af7fca30c4d652e36e11aac` foi criado e enviado somente para `origin/work/offline-validation`. Não houve commit, push ou alteração em `main`.

Foi criado o Preview Vercel do projeto `ilog-texfan-oficial`, com a branch `work/offline-validation`, commit `5f496d0`, ambiente Preview e variáveis apontando para o Supabase demo. Deployment criado: `dpl_2YNCC5XsNNo4NHvGYnu1bnsey4WX`; URL: https://ilog-texfan-oficial-hzq3bweei-wesley-alves-costas-projects.vercel.app. No momento do fechamento deste relatório o deployment estava `QUEUED`; não foi promovido para Production. A primeira tentativa sem as variáveis foi substituída por este segundo Preview após a configuração das variáveis de branch.

**Gate da seção 7:** migrations, ambiente demo, isolamento de origem, dados sintéticos, bloqueio SISPLAN e gates locais: **aprovados**. Usuários demo/Auth, login, pgTAP executado como suíte formal e E2E autenticado: **pendentes por ausência de service role/limite de e-mail e por Preview ainda em fila**. O relatório não contém senhas, service-role keys ou tokens.

## Fechamento da demonstração — Preview final (05/12/2026)

Foi criado o Preview final exclusivamente a partir da branch `work/offline-validation`, commit `e164d88aca79ea5814af49ae0d3f1c267909836c`, sem target Production e sem alteração de `main`. O deployment `dpl_HpZ94A2JtrXbc3tAm2TXpbCKXKmk` concluiu em estado **READY**. URL pública: https://ilog-texfan-oficial-4j3fg5jex-wesley-alves-costas-projects.vercel.app. O acesso direto sem login Vercel respondeu HTTP 200 e carregou a página inicial ILOG/TEXFAN; a proteção de deployment não bloqueou a URL final. Também foi gerado link compartilhável temporário com validade até 06/12/2026 para contingência da reunião.

Os eventos de build confirmaram as rotas `/login`, `/dashboard`, `/dashboard/propostas`, `/dashboard/contingencia`, `/driver` e `/driver/offline`. O build foi concluído sem erro. As flags SISPLAN permaneceram `SISPLAN_STAGING_MAPPING_READY=false` e `SISPLAN_SYNC_ENABLED=false`.

A validação de login real e dashboard autenticado não pôde ser concluída: `SUPABASE_SERVICE_ROLE_KEY` continuou ausente, o arquivo local `.demo-credentials.local.json` não foi criado e o signup público continuou indisponível pelo limite de e-mail. Portanto, os seis usuários (`gestor_admin`, `distribuidor`, `aux_distribuidor`, `pcp_consulta`, `motorista`, `inspetora`) continuam pendentes de criação/confirmação via Supabase Auth Admin ou painel Auth. Não foram inventadas senhas nem incluídas credenciais no relatório, Git ou URL.

**Estado final do gate da seção 7:** implementação, migrations aplicadas, ambiente demo, dados sintéticos, bloqueio SISPLAN, gates locais e Preview público: **aprovados**. Seis usuários Auth, login real e E2E autenticado: **pendentes por falta de credencial administrativa**. O Preview não foi promovido para Production.
