# Plano de continuação — ILOG | TEXFAN (guia v3)

**Estado:** execução local em `work/offline-validation`; implementação em revisão, não concluída.

## Escopo e salvaguardas

- Seguir `/home/ubuntu/upload/guia-ilog-texfan-v3.md`, preservar a PoC, todos os módulos, gráficos e as quatro metas fixas da seção 3.2.
- Manter exatamente os seis perfis definidos no guia, com capacidades e escopos efetivos no servidor e no banco; conservar a leitura global intencional da inspetora.
- Preparar migrations exclusivamente como arquivos locais. Não aplicar SQL, executar seed, gravar dados ou testar contra o Supabase operacional.
- Não fazer commit, push ou deploy; não alterar `main`. Antes de qualquer futura ação remota, reconfirmar o estado remoto em modo somente leitura.
- Manter SISPLAN bloqueado (`SISPLAN_STAGING_MAPPING_READY=false`, `SISPLAN_SYNC_ENABLED=false`), sem escrita/exportação e sem chamadas externas. CSV/XLSX só pode ser contingência durante indisponibilidade da API.
- Não criar alertas/notificações proativas nem declarar como real qualquer caminho apenas desenhado, simulado ou abastecido com dados fictícios fora do ambiente demo.
- A decisão de Wesley para slots manuais está registrada: origem `app_local`, como exceção explícita ao enum original do guia. A migration deve falhar com backfill pendente se houver slots legados sem origem; não os rotular em silêncio.

## Estado remoto confirmado (somente leitura)

- GitHub `Wesley281175/ILOG-TEXFAN`: apenas `main`, SHA `8e2ad729aa5e8ea8bc5b51871b18e6ee033dc87f`; a branch de trabalho é local.
- Vercel `ilog-texfan-oficial`: deployment `READY` em `main`, no mesmo SHA; não houve alteração de configuração, deployment ou variáveis.
- Supabase `ILOG.TEXFAN` (`mbxbrejuekxvidyaiuqf`): saudável, quatro migrations-base aplicadas. As migrations deste guia continuam apenas locais.
- Nenhuma chamada ao SISPLAN foi feita. Não há projeto separado de homologação/demo confirmado para testes de escrita ou seed.

## Fases locais

1. **Eventos de campo — decisão recebida:** em 03/12/2026, Wesley escolheu B. A migration 08 local persiste o evento e, quando confirmado, atualiza o status da rota/parada e os timestamps correspondentes na mesma transação. Eventos duplicados ou em conflito retornam sem aplicar transições. A migration permanece local e sua validação de banco ainda depende de ambiente PostgreSQL autorizado.
2. **Painéis — passo 5 da seção 8.1 em andamento:** ROI S1–S4 foi integrado ao dashboard servidor por RPCs autorizadas e baselines reais; as metas fixas e os nulos foram preservados, com tabela-resumo. MPS-G2 foi ligado a `vw_mps_variacao_plano`, com escopo `mps_full`/`gestao`, janela explícita de 180 dias e estado vazio. Não houve carga de dados, seed ou leitura de dados operacionais remotos.
3. **Continuar o catálogo 3.1:** integrar primeiro as visualizações ainda ausentes, sempre pelas views/RPCs do guia, com filtros de escopo no servidor e sem datasets de conveniência. MPS-G2 está apenas implementado/compilado, ainda não testado com sessão e dados autorizados.
4. **Validar o código disponível:** contratos locais, lint, TypeScript, sintaxe do service worker, build e diff check. Evitar o banco operacional; pgTAP e testes com sessão/dados precisam de projeto isolado autorizado.
5. **Reconciliar os documentos e manter as restrições:** atualizar `TODO.md`, este plano e `EXECUTION_REPORT_v3.md`. Sem commit, push, deploy, migration remota, seed ou chamada SISPLAN.

## Posição exata no guia v3

Na ordem da seção 8.1, o trabalho atual está no **passo 5: migrations locais 07/09/10 e painéis**. O ROI S1–S4 está integrado localmente e o MPS-G2 é o primeiro painel do catálogo ligado ao dashboard; o restante do catálogo continua pendente. A autorização de ROI aplica capacidade/escopo no servidor e guarda nos RPCs/RLS; MPS-G2 usa a view de segurança invocadora e escopo `mps_full`/`gestao`. `npm run test:contracts` passa 14/14, além de lint, TypeScript, build, `node --check public/sw.js` e `git diff --check`, mas não houve teste de runtime autenticado.

O **passo 6** tem código local para migration 08/opção B, endpoint, fila e telas. A fila usa Web Locks quando disponível, recupera estado `sending` após 60 s e tenta sincronizar ao retornar à aba visível, online e a cada 30 s, com backoff/jitter. O cache IndexedDB segmenta bundles por data, usuário e modo, com TTL de 36 h, pedido de persistência e limpeza seletiva no logout. O fallback estático `/driver/offline` foi exercitado em Chromium headless com o servidor desligado e o service worker ativo (13 assets estáticos, nenhuma resposta de API). Sessão autenticada, dados offline, fila IndexedDB, reconexão/sincronização multiaba, upgrade, persistência e limpeza real continuam pendentes; por isso o passo 6 não está homologado.

## Critério de conclusão desta etapa

A etapa local só pode ser reportada como pronta quando os checks disponíveis terminarem e eventuais falhas forem corrigidas ou documentadas. Os checks estáticos/build concluíram; o teste funcional em navegador/PWA ainda não. Isso não significa que migrations foram aplicadas, SISPLAN foi integrado, ambiente de homologação foi validado ou funcionalidades ainda simuladas foram concluídas.
