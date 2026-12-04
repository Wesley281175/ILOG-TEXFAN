# Guia de execução v3 — ILOG | TEXFAN

**Versão:** 02 de dezembro de 2026
**Substitui:** o guia revisado de 30/11/2026 e o adendo de 01/12/2026 (ambos preservados, sem edição)
**Destino:** execução no Manus (conectores GitHub, Supabase e Vercel ativos lá)
**Branch de trabalho:** `work/offline-validation` — nunca alterar `main`
**Objetivo:** deixar a PoC WAC–TEXFAN o mais próxima possível da operação real, com dados anonimizados, de modo que a troca para a API SISPLAN (quando contratada) exija mudança mínima.

---

## 0. Como o Manus deve usar este guia

1. Leia as seções 0 a 3 inteiras antes de escrever qualquer código. As decisões da seção 2 **já foram tomadas** pelo responsável; não pergunte de novo.
2. Execute as migrations da seção 4 na ordem numérica. Elas são **referência de alta fidelidade**: o schema real foi inspecionado pelo guia anterior, mas este guia não teve acesso ao banco. Antes de cada migration, rode a consulta de inspeção indicada e adapte nomes de colunas/constraints ao que existe de fato. Se algo divergir, **adapte e registre no relatório**; não invente nem apague funcionalidade.
3. Trabalhe só em **migrations locais** (`supabase/migrations/`). Aplicar em homologação exige autorização explícita do responsável.
4. Nenhum commit, push, deploy ou aplicação de migration sem autorização. Commits pequenos por fase quando autorizados.

### 0.1 Regras obrigatórias (herdadas, valem para tudo)

| # | Regra |
|---|---|
| R1 | Não excluir tabelas, gráficos, módulos ou funcionalidades já previstos. |
| R2 | Não criar alertas proativos, notificações push/e-mail ou mecanismos de alerta (ver 2.9). |
| R3 | Não substituir indicadores e critérios de sucesso da PoC (seção 3.2). Preservar exatamente. |
| R4 | Não aplicar migrations ao Supabase sem autorização. Preparar só arquivos locais. |
| R5 | Não fazer commit, push ou deploy. Não alterar `main`. |
| R6 | **Nenhuma escrita ou exportação para o SISPLAN.** Integração é somente leitura. |
| R7 | Seis perfis apenas: `gestor_admin`, `distribuidor`, `aux_distribuidor`, `pcp_consulta`, `motorista`, `inspetora`. Pessoas específicas são mapeadas por **perfil + escopos**, nunca por perfil novo. |
| R8 | Inspetora mantém leitura de **todas** as rotas (regra operacional intencional). |
| R9 | Excel/CSV é **exclusivamente** contingência quando a API estiver indisponível; a API continua sendo o caminho normal. |
| R10 | Autorização no servidor e no banco (RLS/RPC). Ocultar botão nunca é segurança. |
| R11 | Chaves privadas (`SUPABASE_SERVICE_ROLE_KEY`, `SISPLAN_API_TOKEN`) nunca em cliente, log, resposta ou repositório. |
| R12 | Não declarar funcionalidade concluída se estiver só desenhada, simulada ou com dado fictício **fora do ambiente demo**. |

**SISPLAN permanece bloqueado** (`SISPLAN_STAGING_MAPPING_READY = false`, `SISPLAN_SYNC_ENABLED=false`) até existirem: contratação, amostra oficial de payload, endpoints e paginação confirmados. Nada neste guia liga a sync.

---

## 1. Verificação de migrations, policies e RLS — achados

**Escopo da verificação:** leitura estática do guia de 30/11, do adendo de 01/12, do prompt de conclusão funcional e do questionário da Texfan. Nenhum banco foi acessado. O Manus deve **reproduzir** as consultas de inspeção (seção 4.0) no ambiente de homologação antes de aplicar qualquer coisa.

| ID | Achado | Gravidade | Correção neste guia |
|---|---|---|---|
| F1 | `canManageApp()` é usado como autorização universal (admin, operação, edição de terceiros, botão `RoleAction`). | Alta | Substituído por capacidades separadas (2.1, `lib/auth/capabilities.ts`). |
| F2 | `aux_distribuidor` não existe no enum; mapear para `pcp_consulta` impede a auxiliar de editar propostas. | Alta | Migration 01 adiciona o valor **em arquivo isolado** (ver nota PG abaixo). |
| F3 | `POST /api/sisplan/sync` autoriza `distribuidor`; prompt define integração/contingência como exclusiva do `gestor_admin`. | Média | Sync restrita a `gestor_admin`; distribuidor só lê o status. |
| F4 | `sisplan_import_records` tem PK `(source_type, external_id)` sem origem; dado de contingência colidiria com dado da API. | Alta | Coluna `data_origin` + chaves compostas (migrations 02 e 06). |
| F5 | O hash de staging cobre só o identificador; mudança de conteúdo não seria detectada. | Média | Hash sobre **campos allowlisted** assim que a amostra oficial existir (seção 5.5). Até lá permanece bloqueado. |
| F6 | Seed demo em tabela isolada, sem FK operacional (`demo_terceiros_capacidade`), contradiz o objetivo de "o mais próximo do real". | Alta | Seed passa a popular **as tabelas reais** em projeto Supabase separado, marcando `data_origin='demo'` (seção 6). A tabela isolada é descontinuada. |
| F7 | Filtro de cidade é aplicado **depois** de `.limit(200)` no Kanban: rotas além das 200 primeiras nunca são avaliadas. | Média | Filtro no banco, antes do limite, via RPC (2.8, migration 09). |
| F8 | Campo "cidade" exibe nome de funcionário. | Média | Contrato de dados cidade ≠ responsável + trava no banco + teste (2.7). |
| F9 | O atributo booleano `inspetora` e o papel `inspetora` se sobrepõem; alguns guards checam um, outros o outro. | Alta | Papel e escopo definem autorização; o booleano vira legado sincronizado (2.3). |
| F10 | `record_field_event` não prevê `start_route`; `stopId` obrigatório inviabiliza evento de rota. | Alta | Eventos de rota × parada distintos (migration 08). |
| F11 | ZIP de validação: colisão de timestamps (`…030000`, `…040000`), `GRANT SELECT` amplo em `perfis_usuarios`, variantes mais fracas das proteções. | Alta | **Não importar o ZIP.** Timestamps novos (`20261202…`), leitura de equipe por RPC mínima (migration 09). |
| F12 | Rotas `POST` autenticadas por cookie, sem verificação de `Origin`. | Baixa | Helper `assertSameOrigin()` nos endpoints mutáveis (seção 5). |
| F13 | Policies `ALL` ou de escrita residuais em `route_stops`/`movements` podem existir (só `roteiros_diarios` foi auditado). | Média | Migration 04 remove escrita direta nas três tabelas de rota e força escrita por RPC. |
| F14 | Folha de pagamento por motorista no custo/km seria dado pessoal sensível. | Média | Custo de folha agregado **por veículo/mês** (rateio), nunca por pessoa. |

**Nota PostgreSQL (F2):** um valor adicionado com `ALTER TYPE … ADD VALUE` só pode ser **usado** depois do commit da transação que o criou. Por isso a migration 01 contém apenas essa linha e todas as seguintes ficam em arquivos posteriores.

---

## 2. Decisões já tomadas (o Manus não deve reabrir)

### 2.1 Capacidades por perfil (substitui `canManageApp`)

| Capacidade | gestor_admin | distribuidor | aux_distribuidor | pcp_consulta | motorista | inspetora |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `admin_sistema` (usuários, papéis, integração, **contingência**, disparar sync) | ✔ | — | — | — | — | — |
| `aprovar_propostas` (decisão final e efetivação) | — | ✔ | — | — | — | — |
| `editar_propostas` (criar/editar/enviar proposta de rota) | — | ✔ | ✔ | — | — | — |
| `editar_planejamento` (parâmetros de terceiros, capacidade, causa de variação de plano, horas de PCP) | ✔ | ✔ | ✔ | — | — | — |
| `ler_gerencial` (painéis completos) | ✔ | ✔ | ✔ | por escopo | — | — |
| `ler_todas_rotas` | ✔ | ✔ | ✔ | só com escopo `tms_*`/`gestao` | — | ✔ |
| `ler_propria_rota` | — | — | — | — | ✔ | ✔ |
| `registrar_evento_proprio` (todos os 8 tipos, na rota atribuída) | — | — | — | — | ✔ | — |
| `registrar_inspecao` (`inspected` e `exception` em qualquer rota) | — | — | — | — | — | ✔ |
| `ver_auditoria` (LGPD) | ✔ | ✔ | — | — | — | — |

Decisões embutidas na tabela:
- **Gestor administrativo não aprova propostas.** Segregação de funções: quem administra o sistema não decide a operação. Se o distribuidor se ausentar, o admin reatribui o perfil `distribuidor` a outro usuário (procedimento, não atalho de código).
- **Auxiliar edita como o distribuidor, mas não decide.** Rotas oficiais só mudam por proposta aprovada. Parâmetros de terceiros/capacidade (dados internos do app, não do ERP) a auxiliar edita direto, com trilha em `audit_logs`.
- `pcp_consulta` nunca escreve.

### 2.2 Escopos de consulta (coluna `perfis_usuarios.escopos text[]`)

Escopos válidos: `gestao`, `roi`, `mps_t1`, `mps_full`, `vmi_t1`, `vmi_full`, `tms_t1`, `tms_full`, `fms`, `inspecao_global`.
Perfis `gestor_admin`, `distribuidor` e `aux_distribuidor` possuem todos implicitamente (exceto que o escopo `inspecao_global` é implícito só para `inspetora`).

Mapeamento de **referência para homologação** (configurado por tela administrativa/seed, **nunca** no código):

| Pessoa/função | Perfil | Escopos |
|---|---|---|
| Administração WAC | `gestor_admin` | — |
| Rodrigo (distribuição) | `distribuidor` | — |
| Julia (auxiliar) | `aux_distribuidor` | — |
| Dalcino (programação) | `pcp_consulta` | `mps_full`, `vmi_full` |
| Francisco (gestão industrial) | `pcp_consulta` | `roi` |
| Diretoria | `pcp_consulta` | `gestao` |
| Carol (almoxarifado), Maria (embalagem) | `pcp_consulta` | `mps_t1`, `vmi_t1` |
| Arno (expedição) | `pcp_consulta` | `tms_t1` |
| Vancur, Dorlan, Zenaide | `motorista` | — |
| Inspetora (a definir pela Texfan) | `inspetora` | — |

> No ambiente demo, usar identidades fictícias (`motorista.01@example.test` etc.), nunca nomes ou e-mails reais.

### 2.3 Inspetora — definição de leitura e escrita

**Leitura:** todas as rotas, sempre (RLS via `private.can_read_route`). **Botão de ativação:** a tela de campo da inspetora tem um seletor **"Modo inspeção — ver todas as rotas"** (desligado = só a rota atribuída, se houver; ligado = todas). O seletor é **filtro de visão**: a autorização continua no banco e não depende do estado do botão. Cada ativação grava uma linha de auditoria (`inspection_mode_on/off`) para fins de LGPD, porque é acesso amplo a dados de terceiros.

**Escrita (menor privilégio):** a inspetora grava **apenas** `inspected` e `exception`, em qualquer rota. Não grava `start_route`, `arrived`, `checkin`, `checkout`, `collected`, `delivered` (são fatos do motorista da rota). Não edita rota, OF, terceiro, sequência, propostas, parâmetros, sync nem contingência.

**Atributo booleano `inspetora` (legado):** deixa de ser autorização. Migration 02 o converte em escopo `inspecao_global` (um motorista que também inspeciona recebe esse escopo e passa a ter leitura global + os dois eventos de inspeção, mantendo todos os eventos na própria rota). Isso resolve a pendência 3.1 do adendo: **nenhum endpoint decide por "papel OU atributo"**; todos usam `has_capability`/`has_scope`.

### 2.4 Propostas de alteração de rota

Fluxo: `rascunho → enviada → efetivada | rejeitada` (e `cancelada`, `desatualizada`).
1. Julia (ou Rodrigo) cria e edita a proposta enquanto estiver em `rascunho`/`desatualizada`; cada proposta carrega `roteiro_id`, itens de mudança e `base_version` (versão da rota no momento da criação).
2. Envia (`enviada`). Edição só volta a ser possível cancelando ou retornando ao rascunho.
3. Rodrigo aprova ou rejeita. **Aprovar = validar versão + efetivar na rota oficial, na mesma transação.** Se `base_version` ≠ versão atual da rota, a proposta vira `desatualizada` e **nada é aplicado**.
4. Autoria, datas, decisor, nota e snapshot ficam em tabela de histórico **append-only**.
5. Tabelas de proposta e de rota não aceitam DML direto do cliente; tudo passa por RPC `SECURITY DEFINER` que checa capacidade.
6. Rota já iniciada (`start_route` registrado) não aceita efetivação.

### 2.5 Contingência SISPLAN

- Botão administrativo **"Ativar contingência SISPLAN"** (somente `gestor_admin`): exige motivo (≥ 10 caracteres) e confirmação digitada.
- Com a contingência ativa, aparece o painel de importação de `.xlsx`/`.csv`. O upload sem contingência ativa é recusado no servidor **e** no banco.
- Fluxo em 2 passos: **validar** (estrutura, colunas, tipos, consistência → relatório) e **promover** (só arquivo 100% válido).
- Registros promovidos entram nas mesmas tabelas operacionais com `data_origin='contingencia'`, chaves únicas **por origem**, e **nunca sobrescrevem** registro de origem `sisplan_api`.
- Interface exibe selo **CONTINGÊNCIA** onde houver dado dessa origem e um **status persistente** no topo do painel (não é alerta: é estado do sistema).
- Retomada da API: o admin encerra a contingência; a sync não roda enquanto ela estiver ativa. Uma view de reconciliação compara contingência × API por identificador; **nada é mesclado em silêncio** e nenhum dado de contingência é apagado.
- **Layout do arquivo:** como não há amostra oficial do SISPLAN, o importador aceita só o **modelo canônico versionado** (template baixável na tela) + dicionário de apelidos de cabeçalho. Quando a amostra chegar, só o dicionário e o mapeamento mudam (fricção mínima).
- Arquivos: máx. 5 MB e 5.000 linhas; verificação de assinatura binária (xlsx = ZIP `PK`); fórmulas **não** são avaliadas; hash SHA-256 impede reimportação idêntica.

### 2.6 Origem dos dados

`data_origin` ∈ {`sisplan_api`, `contingencia`, `demo`} em OFs, entidades, capacidade, abastecimentos. Tabela `app_environment` declara `production | homologacao | demo`; **sem linha = production** (padrão seguro). Um trigger bloqueia `data_origin='demo'` em production. Toda view que lista OF/entidade expõe `data_origin`; quando duas origens têm o mesmo identificador, prevalece `sisplan_api`.

### 2.7 Cidade ≠ responsável (contrato de dados)

- `entidades_terceiras.cidade` guarda **somente** o nome da cidade. Nome de funcionário nunca entra nesse campo. Trava no banco: trigger recusa `cidade` igual ao nome de qualquer perfil.
- O responsável pela rota é `roteiros_diarios.motorista_id` → `perfis_usuarios.nome`, campo próprio.
- **Rótulo combinado é permitido na exibição**, derivado dos dois campos separados: `Gaspar / Vancur` quando há responsável definido; só `Gaspar` quando não há. Usado em cabeçalho de cartão, coluna "Cidade / Responsável" do roteiro diário e Kanban. **Nunca** em filtros, nunca gravado.
- O filtro "Cidade" lista só cidades (`vw_cidades_operacao`); o filtro "Motorista" lista só pessoas (`rpc_equipe_campo`).
- **Diagnóstico da causa** (Manus executa primeiro): `rg -n "cidade|city" app lib | rg -i "driver|motorista|nome"` e procurar mapeamentos do tipo `city: driverName` ou alias de coluna errado na query do Kanban; corrigir na origem e cobrir com o teste de contrato `city-is-not-person`.

### 2.8 Filtro de cidade (explicação e solução)

**Problema em uma frase:** o código busca no máximo 200 rotas e só depois descarta as que não são da cidade; se a cidade procurada estiver na rota nº 201, ela nunca aparece.
**Solução definitiva:** o filtro é aplicado **dentro da consulta SQL, antes do limite** (RPC `rpc_kanban_routes`, migration 09). O limite vira apenas teto de segurança (500 linhas) e a RPC devolve `total_rows`; se `total_rows` > linhas retornadas, a tela mostra "resultado truncado" como status persistente.

### 2.9 Alertas × feedback de ação

O prompt proíbe criar "alertas, notificações ou mecanismos de alerta". Interpretação adotada (confirmar com o responsável): **mantém-se** apenas (a) confirmação/erro imediato de uma ação feita pelo próprio usuário (toast de sucesso/erro) e (b) status persistente de estado do sistema (sync, contingência, fila offline, ambiente). **Não se cria**: regras de limiar, push, e-mail, SMS, sino de notificações, nem avisos disparados por evento de terceiros. O "Alerta de Carga/Descarga" do questionário é implementado como **cartão informativo** dentro da parada ("Coletar/Entregar: …"), sem disparo.

### 2.10 Divergências entre as fontes (decisão adotada)

| Divergência | Decisão |
|---|---|
| Questionário coloca Francisco em "Administrador" e também em "somente leitura do ROI". Guia anterior sugeria `gestor_admin`. | **Francisco = `pcp_consulta` + `roi` (somente leitura)**, conforme o prompt mais recente. `gestor_admin` fica com a administração WAC. |
| Questionário: PCP "importa arquivo do ERP". | Importação por arquivo **só na contingência e só pelo admin**. Fluxo normal é a API. |
| Questionário chama de "VMI Tabela 1" tanto o cadastro/parametrização de terceiros quanto "o que os terceiros estão produzindo". | **VMI-T1 tem duas abas:** *Produção terceirizada* (escopo `vmi_t1`, leitura, sem CNPJ) e *Cadastro e parametrização* (edição por `editar_planejamento`). |
| Questionário diz "motoristas: login via link no e-mail". | Magic link (Supabase Auth OTP) para motorista; senha para perfis de gestão. |

---

## 3. Arquitetura de indicadores — fonte de verdade: questionário da Texfan

> Operação de referência: ~30 OFs/dia (150/semana, 600/mês), ~30 coletas + 30 entregas/dia, 60 células de costura (50 MEIs) + 10 fornecedores de beneficiamento (5 estamparias, 2 bordados, 1 strass, 1 peitilho, 1 caseado), 4 veículos (Sprinter, 2 Ducato — um reserva —, Fiorino), 3 motoristas próprios, raio de 200 km, rotas-base Gaspar–São João do Itaperiú e Blumenau–Ituporanga, janelas 7h/13h (Gaspar/Blumenau/Litoral) e 15h (Alto Vale, saída 5h). Unidade: **peças**.

### 3.1 Catálogo dos 12 gráficos/tabelas (4 parâmetros × 3)

Cada item é obrigatório (R1). Visualização: Recharts (barras/linhas/dispersão), `react-leaflet` + `leaflet.heat` (mapa de calor), grade CSS/Recharts para heatmap e Gantt. Todos leem **views** (migrations 07/09), nunca tabelas cruas.

| ID | Parâmetro | Tipo | Conteúdo | View / fonte | Escopo de leitura |
|---|---|---|---|---|---|
| MPS-G1 | MPS | Gantt | OFs × células (60), dados do SISPLAN | `vw_mps_gantt` ← `ordens_fabricacao`, `entidades_terceiras` | `mps_full`, `gestao` |
| MPS-G2 | MPS | Barras/Waterfall | OFs alteradas por dia × causa raiz (falha de MRP, atraso de material, prioridade, outros). **Primeiro gráfico exibido ao gestor.** | `vw_mps_variacao_plano` ← `plan_changes` | `mps_full`, `gestao` |
| MPS-T1 | MPS | Tabela | Rastreabilidade OF × entidade: código OF, entidade, quantidade, prazo, status (Pendente/Em Produção/Concluído) | `vw_mps_rastreabilidade` | `mps_t1` (e superiores) |
| MPS-C | MPS (complementar) | Tabela | Programação e horas de disponibilidade de produção **após o corte** | `vw_mps_disponibilidade_pos_corte` ← `capacity_slots` | `mps_full` |
| TMS-G1 | TMS | Mapa de calor | Densidade de coletas/entregas (rotas Gaspar–S. J. do Itaperiú e Blumenau–Ituporanga) | `vw_tms_densidade` ← `entidades_terceiras.latitude/longitude` + `route_stops` | `tms_full`, `gestao` |
| TMS-G2 | TMS | Barras | Ocupação de carga: capacidade do veículo (por temporada) × carga alocada | `vw_tms_ocupacao_carga` ← `veiculos`, `operational_parameters` | `tms_full`, `gestao` |
| TMS-T1 | TMS | Tabela + Kanban | Roteiro diário: janela de liberação, motorista, placa, status; **Kanban agrupado por veículo+motorista** com rota sugerida, terceiro, referência, quantidade (peças), coleta/entrega e OF | `rpc_kanban_routes` | `tms_t1` (Arno) e superiores |
| VMI-G1 | VMI | Quadrantes | Capacidade nominal × efetiva (X) × OFs comprometidas (Y) | `vw_vmi_matriz_capacidade` ← `capacity_slots` | `vmi_full`, `gestao` |
| VMI-G2 | VMI | Heatmap | Disponibilidade da rede: células por rota × dia (férias, recessos, capacidade extra) | `vw_vmi_heatmap_disponibilidade` ← `capacity_slots`, `entidades_terceiras.calendario` | `vmi_full`, `gestao` |
| VMI-T1 | VMI | Tabela (2 abas) | **Produção terceirizada** e **Cadastro/parametrização** (nome, CNPJ*, tipo de serviço, máquinas, colaboradores, tempo médio de execução) | `vw_vmi_producao_terceirizada`, `entidades_terceiras` | `vmi_t1` (aba Produção) / `editar_planejamento` (aba Cadastro) |
| VMI-M | VMI (complementar) | Tabelas | Estoque e movimentação de materiais; carga e descarga | `movements` | `vmi_full` |
| FMS-G1 | FMS | Barras empilhadas | Custo por veículo (combustível, manutenção, folha rateada) | `vw_fms_custo_veiculo` | `fms`, `gestao` |
| FMS-G2 | FMS | Linha dupla | Km mensal × entregas realizadas | `vw_fms_produtividade_km` ← `route_metrics` | `fms`, `gestao` |
| FMS-T1 | FMS | Tabela | Scorecard do motorista: placa, aderência ao roteiro (%), consumo médio, ocorrências | `rpc_fms_scorecard` | `fms`, `gestao`; motorista vê só o seu |

\* CNPJ de MEI pode ser dado pessoal: ocultar para escopos de leitura (`mps_t1`, `vmi_t1`, `tms_t1`) via view sem a coluna.

Também previstos no prompt de conclusão e **não removidos**: custo por km, consumo de combustível, frota/veículos, desempenho individual, entregas × consumo (FMS); capacidade de terceiros, parametrização, carga e descarga (VMI); variação do planejamento, rastreabilidade (MPS).

### 3.2 Os 4 painéis de sucesso da PoC (metas fixas — não alterar)

Painel único "ROI da PoC", leitura para `roi`/`gestao`/admin/distribuidor. **Sem baseline cadastrado, o painel mostra "sem baseline" e não calcula redução** (regra do guia anterior preservada).

| ID | Painel | Métrica | Meta (fixa) | Fórmula | View |
|---|---|---|---|---|---|
| S1 (MPS) | Redução de horas de planejamento | Horas semanais do PCP em programação/replanejamento (por ~150 OFs/semana) | **≥ 50%** de redução no tempo de replanejamento | `(baseline − atual) / baseline` | `rpc_poc_s1_horas_planejamento` |
| S2 (TMS) | Eficiência de rotas | Km total rodado vs km planejado; km por parada | **≥ 12%** de redução na distância total | `(baseline_km_por_parada − atual) / baseline` (normaliza pelo volume) | `rpc_poc_s2_eficiencia_rotas` |
| S3 (VMI) | Fill rate / aderência de capacidade | % de OFs alocadas dentro da capacidade efetiva do terceiro | **≥ 95%** | `OFs dentro da capacidade / OFs alocadas` | `rpc_poc_s3_fill_rate` |
| S4 (FMS/UX) | Implantação de custos e adoção | % da frota com custo/km calculado; adoção do app pelos motoristas; tempo de registro | **100%** dos 4 veículos; **≥ 90%** de adoção; registro **< 30 s** | cobertura = veículos com km>0 e combustível>0 no mês ÷ 4; adoção = dias com ≥1 evento próprio ÷ dias com rota; tempo = mediana de `ui_elapsed_ms` | `rpc_poc_s4_custos_adocao` |

Metas ficam em `poc_targets` (populadas pela migration 07 exatamente com esses números). **Linha de base** é cadastrada em `poc_baselines` pelo admin/distribuidor com período e fonte; o Manus não inventa baseline fora do ambiente demo.

### 3.3 KPIs complementares (padrão de mercado em BI logístico)

Adicionais, **nunca substitutos** dos painéis S1–S4: OTIF de coleta/entrega, índice de estabilidade do plano (OFs alteradas ÷ OFs programadas), Pareto de causas de variação, utilização de capacidade (efetiva), tempo de permanência no terceiro (dwell), custo por entrega e por peça movimentada, fator de carga por viagem, aderência ao roteiro, WIP em terceiros por faixa de idade. Entram como colunas/abas dentro dos painéis existentes, sem nova navegação.

### 3.4 Telas por perfil

- **Gestão (admin/distribuidor/aux):** topo = MPS-G2, TMS-G1, VMI-G1, FMS custo/km; tabelas detalhadas em abas secundárias. Distribuidor/aux veem a fila de propostas; admin vê contingência, usuários e integração.
- **PCP / consulta:** só as visões do escopo (2.2). Carol/Maria: MPS-T1 e VMI-T1/Produção. Arno: TMS-T1. Francisco: painel S1–S4 somente leitura.
- **Motorista (mobile-first, no máximo 3 telas):** **Rota** (paradas do dia, cartão informativo de carga/descarga, botões grandes "Iniciar rota", "Cheguei", "Coletei", "Entreguei", check-in/out), **Ocorrência**, **Meus Dados** (minhas entregas, meu consumo, histórico pessoal e fila pendente). Sem gráficos gerenciais, sem edição de OF/terceiro/sequência.
- **Inspetora:** as 3 telas do motorista + seletor "Modo inspeção" + registro de inspeção.

---

## 4. Migrations — passo a passo (locais, sem aplicar)

Convenções: arquivos em `supabase/migrations/`, timestamps `20261202…` (substituem e **não colidem** com `20261130…` do guia anterior nem com o ZIP). Toda função `SECURITY DEFINER` usa `set search_path = ''` e nomes qualificados. Toda função exposta recebe `revoke … from public, anon` e `grant execute … to authenticated`.

**Pré-requisitos e descontinuações (guia de 30/11):**
- `20261130020000_roteiros_read_only_rls.sql` é **absorvida** pela migration 04 deste guia (mesmo objetivo, agora cobrindo `route_stops` e `movements` e incluindo `aux_distribuidor`). Se ainda estiver só local, não a aplique.
- `20261130030000_sisplan_staging.sql` (staging) continua necessária: a migration 02 altera `sisplan_import_records`. Se ela não existir no banco alvo, aplique-a antes da 02.
- `20261130040000_demo_terceiros.sql` (tabela demo isolada) e o seed antigo ficam **descontinuados** (achado F6); o seed novo é o da seção 6.4.
- Não importar migrations do ZIP de validação (achado F11).

### 4.0 Inspeção obrigatória antes de escrever (somente leitura)

```sql
-- policies de rota, grants e perfis
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
 where schemaname='public' and tablename in ('roteiros_diarios','route_stops','movements','operational_events',
   'ordens_fabricacao','entidades_terceiras','capacity_slots','perfis_usuarios') order by tablename, policyname;
select pg_get_functiondef('private.can_read_route(uuid)'::regprocedure);
select pg_get_functiondef('private.current_profile()'::regprocedure);
select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname='record_field_event';
select column_name, data_type, is_nullable from information_schema.columns
 where table_schema='public' and table_name in ('operational_events','audit_logs','veiculos','roteiros_diarios','route_stops','ordens_fabricacao','entidades_terceiras')
 order by table_name, ordinal_position;
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint
 where conrelid in ('public.ordens_fabricacao'::regclass,'public.entidades_terceiras'::regclass,'public.route_stops'::regclass,'public.operational_events'::regclass);
select indexname, indexdef from pg_indexes where schemaname='public' and indexdef ilike '%unique%';
```

Guarde a saída no relatório. **Onde este guia usar um nome de coluna diferente do real** (`event_type`, `audit_logs.*`, `servicos` como `text[]`, etc.), use o nome real.

---

### Migration 01 — `20261202010000_enum_aux_distribuidor.sql`

```sql
-- Arquivo isolado de propósito: o novo valor só pode ser usado após o commit.
alter type public.user_role add value if not exists 'aux_distribuidor';
```

---

### Migration 02 — `20261202020000_environment_origin_scopes.sql`

Ambiente declarado, origem do dado, escopos, colunas de MPS/geo e trava contra demo em produção.

```sql
do $$ begin
  if not exists (select 1 from pg_type where typname = 'data_origin' and typnamespace = 'public'::regnamespace) then
    create type public.data_origin as enum ('sisplan_api', 'contingencia', 'demo');
  end if;
end $$;

grant usage on schema private to authenticated, service_role;

-- Ambiente: linha única. SEM linha = production (padrão seguro). A linha é inserida
-- manualmente em cada projeto (ver seção 6.2), nunca por migration.
create table if not exists public.app_environment (
  id boolean primary key default true check (id),
  name text not null check (name in ('production', 'homologacao', 'demo')),
  project_ref text,
  set_at timestamptz not null default now()
);
alter table public.app_environment enable row level security;
revoke all on public.app_environment from public, anon, authenticated;
grant select on public.app_environment to authenticated;
drop policy if exists app_environment_read on public.app_environment;
create policy app_environment_read on public.app_environment for select to authenticated using (true);

create or replace function private.current_env() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select name from public.app_environment where id), 'production')
$$;

-- Trava genérica: bloqueia dado demo em produção (data_origin='demo' ou is_demo=true).
create or replace function private.block_demo_in_production() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new)->>'data_origin' = 'demo' or coalesce((to_jsonb(new)->>'is_demo')::boolean, false))
     and private.current_env() = 'production' then
    raise exception 'demo_data_not_allowed_in_production' using errcode = '42501';
  end if;
  return new;
end $$;

-- Origem do dado nas tabelas alimentadas pelo SISPLAN/contingência.
alter table public.ordens_fabricacao
  add column if not exists data_origin public.data_origin not null default 'sisplan_api',
  add column if not exists prazo_entrega date,
  add column if not exists data_inicio_programada date,
  add column if not exists data_fim_programada date,
  add column if not exists status_of text not null default 'pendente'
    check (status_of in ('pendente', 'em_producao', 'concluido'));
alter table public.entidades_terceiras
  add column if not exists data_origin public.data_origin not null default 'sisplan_api',
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6);
alter table public.capacity_slots
  add column if not exists data_origin public.data_origin not null default 'sisplan_api';

drop trigger if exists trg_block_demo on public.ordens_fabricacao;
create trigger trg_block_demo before insert or update on public.ordens_fabricacao
  for each row execute function private.block_demo_in_production();
drop trigger if exists trg_block_demo on public.entidades_terceiras;
create trigger trg_block_demo before insert or update on public.entidades_terceiras
  for each row execute function private.block_demo_in_production();
drop trigger if exists trg_block_demo on public.capacity_slots;
create trigger trg_block_demo before insert or update on public.capacity_slots
  for each row execute function private.block_demo_in_production();

-- Chaves únicas passam a ser POR ORIGEM (API e contingência não colidem).
do $$
declare r record;
begin
  for r in
    select con.conname, con.conrelid::regclass as tbl
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
     where con.contype = 'u'
       and con.conrelid in ('public.ordens_fabricacao'::regclass, 'public.entidades_terceiras'::regclass)
       and a.attname in ('sisplan_record_id', 'sisplan_entity_id')
       and array_length(con.conkey, 1) = 1
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;
-- Se a 4.0 mostrar UNIQUE INDEX avulso (não constraint) nessas colunas, faça DROP INDEX aqui.
create unique index if not exists ordens_fabricacao_origin_record_uq
  on public.ordens_fabricacao (data_origin, sisplan_record_id);
create unique index if not exists entidades_terceiras_origin_entity_uq
  on public.entidades_terceiras (data_origin, sisplan_entity_id);

-- Staging SISPLAN: origem entra na chave.
alter table public.sisplan_import_records
  add column if not exists data_origin public.data_origin not null default 'sisplan_api';
alter table public.sisplan_import_records drop constraint if exists sisplan_import_records_pkey;
alter table public.sisplan_import_records add primary key (data_origin, source_type, external_id);

-- Escopos de consulta por perfil.
alter table public.perfis_usuarios add column if not exists escopos text[] not null default '{}';
alter table public.perfis_usuarios drop constraint if exists perfis_escopos_validos;
alter table public.perfis_usuarios add constraint perfis_escopos_validos check (
  escopos <@ array['gestao','roi','mps_t1','mps_full','vmi_t1','vmi_full','tms_t1','tms_full','fms','inspecao_global']::text[]);

-- Atributo legado `inspetora` vira escopo (deixa de ser autorização própria).
update public.perfis_usuarios
   set escopos = array_append(escopos, 'inspecao_global')
 where inspetora is true and not ('inspecao_global' = any (escopos));
```

---

### Migration 03 — `20261202030000_authz_helpers.sql`

Capacidades por perfil, escopos, `can_read_route` (preservando leitura global da inspetora) e blindagem das colunas privilegiadas.

```sql
-- ANTES: compare com pg_get_functiondef('private.can_read_route(uuid)'::regprocedure) da 4.0.
-- A leitura global da inspetora é regra operacional intencional e NÃO pode ser removida.

create or replace function private.role_caps(p_papel text) returns text[]
language sql immutable as $$
  select case p_papel
    when 'gestor_admin'     then array['admin_sistema','editar_planejamento','ler_gerencial','ler_todas_rotas','ver_auditoria']
    when 'distribuidor'     then array['aprovar_propostas','editar_propostas','editar_planejamento','ler_gerencial','ler_todas_rotas','ver_auditoria']
    when 'aux_distribuidor' then array['editar_propostas','editar_planejamento','ler_gerencial','ler_todas_rotas']
    when 'inspetora'        then array['ler_todas_rotas','registrar_inspecao']
    when 'motorista'        then array['registrar_evento_proprio']
    else array[]::text[]
  end
$$;

create or replace function private.has_capability(p_cap text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis_usuarios p
     where p.id = auth.uid() and p.ativo is true
       and p_cap = any (private.role_caps(p.papel::text)))
$$;

-- Escopo explícito, ou implícito para perfis de gestão; inspecao_global é implícito só da inspetora.
create or replace function private.has_any_scope(p_scopes text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis_usuarios p
     where p.id = auth.uid() and p.ativo is true
       and (p.papel::text in ('gestor_admin','distribuidor','aux_distribuidor')
            or p.escopos && p_scopes
            or ('inspecao_global' = any (p_scopes) and p.papel::text = 'inspetora')))
$$;

create or replace function private.can_read_route(p_route_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis_usuarios p
     where p.id = auth.uid() and p.ativo is true
       and (
         p.papel::text in ('gestor_admin','distribuidor','aux_distribuidor','inspetora')   -- inspetora: TODAS as rotas
         or 'inspecao_global' = any (p.escopos)
         or (p.papel::text = 'pcp_consulta' and p.escopos && array['gestao','tms_t1','tms_full']::text[])
         or (p.papel::text = 'motorista' and exists (
               select 1 from public.roteiros_diarios r
                where r.id = p_route_id and r.motorista_id = p.id))))
$$;

-- Auditoria. ADAPTAR às colunas reais de public.audit_logs (4.0).
create or replace function private.write_audit(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
end $$;

-- Só gestor_admin altera papel, ativo, escopos e o atributo legado. Service role (uid nulo) passa.
create or replace function private.guard_perfil_privileged() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and (new.papel is distinct from old.papel or new.ativo is distinct from old.ativo
          or new.escopos is distinct from old.escopos or new.inspetora is distinct from old.inspetora)
     and not private.has_capability('admin_sistema') then
    raise exception 'forbidden_privileged_profile_change' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_perfil_privileged on public.perfis_usuarios;
create trigger trg_guard_perfil_privileged before update on public.perfis_usuarios
  for each row execute function private.guard_perfil_privileged();

-- Auditoria do botão "Modo inspeção" (acesso amplo → trilha LGPD).
create or replace function public.log_inspection_mode(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_any_scope(array['inspecao_global']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.write_audit(case when p_on then 'inspection_mode_on' else 'inspection_mode_off' end,
                              'perfis_usuarios', auth.uid()::text, '{}'::jsonb);
end $$;
revoke all on function public.log_inspection_mode(boolean) from public, anon;
grant execute on function public.log_inspection_mode(boolean) to authenticated;
```

---

### Migration 04 — `20261202040000_route_tables_read_only_rls.sql`

Rotas, paradas e movimentos: **leitura por `can_read_route`; escrita só por RPC**. Estende a correção de `roteiros_diarios` do guia anterior (que não cobria `route_stops`/`movements`).

```sql
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
            where schemaname = 'public'
              and tablename in ('roteiros_diarios', 'route_stops', 'movements')
              and (cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE') or policyname = 'Gestores podem ver roteiros')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

drop policy if exists route_read_scoped on public.roteiros_diarios;
create policy route_read_scoped on public.roteiros_diarios for select to authenticated
  using (private.can_read_route(id));
drop policy if exists route_stops_read_scoped on public.route_stops;
create policy route_stops_read_scoped on public.route_stops for select to authenticated
  using (private.can_read_route(roteiro_id));
drop policy if exists movements_read_scoped on public.movements;
create policy movements_read_scoped on public.movements for select to authenticated
  using (exists (select 1 from public.route_stops s
                  where s.id = movements.stop_id and private.can_read_route(s.roteiro_id)));

revoke insert, update, delete, truncate, references, trigger
  on public.roteiros_diarios, public.route_stops, public.movements from public, anon, authenticated;
grant select on public.roteiros_diarios, public.route_stops, public.movements to authenticated;

alter table public.roteiros_diarios add column if not exists version integer not null default 1;
```

Conferência pós-aplicação (homologação): listar de novo `pg_policies` dessas 3 tabelas; **não pode restar** SELECT mais amplo que `can_read_route`. Policies de SELECT preexistentes se somam por OR e devem ser revisadas.

---

### Migration 05 — `20261202050000_route_change_proposals.sql`

Fluxo auxiliar → distribuidor. Sem DML direto do cliente.

```sql
do $$ begin
  if not exists (select 1 from pg_type where typname = 'proposal_status' and typnamespace = 'public'::regnamespace) then
    create type public.proposal_status as enum ('rascunho','enviada','rejeitada','efetivada','cancelada','desatualizada');
  end if;
end $$;

create table if not exists public.route_change_proposals (
  id uuid primary key default gen_random_uuid(),
  roteiro_id uuid not null references public.roteiros_diarios(id),
  base_version integer not null,
  status public.proposal_status not null default 'rascunho',
  titulo text not null check (length(titulo) between 3 and 140),
  justificativa text,
  created_by uuid not null references public.perfis_usuarios(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.perfis_usuarios(id),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  decided_by uuid references public.perfis_usuarios(id),
  decided_at timestamptz,
  decision_note text,
  applied_at timestamptz,
  is_demo boolean not null default false,
  constraint proposal_decision_consistent
    check ((status in ('rejeitada','efetivada')) = (decided_by is not null and decided_at is not null)),
  constraint proposal_applied_consistent check ((status = 'efetivada') = (applied_at is not null))
);
create table if not exists public.route_change_proposal_items (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.route_change_proposals(id) on delete cascade,
  op text not null check (op in ('reordenar_parada','trocar_veiculo','trocar_motorista','alterar_janela')),
  stop_id uuid references public.route_stops(id),
  payload jsonb not null default '{}',
  position integer not null default 0
);
create table if not exists public.route_change_proposal_history (
  id bigint generated always as identity primary key,
  proposal_id uuid not null references public.route_change_proposals(id),
  at timestamptz not null default now(),
  actor_id uuid references public.perfis_usuarios(id),
  action text not null,
  from_status public.proposal_status,
  to_status public.proposal_status,
  snapshot jsonb
);

create or replace function private.deny_mutation() returns trigger language plpgsql as $$
begin raise exception 'append_only_table' using errcode = '42501'; end $$;
drop trigger if exists trg_history_append_only on public.route_change_proposal_history;
create trigger trg_history_append_only before update or delete on public.route_change_proposal_history
  for each row execute function private.deny_mutation();
drop trigger if exists trg_block_demo on public.route_change_proposals;
create trigger trg_block_demo before insert or update on public.route_change_proposals
  for each row execute function private.block_demo_in_production();

alter table public.route_change_proposals enable row level security;
alter table public.route_change_proposal_items enable row level security;
alter table public.route_change_proposal_history enable row level security;
revoke all on public.route_change_proposals, public.route_change_proposal_items,
  public.route_change_proposal_history from public, anon, authenticated;
grant select on public.route_change_proposals, public.route_change_proposal_items,
  public.route_change_proposal_history to authenticated;

create policy proposals_read on public.route_change_proposals for select to authenticated
  using (private.has_capability('editar_propostas') or private.has_capability('ver_auditoria'));
create policy proposal_items_read on public.route_change_proposal_items for select to authenticated
  using (private.has_capability('editar_propostas') or private.has_capability('ver_auditoria'));
create policy proposal_history_read on public.route_change_proposal_history for select to authenticated
  using (private.has_capability('editar_propostas') or private.has_capability('ver_auditoria'));

-- ---------- RPCs ----------
create or replace function public.create_route_change_proposal(
  p_roteiro_id uuid, p_titulo text, p_justificativa text, p_items jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_ver integer; v_id uuid; v_item jsonb; v_pos integer := 0;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select version into v_ver from public.roteiros_diarios where id = p_roteiro_id;
  if v_ver is null then raise exception 'route_not_found' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required' using errcode = '22023'; end if;
  insert into public.route_change_proposals (roteiro_id, base_version, titulo, justificativa, created_by, updated_by)
  values (p_roteiro_id, v_ver, p_titulo, p_justificativa, v_uid, v_uid) returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.route_change_proposal_items (proposal_id, op, stop_id, payload, position)
    values (v_id, v_item->>'op', nullif(v_item->>'stop_id', '')::uuid, coalesce(v_item->'payload', '{}'::jsonb), v_pos);
    v_pos := v_pos + 1;
  end loop;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, to_status, snapshot)
  values (v_id, v_uid, 'criada', 'rascunho', p_items);
  perform private.write_audit('proposal_created', 'route_change_proposals', v_id::text,
                              jsonb_build_object('roteiro_id', p_roteiro_id));
  return v_id;
end $$;

create or replace function public.update_route_change_proposal(
  p_id uuid, p_titulo text, p_justificativa text, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p public.route_change_proposals%rowtype; v_ver integer; v_item jsonb; v_pos integer := 0;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_p.status not in ('rascunho', 'desatualizada') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select version into v_ver from public.roteiros_diarios where id = v_p.roteiro_id;
  delete from public.route_change_proposal_items where proposal_id = p_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.route_change_proposal_items (proposal_id, op, stop_id, payload, position)
    values (p_id, v_item->>'op', nullif(v_item->>'stop_id', '')::uuid, coalesce(v_item->'payload', '{}'::jsonb), v_pos);
    v_pos := v_pos + 1;
  end loop;
  update public.route_change_proposals
     set titulo = p_titulo, justificativa = p_justificativa, base_version = v_ver,
         status = 'rascunho', updated_by = auth.uid(), updated_at = now()
   where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status, snapshot)
  values (p_id, auth.uid(), 'editada', v_p.status, 'rascunho', p_items);
end $$;

create or replace function public.submit_route_change_proposal(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_p public.route_change_proposals%rowtype; v_ver integer;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_p.status <> 'rascunho' then raise exception 'invalid_status' using errcode = '22023'; end if;
  select version into v_ver from public.roteiros_diarios where id = v_p.roteiro_id;
  if v_ver <> v_p.base_version then
    update public.route_change_proposals set status = 'desatualizada', updated_at = now() where id = p_id;
    insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
    values (p_id, auth.uid(), 'desatualizada', 'rascunho', 'desatualizada');
    return 'desatualizada';
  end if;
  update public.route_change_proposals set status = 'enviada', submitted_at = now(), updated_at = now() where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
  values (p_id, auth.uid(), 'enviada', 'rascunho', 'enviada');
  return 'enviada';
end $$;

create or replace function public.cancel_route_change_proposal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p public.route_change_proposals%rowtype;
begin
  if not private.has_capability('editar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found or v_p.status not in ('rascunho', 'enviada', 'desatualizada') then
    raise exception 'invalid_status' using errcode = '22023'; end if;
  update public.route_change_proposals set status = 'cancelada', updated_at = now() where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
  values (p_id, auth.uid(), 'cancelada', v_p.status, 'cancelada');
end $$;

-- DECISÃO FINAL: somente `aprovar_propostas` (distribuidor). Aprovar = validar versão + efetivar, atomicamente.
create or replace function public.decide_route_change_proposal(p_id uuid, p_decisao text, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_p public.route_change_proposals%rowtype;
        v_r public.roteiros_diarios%rowtype; v_item record;
begin
  if not private.has_capability('aprovar_propostas') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_decisao not in ('aprovar', 'rejeitar') then raise exception 'invalid_decision' using errcode = '22023'; end if;
  select * into v_p from public.route_change_proposals where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_p.status <> 'enviada' then raise exception 'invalid_status' using errcode = '22023'; end if;

  if p_decisao = 'rejeitar' then
    if p_nota is null or length(btrim(p_nota)) < 5 then raise exception 'note_required' using errcode = '22023'; end if;
    update public.route_change_proposals
       set status = 'rejeitada', decided_by = v_uid, decided_at = now(), decision_note = p_nota, updated_at = now()
     where id = p_id;
    insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
    values (p_id, v_uid, 'rejeitada', 'enviada', 'rejeitada');
    perform private.write_audit('proposal_rejected', 'route_change_proposals', p_id::text, '{}'::jsonb);
    return jsonb_build_object('status', 'rejeitada');
  end if;

  select * into v_r from public.roteiros_diarios where id = v_p.roteiro_id for update;
  if v_r.version <> v_p.base_version then
    update public.route_change_proposals set status = 'desatualizada', updated_at = now() where id = p_id;
    insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status)
    values (p_id, v_uid, 'desatualizada', 'enviada', 'desatualizada');
    return jsonb_build_object('status', 'desatualizada', 'server_version', v_r.version);
  end if;
  -- ADAPTAR nomes reais de operational_events (4.0): rota já iniciada não aceita efetivação.
  if exists (select 1 from public.operational_events e where e.route_id = v_r.id and e.event_type = 'start_route') then
    raise exception 'route_already_started' using errcode = '22023'; end if;

  -- Reordenação em duas fases (evita colisão de unicidade em ordem_parada).
  update public.route_stops s set ordem_parada = s.ordem_parada + 100000
   where s.roteiro_id = v_r.id and s.id in (select i.stop_id from public.route_change_proposal_items i
                                             where i.proposal_id = p_id and i.op = 'reordenar_parada');
  for v_item in select * from public.route_change_proposal_items where proposal_id = p_id order by position loop
    if v_item.op = 'reordenar_parada' then
      update public.route_stops set ordem_parada = (v_item.payload->>'ordem_parada')::integer
       where id = v_item.stop_id and roteiro_id = v_r.id;
      if not found then raise exception 'stop_not_in_route' using errcode = '22023'; end if;
    elsif v_item.op = 'trocar_veiculo' then
      update public.roteiros_diarios set veiculo_id = (v_item.payload->>'veiculo_id')::uuid where id = v_r.id;
    elsif v_item.op = 'trocar_motorista' then
      update public.roteiros_diarios set motorista_id = (v_item.payload->>'motorista_id')::uuid where id = v_r.id;
    elsif v_item.op = 'alterar_janela' then
      update public.roteiros_diarios set janela = v_item.payload->>'janela' where id = v_r.id;
    end if;
  end loop;
  update public.roteiros_diarios set version = version + 1 where id = v_r.id;
  update public.route_change_proposals
     set status = 'efetivada', decided_by = v_uid, decided_at = now(), applied_at = now(),
         decision_note = p_nota, updated_at = now()
   where id = p_id;
  insert into public.route_change_proposal_history (proposal_id, actor_id, action, from_status, to_status, snapshot)
  values (p_id, v_uid, 'efetivada', 'enviada', 'efetivada', jsonb_build_object('nova_versao', v_r.version + 1));
  perform private.write_audit('proposal_applied', 'route_change_proposals', p_id::text,
                              jsonb_build_object('roteiro_id', v_r.id, 'nova_versao', v_r.version + 1));
  return jsonb_build_object('status', 'efetivada', 'nova_versao', v_r.version + 1);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_route_change_proposal(uuid,text,text,jsonb)',
    'public.update_route_change_proposal(uuid,text,text,jsonb)',
    'public.submit_route_change_proposal(uuid)',
    'public.cancel_route_change_proposal(uuid)',
    'public.decide_route_change_proposal(uuid,text,text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
```

Regras que o teste (4.8) deve provar: `aux_distribuidor` recebe `42501` ao chamar `decide_route_change_proposal`; proposta com `base_version` defasada **não** altera a rota; `route_change_proposal_history` recusa `UPDATE/DELETE`; `INSERT/UPDATE` direto nas três tabelas é negado ao `authenticated`.

---

### Migration 06 — `20261202060000_sisplan_contingency.sql`

```sql
create table if not exists public.sisplan_contingency_state (
  id boolean primary key default true check (id),
  active boolean not null default false,
  reason text,
  activated_by uuid references public.perfis_usuarios(id),
  activated_at timestamptz,
  deactivated_by uuid references public.perfis_usuarios(id),
  deactivated_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.sisplan_contingency_state (id) values (true) on conflict do nothing;

create table if not exists public.sisplan_contingency_history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.perfis_usuarios(id),
  action text not null check (action in ('ativada', 'encerrada')),
  reason text
);
create table if not exists public.contingency_imports (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('OF', 'ENTIDADE')),
  file_name text not null,
  file_sha256 text not null,
  file_size_bytes integer not null check (file_size_bytes <= 5242880),
  template_version text not null,
  rows_total integer not null default 0,
  rows_valid integer not null default 0,
  rows_rejected integer not null default 0,
  status text not null default 'validado' check (status in ('validado', 'rejeitado', 'promovido', 'falhou')),
  errors_summary jsonb not null default '[]',
  imported_by uuid not null references public.perfis_usuarios(id),
  imported_at timestamptz not null default now(),
  promoted_by uuid references public.perfis_usuarios(id),
  promoted_at timestamptz,
  unique (source_type, file_sha256)
);
create table if not exists public.contingency_import_rows (
  import_id uuid not null references public.contingency_imports(id) on delete cascade,
  row_no integer not null,
  external_id text,
  normalized_data jsonb not null,
  row_hash text not null,
  errors jsonb not null default '[]',
  primary key (import_id, row_no)
);

alter table public.sisplan_contingency_state enable row level security;
alter table public.sisplan_contingency_history enable row level security;
alter table public.contingency_imports enable row level security;
alter table public.contingency_import_rows enable row level security;
revoke all on public.sisplan_contingency_state, public.sisplan_contingency_history,
  public.contingency_imports, public.contingency_import_rows from public, anon, authenticated;
grant select on public.sisplan_contingency_state to authenticated;     -- todos veem o STATUS (selo/banner)
grant select on public.sisplan_contingency_history, public.contingency_imports,
  public.contingency_import_rows to authenticated;                     -- detalhes só admin (policy)
grant select, insert, update on public.contingency_imports, public.contingency_import_rows to service_role;

create policy contingency_state_read on public.sisplan_contingency_state for select to authenticated using (true);
create policy contingency_history_read on public.sisplan_contingency_history for select to authenticated
  using (private.has_capability('admin_sistema'));
create policy contingency_imports_read on public.contingency_imports for select to authenticated
  using (private.has_capability('admin_sistema'));
create policy contingency_rows_read on public.contingency_import_rows for select to authenticated
  using (private.has_capability('admin_sistema'));

create or replace function public.set_contingency_state(p_active boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if not private.has_capability('admin_sistema') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_active and (p_reason is null or length(btrim(p_reason)) < 10) then
    raise exception 'reason_required' using errcode = '22023'; end if;
  update public.sisplan_contingency_state
     set active = p_active,
         reason = case when p_active then p_reason else reason end,
         activated_by = case when p_active then v_uid else activated_by end,
         activated_at = case when p_active then now() else activated_at end,
         deactivated_by = case when p_active then null else v_uid end,
         deactivated_at = case when p_active then null else now() end,
         updated_at = now()
   where id;
  insert into public.sisplan_contingency_history (actor_id, action, reason)
  values (v_uid, case when p_active then 'ativada' else 'encerrada' end, p_reason);
  perform private.write_audit(case when p_active then 'contingency_on' else 'contingency_off' end,
                              'sisplan_contingency_state', 'singleton', jsonb_build_object('reason', p_reason));
  return jsonb_build_object('active', p_active);
end $$;

-- Promove arquivo 100% válido para as tabelas operacionais com data_origin='contingencia'.
-- NUNCA sobrescreve linhas de origem 'sisplan_api' e NUNCA sobrescreve parâmetros locais (servicos, maquinas, calendario...).
create or replace function public.promote_contingency_import(p_import_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_imp public.contingency_imports%rowtype; v_n integer := 0;
begin
  if not private.has_capability('admin_sistema') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not (select active from public.sisplan_contingency_state where id) then
    raise exception 'contingency_not_active' using errcode = '22023'; end if;
  select * into v_imp from public.contingency_imports where id = p_import_id for update;
  if not found or v_imp.status <> 'validado' or v_imp.rows_rejected > 0 then
    raise exception 'import_not_promotable' using errcode = '22023'; end if;

  if v_imp.source_type = 'ENTIDADE' then
    -- ADAPTAR tipos reais (servicos text[] ou jsonb) conforme a 4.0.
    insert into public.entidades_terceiras
      (sisplan_entity_id, razao_social, cnpj, cidade, uf, rota_macro, mei, servicos, colaboradores,
       ativo, data_origin, source_updated_at, source_hash)
    select r.external_id, r.normalized_data->>'razao_social', nullif(r.normalized_data->>'cnpj', ''),
           r.normalized_data->>'cidade', r.normalized_data->>'uf', nullif(r.normalized_data->>'rota_macro', ''),
           coalesce((r.normalized_data->>'mei')::boolean, false),
           coalesce(array(select jsonb_array_elements_text(coalesce(r.normalized_data->'servicos', '[]'::jsonb))), '{}'),
           nullif(r.normalized_data->>'colaboradores', '')::integer,
           true, 'contingencia', now(), r.row_hash
      from public.contingency_import_rows r where r.import_id = p_import_id
    on conflict (data_origin, sisplan_entity_id) do update
       set razao_social = excluded.razao_social, cnpj = excluded.cnpj, cidade = excluded.cidade, uf = excluded.uf,
           source_updated_at = excluded.source_updated_at, source_hash = excluded.source_hash;
  else
    if exists (select 1 from public.contingency_import_rows r
                where r.import_id = p_import_id
                  and not exists (select 1 from public.entidades_terceiras e
                                   where e.sisplan_entity_id = r.normalized_data->>'entidade')) then
      raise exception 'entity_reference_missing' using errcode = '22023'; end if;
    insert into public.ordens_fabricacao
      (sisplan_record_id, numero_of, referencia_produto, servico, entidade_id, quantidade_pecas,
       prazo_entrega, status_of, data_origin, source_updated_at, source_hash)
    select r.external_id, r.normalized_data->>'numero_of', r.normalized_data->>'referencia_produto',
           r.normalized_data->>'servico',
           (select e.id from public.entidades_terceiras e where e.sisplan_entity_id = r.normalized_data->>'entidade'
             order by (e.data_origin = 'sisplan_api') desc limit 1),
           (r.normalized_data->>'quantidade_pecas')::integer,
           nullif(r.normalized_data->>'prazo_entrega', '')::date,
           coalesce(nullif(r.normalized_data->>'status_of', ''), 'pendente'),
           'contingencia', now(), r.row_hash
      from public.contingency_import_rows r where r.import_id = p_import_id
    on conflict (data_origin, sisplan_record_id) do update
       set numero_of = excluded.numero_of, referencia_produto = excluded.referencia_produto,
           servico = excluded.servico, entidade_id = excluded.entidade_id,
           quantidade_pecas = excluded.quantidade_pecas, prazo_entrega = excluded.prazo_entrega,
           status_of = excluded.status_of, source_updated_at = excluded.source_updated_at,
           source_hash = excluded.source_hash;
  end if;
  get diagnostics v_n = row_count;
  update public.contingency_imports set status = 'promovido', promoted_by = auth.uid(), promoted_at = now()
   where id = p_import_id;
  perform private.write_audit('contingency_import_promoted', 'contingency_imports', p_import_id::text,
                              jsonb_build_object('rows', v_n, 'source_type', v_imp.source_type));
  return jsonb_build_object('status', 'promovido', 'rows', v_n);
end $$;

-- Reconciliação contingência × API (visível só ao admin). Nada é mesclado automaticamente.
create or replace view public.vw_contingency_reconciliation with (security_invoker = true) as
select * from (
  select 'OF'::text as tipo, coalesce(a.sisplan_record_id, c.sisplan_record_id) as external_id,
         a.id is not null as na_api, c.id is not null as na_contingencia,
         (a.source_hash is distinct from c.source_hash) as conteudo_a_verificar
    from (select * from public.ordens_fabricacao where data_origin = 'sisplan_api') a
    full join (select * from public.ordens_fabricacao where data_origin = 'contingencia') c
      on a.sisplan_record_id = c.sisplan_record_id
  union all
  select 'ENTIDADE', coalesce(a.sisplan_entity_id, c.sisplan_entity_id),
         a.id is not null, c.id is not null, (a.source_hash is distinct from c.source_hash)
    from (select * from public.entidades_terceiras where data_origin = 'sisplan_api') a
    full join (select * from public.entidades_terceiras where data_origin = 'contingencia') c
      on a.sisplan_entity_id = c.sisplan_entity_id
) x where private.has_capability('admin_sistema');

revoke all on function public.set_contingency_state(boolean, text), public.promote_contingency_import(uuid)
  from public, anon;
grant execute on function public.set_contingency_state(boolean, text), public.promote_contingency_import(uuid)
  to authenticated;
revoke all on public.vw_contingency_reconciliation from public, anon;
grant select on public.vw_contingency_reconciliation to authenticated;
```

---

### Migration 07 — `20261202070000_poc_fms_tms_mps_tables.sql`

Tabelas de suporte aos gráficos/tabelas do questionário e aos 4 painéis de sucesso. Todas com RLS, sem `DELETE` para o cliente, e `is_demo` protegido pelo trigger da migration 02.

```sql
-- Veículos: capacidade é DADO CADASTRAL (não converter lote em peso/volume sem regra validada).
alter table public.veiculos
  add column if not exists tipo text,
  add column if not exists reserva boolean not null default false,
  add column if not exists capacidade_m3 numeric(6,2),
  add column if not exists capacidade_kg numeric(8,2),
  add column if not exists lotes_inverno integer,
  add column if not exists lotes_verao integer,
  add column if not exists pecas_inverno integer,
  add column if not exists pecas_verao integer;

create table if not exists public.operational_parameters (
  chave text primary key,
  valor jsonb not null,
  updated_by uuid references public.perfis_usuarios(id),
  updated_at timestamptz not null default now()
);
-- Somente o que a Texfan informou. Temporada (inverno/verão) é escolhida pelo distribuidor: chave 'temporada' {"atual":"inverno"}.
insert into public.operational_parameters (chave, valor) values
  ('raio_km', '200'::jsonb),
  ('janelas_liberacao', '{"litoral_gaspar_blumenau":["07:00","13:00"],"alto_vale":["15:00"],"alto_vale_saida":"05:00"}'::jsonb)
on conflict (chave) do nothing;

create table if not exists public.plan_changes (            -- MPS-G2
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  of_id uuid references public.ordens_fabricacao(id),
  change_type text not null check (change_type in ('reprogramacao','cancelamento','inclusao','prioridade','quantidade')),
  causa text not null check (causa in ('falha_mrp','atraso_material','prioridade','outros')),
  detalhe text,
  registered_by uuid references public.perfis_usuarios(id) default auth.uid(),
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create table if not exists public.planning_time_logs (       -- S1
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  user_id uuid not null default auth.uid() references public.perfis_usuarios(id),
  minutes integer not null check (minutes between 1 and 1440),
  activity text not null check (activity in ('replanejamento','programacao')),
  note text,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false
);
create table if not exists public.route_metrics (            -- TMS-G2 / FMS / S2 (desnormalizada de propósito)
  roteiro_id uuid primary key references public.roteiros_diarios(id),
  data_roteiro date not null,
  veiculo_id uuid references public.veiculos(id),
  motorista_id uuid references public.perfis_usuarios(id),
  km_planejado numeric(8,1),
  km_real numeric(8,1),
  coletas integer not null default 0,
  entregas integer not null default 0,
  aderencia_pct numeric(5,2) check (aderencia_pct between 0 and 100),
  saida_real timestamptz,
  retorno_real timestamptz,
  is_demo boolean not null default false
);
create table if not exists public.fuel_logs (                -- FMS (ERP quando houver contrato; até lá: contingência/demo)
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references public.veiculos(id),
  fuel_date date not null,
  odometro_km numeric(10,1),
  litros numeric(8,2) not null check (litros > 0),
  valor_total numeric(10,2) not null check (valor_total >= 0),
  is_demo boolean not null default false
);
create table if not exists public.vehicle_costs (            -- folha SEMPRE rateada por veículo/mês (nunca por pessoa)
  id uuid primary key default gen_random_uuid(),
  veiculo_id uuid not null references public.veiculos(id),
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  categoria text not null check (categoria in ('manutencao','folha_rateada','outros')),
  valor numeric(12,2) not null check (valor >= 0),
  descricao text,
  is_demo boolean not null default false,
  unique (veiculo_id, competencia, categoria)
);
create table if not exists public.capacity_allocations (     -- S3 (fill rate) e VMI-G1
  id uuid primary key default gen_random_uuid(),
  of_id uuid not null references public.ordens_fabricacao(id),
  slot_id uuid not null references public.capacity_slots(id),
  pecas integer not null check (pecas > 0),
  allocated_at timestamptz not null default now(),
  within_capacity boolean not null default false,
  is_demo boolean not null default false
);
create or replace function private.set_allocation_within_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_eff integer; v_used integer;
begin
  select effective_pcs into v_eff from public.capacity_slots where id = new.slot_id;
  select coalesce(sum(pecas), 0) into v_used from public.capacity_allocations where slot_id = new.slot_id;
  new.within_capacity := v_eff is not null and (v_used + new.pecas) <= v_eff;
  return new;
end $$;
drop trigger if exists trg_allocation_within on public.capacity_allocations;
create trigger trg_allocation_within before insert on public.capacity_allocations
  for each row execute function private.set_allocation_within_capacity();

create table if not exists public.poc_targets (
  indicator text primary key,
  comparator text not null check (comparator in ('>=', '<')),
  target_value numeric not null,
  unit text not null,
  descricao text not null
);
-- METAS FIXAS DO QUESTIONÁRIO — não alterar (R3).
insert into public.poc_targets (indicator, comparator, target_value, unit, descricao) values
  ('S1_HORAS_PLANEJAMENTO_SEMANA', '>=', 50,  '% redução', 'Redução do tempo de replanejamento do PCP (150 OFs/semana)'),
  ('S2_KM_POR_PARADA',             '>=', 12,  '% redução', 'Redução da distância total percorrida nas rotas de até 200 km'),
  ('S3_FILL_RATE',                 '>=', 95,  '%',         'OFs alocadas dentro da capacidade efetiva do terceiro'),
  ('S4_COBERTURA_CUSTO_KM',        '>=', 100, '%',         'Frota (4 veículos) com custo/km calculado'),
  ('S4_ADOCAO_APP',                '>=', 90,  '%',         'Adoção do app pelos 3 motoristas'),
  ('S4_TEMPO_REGISTRO_S',          '<',  30,  's',         'Tempo de registro de coleta/entrega')
on conflict (indicator) do nothing;

create table if not exists public.poc_baselines (            -- linha de base: ANTES de afirmar qualquer redução
  id uuid primary key default gen_random_uuid(),
  indicator text not null references public.poc_targets(indicator),
  baseline_value numeric not null check (baseline_value > 0),
  unit text not null,
  periodo_inicio date not null,
  periodo_fim date not null check (periodo_fim >= periodo_inicio),
  source text not null,
  note text,
  registered_by uuid references public.perfis_usuarios(id) default auth.uid(),
  registered_at timestamptz not null default now(),
  is_demo boolean not null default false
);

do $$
declare t text;
begin
  foreach t in array array['plan_changes','planning_time_logs','route_metrics','fuel_logs','vehicle_costs',
                           'capacity_allocations','poc_baselines'] loop
    execute format('drop trigger if exists trg_block_demo on public.%I', t);
    execute format('create trigger trg_block_demo before insert or update on public.%I
                    for each row execute function private.block_demo_in_production()', t);
  end loop;
  foreach t in array array['operational_parameters','plan_changes','planning_time_logs','route_metrics','fuel_logs',
                           'vehicle_costs','capacity_allocations','poc_targets','poc_baselines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);   -- seed e jobs server-side
  end loop;
end $$;

-- Leitura por escopo
create policy params_read on public.operational_parameters for select to authenticated using (true);
create policy plan_changes_read on public.plan_changes for select to authenticated
  using (private.has_any_scope(array['mps_full','gestao']));
create policy planning_logs_read on public.planning_time_logs for select to authenticated
  using (private.has_capability('ver_auditoria') or user_id = auth.uid());
create policy route_metrics_read on public.route_metrics for select to authenticated
  using (private.has_any_scope(array['fms','tms_full','gestao']) or private.can_read_route(roteiro_id));
create policy fuel_logs_read on public.fuel_logs for select to authenticated using (private.has_any_scope(array['fms','gestao']));
create policy vehicle_costs_read on public.vehicle_costs for select to authenticated using (private.has_any_scope(array['fms','gestao']));
create policy allocations_read on public.capacity_allocations for select to authenticated
  using (private.has_any_scope(array['vmi_full','mps_full','gestao']));
create policy poc_targets_read on public.poc_targets for select to authenticated using (private.has_any_scope(array['roi','gestao']));
create policy poc_baselines_read on public.poc_baselines for select to authenticated using (private.has_any_scope(array['roi','gestao']));

-- Escrita (direta, sem DELETE): planejamento = admin/distribuidor/auxiliar; baseline e parâmetros = admin/distribuidor.
grant insert, update on public.plan_changes, public.planning_time_logs, public.fuel_logs, public.vehicle_costs to authenticated;
create policy plan_changes_write on public.plan_changes for all to authenticated
  using (private.has_capability('editar_planejamento')) with check (private.has_capability('editar_planejamento'));
create policy planning_logs_write on public.planning_time_logs for all to authenticated
  using (private.has_capability('editar_planejamento') and user_id = auth.uid())
  with check (private.has_capability('editar_planejamento') and user_id = auth.uid());
create policy fuel_logs_write on public.fuel_logs for all to authenticated
  using (private.has_capability('editar_planejamento')) with check (private.has_capability('editar_planejamento'));
create policy vehicle_costs_write on public.vehicle_costs for all to authenticated
  using (private.has_capability('editar_planejamento')) with check (private.has_capability('editar_planejamento'));
grant insert, update on public.poc_baselines, public.operational_parameters to authenticated;
create policy poc_baselines_write on public.poc_baselines for all to authenticated
  using (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'))
  with check (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'));
create policy params_write on public.operational_parameters for all to authenticated
  using (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'))
  with check (private.has_capability('admin_sistema') or private.has_capability('aprovar_propostas'));
```

---

### Migration 08 — `20261202080000_field_events_offline.sql`

Eventos de **rota** (`start_route`, sem `stop_id`) × **parada** (os demais, com `stop_id`), idempotência, versão, dispositivo e conflito.

```sql
-- ADAPTAR nomes reais (4.0): aqui operational_events usa event_type, payload, actor_id.
alter table public.operational_events
  add column if not exists client_event_id uuid,
  add column if not exists device_id uuid,
  add column if not exists route_id uuid references public.roteiros_diarios(id),
  add column if not exists base_version integer,
  add column if not exists occurred_at timestamptz,
  add column if not exists received_at timestamptz not null default now(),
  add column if not exists ui_elapsed_ms integer check (ui_elapsed_ms is null or ui_elapsed_ms between 0 and 3600000),
  add column if not exists sync_status text not null default 'confirmed' check (sync_status in ('confirmed', 'conflict'));
alter table public.operational_events alter column stop_id drop not null;

do $$
declare r record;
begin   -- remove CHECKs antigos sobre event_type (conjunto aprovado muda: entra start_route)
  for r in select conname from pg_constraint
            where conrelid = 'public.operational_events'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%event_type%'
  loop execute format('alter table public.operational_events drop constraint %I', r.conname); end loop;
end $$;
alter table public.operational_events
  add constraint operational_events_type_chk check (event_type in
    ('start_route','arrived','checkin','checkout','collected','delivered','exception','inspected')),
  add constraint operational_events_shape_chk check (
    (event_type = 'start_route' and stop_id is null) or (event_type <> 'start_route' and stop_id is not null));
create unique index if not exists operational_events_client_event_uq
  on public.operational_events (client_event_id) where client_event_id is not null;

-- Dispositivo: UUID aleatório gerado no aparelho. Sem fingerprint, sem IMEI, sem dado pessoal.
create table if not exists public.device_registrations (
  device_id uuid primary key,
  user_id uuid not null references public.perfis_usuarios(id),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  app_version text
);
alter table public.device_registrations enable row level security;
revoke all on public.device_registrations from public, anon, authenticated;
grant select on public.device_registrations to authenticated;
create policy device_read on public.device_registrations for select to authenticated
  using (user_id = auth.uid() or private.has_capability('ver_auditoria'));

-- Contrato de retorno: jsonb {http, code, ...}. O endpoint traduz `http` em status HTTP.
-- Compare com a função atual (4.0). Remova a assinatura antiga com DROP FUNCTION após conferir
-- e PRESERVE a lógica que atualiza route_stops/movements (marcada abaixo).
create or replace function public.record_field_event(
  p_client_event_id uuid, p_device_id uuid, p_event_type text, p_route_id uuid, p_stop_id uuid,
  p_payload jsonb, p_occurred_at timestamptz, p_base_version integer, p_ui_elapsed_ms integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_papel text; v_escopos text[]; v_route public.roteiros_diarios%rowtype;
        v_prev public.operational_events%rowtype; v_status text := 'confirmed'; v_id uuid; v_own boolean;
begin
  if v_uid is null then return jsonb_build_object('http', 401, 'code', 'unauthenticated'); end if;
  select papel::text, escopos into v_papel, v_escopos from public.perfis_usuarios where id = v_uid and ativo is true;
  if v_papel is null then return jsonb_build_object('http', 403, 'code', 'profile_inactive'); end if;

  if p_client_event_id is null or p_device_id is null or p_occurred_at is null or p_route_id is null then
    return jsonb_build_object('http', 422, 'code', 'missing_fields'); end if;
  if p_event_type is null or p_event_type not in
     ('start_route','arrived','checkin','checkout','collected','delivered','exception','inspected') then
    return jsonb_build_object('http', 422, 'code', 'invalid_event_type'); end if;
  if p_event_type = 'start_route' and p_stop_id is not null then
    return jsonb_build_object('http', 422, 'code', 'stop_not_allowed'); end if;
  if p_event_type <> 'start_route' and p_stop_id is null then
    return jsonb_build_object('http', 422, 'code', 'stop_required'); end if;
  if p_occurred_at > now() + interval '5 minutes' then
    return jsonb_build_object('http', 422, 'code', 'occurred_in_future'); end if;

  select * into v_prev from public.operational_events where client_event_id = p_client_event_id;
  if found then                                   -- idempotência: reenvio nunca duplica
    if v_prev.actor_id is distinct from v_uid then
      return jsonb_build_object('http', 403, 'code', 'event_owner_mismatch'); end if;
    return jsonb_build_object('http', 200, 'code', 'duplicate', 'event_id', v_prev.id, 'sync_status', v_prev.sync_status);
  end if;

  select * into v_route from public.roteiros_diarios where id = p_route_id;
  if not found then return jsonb_build_object('http', 422, 'code', 'route_invalid'); end if;
  if p_stop_id is not null and not exists
     (select 1 from public.route_stops s where s.id = p_stop_id and s.roteiro_id = p_route_id) then
    return jsonb_build_object('http', 422, 'code', 'stop_not_in_route'); end if;

  v_own := (v_papel = 'motorista' and v_route.motorista_id = v_uid);
  if not v_own then   -- fora da própria rota: só inspeção
    if not ((v_papel = 'inspetora' or 'inspecao_global' = any (v_escopos))
            and p_event_type in ('inspected', 'exception')) then
      return jsonb_build_object('http', 403, 'code', 'not_allowed_for_role'); end if;
  end if;

  if p_base_version is not null and p_base_version < v_route.version then v_status := 'conflict'; end if;

  begin
    insert into public.operational_events
      (client_event_id, device_id, route_id, stop_id, event_type, payload, occurred_at,
       base_version, ui_elapsed_ms, sync_status, actor_id)
    values (p_client_event_id, p_device_id, p_route_id, p_stop_id, p_event_type, coalesce(p_payload, '{}'::jsonb),
            p_occurred_at, p_base_version, p_ui_elapsed_ms, v_status, v_uid)
    returning id into v_id;
  exception when unique_violation then          -- corrida entre dois reenvios simultâneos
    select * into v_prev from public.operational_events where client_event_id = p_client_event_id;
    return jsonb_build_object('http', 200, 'code', 'duplicate', 'event_id', v_prev.id, 'sync_status', v_prev.sync_status);
  end;

  insert into public.device_registrations (device_id, user_id) values (p_device_id, v_uid)
  on conflict (device_id) do update set last_seen_at = now();

  if v_status = 'conflict' then   -- fato registrado, NÃO aplicado ao estado da parada; a fila do aparelho mantém para revisão
    return jsonb_build_object('http', 409, 'code', 'conflict', 'event_id', v_id, 'server_version', v_route.version);
  end if;

  -- >>> PRESERVAR AQUI a lógica atual de record_field_event que atualiza route_stops.status / movements
  -- >>> (copiar de pg_get_functiondef da 4.0). start_route: marcar a rota como iniciada.

  return jsonb_build_object('http', 200, 'code', 'confirmed', 'event_id', v_id);
end $$;
revoke all on function public.record_field_event(uuid, uuid, text, uuid, uuid, jsonb, timestamptz, integer, integer) from public, anon;
grant execute on function public.record_field_event(uuid, uuid, text, uuid, uuid, jsonb, timestamptz, integer, integer) to authenticated;
```

---

### Migration 09 — `20261202090000_views_rpc_filters.sql`

Views (`security_invoker`), RPCs de leitura com guarda explícita, filtro de cidade correto, contrato cidade ≠ pessoa e minimização de CNPJ/endereço.

```sql
-- (a) Cidade nunca pode ser nome de pessoa.
create or replace function private.guard_cidade_not_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cidade is not null and exists (select 1 from public.perfis_usuarios p
                                         where lower(btrim(p.nome)) = lower(btrim(new.cidade))) then
    raise exception 'cidade_must_not_be_a_person_name' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists trg_cidade_not_person on public.entidades_terceiras;
create trigger trg_cidade_not_person before insert or update of cidade on public.entidades_terceiras
  for each row execute function private.guard_cidade_not_person();
-- Diagnóstico de dados já contaminados (rodar em homologação; corrigir na origem, não mascarar):
--   select id, cidade from public.entidades_terceiras
--    where lower(btrim(cidade)) in (select lower(btrim(nome)) from public.perfis_usuarios);

-- (b) Minimização (LGPD): CNPJ/endereço de MEI fora do SELECT geral; saem por RPC com capacidade.
-- ADAPTAR a lista às colunas reais (4.0). Nenhuma consulta existente deve usar select('*').
revoke select on public.entidades_terceiras from authenticated;
grant select (id, sisplan_entity_id, razao_social, cidade, uf, rota_macro, mei, servicos, maquinas, colaboradores,
              especialidades, restricoes, calendario, ativo, latitude, longitude, data_origin, source_updated_at)
  on public.entidades_terceiras to authenticated;

-- (c) Leitura por escopo (políticas ADITIVAS; as existentes permanecem e são OR).
create policy ofs_read_by_scope on public.ordens_fabricacao for select to authenticated
  using (private.has_any_scope(array['mps_t1','mps_full','vmi_t1','vmi_full','gestao']));
create policy entidades_read_by_scope on public.entidades_terceiras for select to authenticated
  using (private.has_any_scope(array['mps_t1','mps_full','vmi_t1','vmi_full','tms_full','gestao']));
create policy capacity_read_by_scope on public.capacity_slots for select to authenticated
  using (private.has_any_scope(array['vmi_full','mps_full','gestao']));

-- (d) Views dos gráficos/tabelas. Origem sempre exposta; API prevalece sobre contingência no mesmo identificador.
create or replace view public.vw_cidades_operacao with (security_invoker = true) as
select distinct btrim(cidade) as cidade from public.entidades_terceiras
 where ativo is true and cidade is not null and btrim(cidade) <> '';

create or replace view public.vw_mps_rastreabilidade with (security_invoker = true) as   -- MPS-T1
select distinct on (coalesce(o.sisplan_record_id, o.id::text))
       o.id as of_id, o.numero_of, e.razao_social as entidade, e.cidade, o.quantidade_pecas,
       o.prazo_entrega, o.status_of, o.data_origin
  from public.ordens_fabricacao o left join public.entidades_terceiras e on e.id = o.entidade_id
 order by coalesce(o.sisplan_record_id, o.id::text), (o.data_origin <> 'sisplan_api'), o.data_origin;

create or replace view public.vw_mps_gantt with (security_invoker = true) as             -- MPS-G1
select o.id as of_id, o.numero_of, e.id as celula_id, e.razao_social as celula, e.rota_macro,
       o.data_inicio_programada, o.data_fim_programada, o.prazo_entrega, o.status_of,
       o.quantidade_pecas, o.data_origin
  from public.ordens_fabricacao o join public.entidades_terceiras e on e.id = o.entidade_id;

create or replace view public.vw_mps_variacao_plano with (security_invoker = true) as    -- MPS-G2
select plan_date, causa, count(*)::integer as ofs_alteradas
  from public.plan_changes group by plan_date, causa;

create or replace view public.vw_mps_disponibilidade_pos_corte with (security_invoker = true) as
select c.effective_date, c.turno, c.servico, e.id as entidade_id, e.razao_social as entidade,
       c.effective_pcs, c.committed_pcs, greatest(c.effective_pcs - c.committed_pcs, 0) as disponivel_pcs, c.data_origin
  from public.capacity_slots c join public.entidades_terceiras e on e.id = c.entidade_id
 where c.effective_date >= current_date;

create or replace view public.vw_vmi_matriz_capacidade with (security_invoker = true) as  -- VMI-G1 (próximos 7 dias)
select e.id as entidade_id, e.razao_social, e.rota_macro,
       sum(c.nominal_pcs)::integer as nominal_pcs, sum(c.effective_pcs)::integer as efetiva_pcs,
       sum(c.committed_pcs)::integer as comprometida_pcs,
       (select count(distinct a.of_id) from public.capacity_allocations a
          join public.capacity_slots s on s.id = a.slot_id
         where s.entidade_id = e.id and s.effective_date between current_date and current_date + 6)::integer as ofs_comprometidas,
       round(100.0 * sum(c.effective_pcs) / nullif(sum(c.nominal_pcs), 0), 1) as efetividade_pct,
       round(100.0 * sum(c.committed_pcs) / nullif(sum(c.effective_pcs), 0), 1) as carga_pct,
       case when 100.0 * sum(c.committed_pcs) / nullif(sum(c.effective_pcs), 0) >= 90 then 'sobrecarregado'
            when 100.0 * sum(c.committed_pcs) / nullif(sum(c.effective_pcs), 0) <= 50 then 'ociosidade'
            else 'equilibrado' end as situacao
  from public.entidades_terceiras e join public.capacity_slots c on c.entidade_id = e.id
 where c.effective_date between current_date and current_date + 6
 group by e.id, e.razao_social, e.rota_macro;

-- VMI-G2. Formato do calendário (contrato interno do app):
-- {"indisponibilidades":[{"inicio":"2026-12-24","fim":"2027-01-03","motivo":"recesso"}]}
create or replace view public.vw_vmi_heatmap_disponibilidade with (security_invoker = true) as
select e.id as entidade_id, e.razao_social, e.rota_macro, d::date as dia,
       coalesce(sum(greatest(c.effective_pcs - c.committed_pcs, 0)), 0)::integer as disponivel_pcs,
       exists (select 1 from jsonb_array_elements(coalesce(e.calendario->'indisponibilidades', '[]'::jsonb)) i
                where d::date between (i->>'inicio')::date and (i->>'fim')::date) as indisponivel
  from public.entidades_terceiras e
 cross join generate_series(current_date, current_date + 13, interval '1 day') d
  left join public.capacity_slots c on c.entidade_id = e.id and c.effective_date = d::date
 where e.ativo is true
 group by e.id, e.razao_social, e.rota_macro, e.calendario, d;

create or replace view public.vw_vmi_producao_terceirizada with (security_invoker = true) as   -- VMI-T1 / aba Produção (sem CNPJ)
select r.of_id, r.numero_of, r.entidade, r.cidade, o.servico, r.quantidade_pecas, r.prazo_entrega, r.status_of, r.data_origin
  from public.vw_mps_rastreabilidade r join public.ordens_fabricacao o on o.id = r.of_id;

create or replace view public.vw_tms_densidade with (security_invoker = true) as          -- TMS-G1
select e.id as entidade_id, e.razao_social, e.cidade, e.rota_macro, e.latitude, e.longitude,
       count(m.id) filter (where m.tipo = 'coleta')::integer as coletas,
       count(m.id) filter (where m.tipo = 'entrega')::integer as entregas
  from public.entidades_terceiras e
  join public.route_stops s on s.entidade_id = e.id
  join public.roteiros_diarios r on r.id = s.roteiro_id and r.data_roteiro >= current_date - 30
  left join public.movements m on m.stop_id = s.id
 where e.latitude is not null and e.longitude is not null
 group by e.id, e.razao_social, e.cidade, e.rota_macro, e.latitude, e.longitude;

create or replace view public.vw_tms_ocupacao_carga with (security_invoker = true) as     -- TMS-G2
select r.id as roteiro_id, r.data_roteiro, r.janela, v.placa, v.modelo, tp.temporada,
       case tp.temporada when 'inverno' then v.pecas_inverno when 'verao' then v.pecas_verao end as capacidade_pecas,
       coalesce(sum(m.quantidade_pecas) filter (where m.tipo = 'coleta'), 0)::integer as pecas_coleta,
       coalesce(sum(m.quantidade_pecas) filter (where m.tipo = 'entrega'), 0)::integer as pecas_entrega
  from public.roteiros_diarios r
  join public.veiculos v on v.id = r.veiculo_id
  left join public.route_stops s on s.roteiro_id = r.id
  left join public.movements m on m.stop_id = s.id
  left join (select valor->>'atual' as temporada from public.operational_parameters where chave = 'temporada') tp on true
 group by r.id, r.data_roteiro, r.janela, v.placa, v.modelo, tp.temporada, v.pecas_inverno, v.pecas_verao;

create or replace view public.vw_fms_custo_veiculo with (security_invoker = true) as      -- FMS-G1
with chaves as (
  select veiculo_id, date_trunc('month', fuel_date)::date as competencia from public.fuel_logs
  union select veiculo_id, competencia from public.vehicle_costs
  union select veiculo_id, date_trunc('month', data_roteiro)::date from public.route_metrics where veiculo_id is not null),
comb as (select veiculo_id, date_trunc('month', fuel_date)::date as competencia, sum(valor_total) as valor, sum(litros) as litros
           from public.fuel_logs group by 1, 2),
oc as (select veiculo_id, competencia,
              sum(valor) filter (where categoria = 'manutencao') as manutencao,
              sum(valor) filter (where categoria = 'folha_rateada') as folha_rateada,
              sum(valor) filter (where categoria = 'outros') as outros
         from public.vehicle_costs group by 1, 2),
km as (select veiculo_id, date_trunc('month', data_roteiro)::date as competencia, sum(km_real) as km_real
         from public.route_metrics where veiculo_id is not null group by 1, 2)
select v.id as veiculo_id, v.placa, v.modelo, k.competencia,
       coalesce(c.valor, 0) as combustivel, coalesce(o.manutencao, 0) as manutencao,
       coalesce(o.folha_rateada, 0) as folha_rateada, coalesce(o.outros, 0) as outros,
       coalesce(c.valor, 0) + coalesce(o.manutencao, 0) + coalesce(o.folha_rateada, 0) + coalesce(o.outros, 0) as custo_total,
       coalesce(m.km_real, 0) as km_real,
       round((coalesce(c.valor, 0) + coalesce(o.manutencao, 0) + coalesce(o.folha_rateada, 0) + coalesce(o.outros, 0))
             / nullif(m.km_real, 0), 2) as custo_por_km
  from chaves k join public.veiculos v on v.id = k.veiculo_id
  left join comb c on c.veiculo_id = k.veiculo_id and c.competencia = k.competencia
  left join oc o on o.veiculo_id = k.veiculo_id and o.competencia = k.competencia
  left join km m on m.veiculo_id = k.veiculo_id and m.competencia = k.competencia;

create or replace view public.vw_fms_produtividade_km with (security_invoker = true) as   -- FMS-G2
select date_trunc('month', data_roteiro)::date as competencia, veiculo_id,
       sum(km_real) as km_real, sum(entregas)::integer as entregas, sum(coletas)::integer as coletas
  from public.route_metrics where veiculo_id is not null group by 1, 2;

grant select on public.vw_cidades_operacao, public.vw_mps_rastreabilidade, public.vw_mps_gantt,
  public.vw_mps_variacao_plano, public.vw_mps_disponibilidade_pos_corte, public.vw_vmi_matriz_capacidade,
  public.vw_vmi_heatmap_disponibilidade, public.vw_vmi_producao_terceirizada, public.vw_tms_densidade,
  public.vw_tms_ocupacao_carga, public.vw_fms_custo_veiculo, public.vw_fms_produtividade_km to authenticated;

-- (e) RPCs de leitura com guarda explícita (SECURITY DEFINER só onde há dado pessoal/nomes).

-- Kanban + roteiro diário. Filtros ANTES do limite. total_rows revela truncamento.
create or replace function public.rpc_kanban_routes(
  p_date date, p_driver uuid default null, p_city text default null,
  p_limit integer default 200, p_offset integer default 0)
returns table (roteiro_id uuid, data_roteiro date, janela text, rota_macro text, veiculo_modelo text, placa text,
               motorista_id uuid, motorista_nome text, motorista_papel text,
               stop_id uuid, ordem_parada integer, stop_status text,
               entidade_id uuid, terceiro text, cidade text, rota_sugerida text,
               movimento_tipo text, movimento_pecas integer, numero_of text, referencia_produto text,
               data_origin public.data_origin, total_rows bigint)
language sql stable security definer set search_path = '' as $$
  select r.id, r.data_roteiro, r.janela, r.rota_macro, v.modelo, v.placa,
         pr.id, pr.nome, pr.papel::text,
         s.id, s.ordem_parada, s.status,
         e.id, e.razao_social, e.cidade, coalesce(r.rota_macro, e.rota_macro),
         m.tipo, m.quantidade_pecas, o.numero_of, o.referencia_produto, o.data_origin,
         count(*) over ()
    from public.roteiros_diarios r
    left join public.veiculos v on v.id = r.veiculo_id
    left join public.perfis_usuarios pr on pr.id = r.motorista_id
    join public.route_stops s on s.roteiro_id = r.id
    left join public.entidades_terceiras e on e.id = s.entidade_id
    left join public.movements m on m.stop_id = s.id
    left join public.ordens_fabricacao o on o.id = m.of_id
   where r.data_roteiro = p_date
     and private.can_read_route(r.id)
     and (p_driver is null or r.motorista_id = p_driver)
     and (p_city is null or e.cidade = p_city)
   order by r.janela, r.id, s.ordem_parada
   limit least(coalesce(p_limit, 200), 500) offset greatest(coalesce(p_offset, 0), 0)
$$;

create or replace function public.rpc_equipe_campo() returns table (id uuid, nome text, papel text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.papel::text from public.perfis_usuarios p
   where p.ativo is true and p.papel::text in ('motorista', 'inspetora')
     and private.has_any_scope(array['tms_t1', 'tms_full', 'fms', 'gestao'])
   order by p.nome
$$;

create or replace function public.rpc_terceiros_cadastro()   -- VMI-T1 / aba Cadastro (CNPJ/endereço só para quem edita)
returns table (id uuid, sisplan_entity_id text, razao_social text, cnpj text, endereco text, cidade text, uf text,
               mei boolean, colaboradores integer, ativo boolean, data_origin public.data_origin)
language sql stable security definer set search_path = '' as $$
  select e.id, e.sisplan_entity_id, e.razao_social, e.cnpj, e.endereco, e.cidade, e.uf, e.mei, e.colaboradores, e.ativo, e.data_origin
    from public.entidades_terceiras e where private.has_capability('editar_planejamento') order by e.razao_social
$$;

create or replace function public.rpc_fms_scorecard(p_month date)   -- FMS-T1
returns table (motorista_id uuid, motorista text, placas text, aderencia_pct numeric, consumo_medio_km_l numeric,
               ocorrencias bigint, entregas bigint, km_real numeric)
language sql stable security definer set search_path = '' as $$
  with dia as (
    select m.motorista_id, m.veiculo_id, m.data_roteiro, sum(m.km_real) as km, avg(m.aderencia_pct) as ader,
           sum(m.entregas) as ent
      from public.route_metrics m
     where m.data_roteiro >= date_trunc('month', p_month)::date
       and m.data_roteiro <  (date_trunc('month', p_month) + interval '1 month')::date
     group by 1, 2, 3)
  select pr.id, pr.nome, string_agg(distinct v.placa, ', '), round(avg(d.ader), 1),
         round(sum(d.km) / nullif(sum(f.litros), 0), 2),
         (select count(*) from public.operational_events e
           where e.actor_id = pr.id and e.event_type = 'exception'
             and e.occurred_at >= date_trunc('month', p_month)
             and e.occurred_at <  date_trunc('month', p_month) + interval '1 month'),
         sum(d.ent)::bigint, sum(d.km)
    from dia d
    join public.perfis_usuarios pr on pr.id = d.motorista_id
    left join public.veiculos v on v.id = d.veiculo_id
    left join lateral (select sum(litros) as litros from public.fuel_logs f
                        where f.veiculo_id = d.veiculo_id and f.fuel_date = d.data_roteiro) f on true
   where private.has_any_scope(array['fms', 'gestao'])
   group by pr.id, pr.nome
$$;

create or replace function public.rpc_meus_dados(p_from date, p_to date)   -- tela "Meus Dados" do motorista
returns table (data_roteiro date, entregas integer, coletas integer, km_real numeric, aderencia_pct numeric)
language sql stable security definer set search_path = '' as $$
  select m.data_roteiro, m.entregas, m.coletas, m.km_real, m.aderencia_pct
    from public.route_metrics m
   where auth.uid() is not null and m.motorista_id = auth.uid()
     and m.data_roteiro between p_from and least(p_to, p_from + 92)
   order by m.data_roteiro desc
$$;

-- (f) Painéis de sucesso da PoC (funções: agregam sem expor linhas individuais). Sem baseline => 'sem_baseline'.
create or replace function public.rpc_poc_s1_horas_planejamento()
returns table (semana date, horas numeric, baseline numeric, meta_pct numeric, reducao_pct numeric, situacao text)
language sql stable security definer set search_path = '' as $$
  with sem as (select date_trunc('week', work_date)::date as semana, round(sum(minutes) / 60.0, 2) as horas
                 from public.planning_time_logs group by 1),
       b as (select baseline_value from public.poc_baselines where indicator = 'S1_HORAS_PLANEJAMENTO_SEMANA'
              order by registered_at desc limit 1),
       t as (select target_value from public.poc_targets where indicator = 'S1_HORAS_PLANEJAMENTO_SEMANA')
  select s.semana, s.horas, b.baseline_value, t.target_value,
         round(100 * (b.baseline_value - s.horas) / nullif(b.baseline_value, 0), 1),
         case when b.baseline_value is null then 'sem_baseline'
              when 100 * (b.baseline_value - s.horas) / b.baseline_value >= t.target_value then 'meta_atingida'
              else 'abaixo_da_meta' end
    from sem s left join b on true left join t on true
   where private.has_any_scope(array['roi', 'gestao']) order by s.semana
$$;

create or replace function public.rpc_poc_s2_eficiencia_rotas()
returns table (semana date, km_real numeric, km_planejado numeric, km_vs_planejado_pct numeric, km_por_parada numeric,
               baseline numeric, meta_pct numeric, reducao_pct numeric, situacao text)
language sql stable security definer set search_path = '' as $$
  with sem as (select date_trunc('week', data_roteiro)::date as semana, sum(km_real) as km_real, sum(km_planejado) as km_plan,
                      sum(coletas + entregas) as paradas
                 from public.route_metrics group by 1),
       b as (select baseline_value from public.poc_baselines where indicator = 'S2_KM_POR_PARADA' order by registered_at desc limit 1),
       t as (select target_value from public.poc_targets where indicator = 'S2_KM_POR_PARADA')
  select s.semana, s.km_real, s.km_plan, round(100 * s.km_real / nullif(s.km_plan, 0), 1),
         round(s.km_real / nullif(s.paradas, 0), 2), b.baseline_value, t.target_value,
         round(100 * (b.baseline_value - s.km_real / nullif(s.paradas, 0)) / nullif(b.baseline_value, 0), 1),
         case when b.baseline_value is null then 'sem_baseline'
              when 100 * (b.baseline_value - s.km_real / nullif(s.paradas, 0)) / b.baseline_value >= t.target_value then 'meta_atingida'
              else 'abaixo_da_meta' end
    from sem s left join b on true left join t on true
   where private.has_any_scope(array['roi', 'gestao']) order by s.semana
$$;

create or replace function public.rpc_poc_s3_fill_rate()
returns table (semana date, ofs_alocadas bigint, dentro_da_capacidade bigint, fill_rate_pct numeric, meta_pct numeric, situacao text)
language sql stable security definer set search_path = '' as $$
  with sem as (select date_trunc('week', allocated_at)::date as semana, count(*) as n,
                      count(*) filter (where within_capacity) as ok
                 from public.capacity_allocations group by 1),
       t as (select target_value from public.poc_targets where indicator = 'S3_FILL_RATE')
  select s.semana, s.n, s.ok, round(100.0 * s.ok / nullif(s.n, 0), 1), t.target_value,
         case when 100.0 * s.ok / nullif(s.n, 0) >= t.target_value then 'meta_atingida' else 'abaixo_da_meta' end
    from sem s left join t on true
   where private.has_any_scope(array['roi', 'gestao']) order by s.semana
$$;

create or replace function public.rpc_poc_s4_custos_adocao()
returns table (mes date, veiculos_com_custo_km integer, total_veiculos integer, cobertura_custo_km_pct numeric,
               adocao_pct numeric, mediana_registro_s numeric, p90_registro_s numeric,
               situacao_cobertura text, situacao_adocao text, situacao_tempo text)
language sql stable security definer set search_path = '' as $$
  with meses as (select distinct date_trunc('month', data_roteiro)::date as mes from public.route_metrics),
  cob as (select ms.mes, count(distinct v.id) filter (where
            exists (select 1 from public.route_metrics m where m.veiculo_id = v.id and m.km_real > 0
                      and date_trunc('month', m.data_roteiro)::date = ms.mes)
            and exists (select 1 from public.fuel_logs f where f.veiculo_id = v.id and f.valor_total > 0
                      and date_trunc('month', f.fuel_date)::date = ms.mes)) as ok,
          count(distinct v.id) as total
          from meses ms cross join public.veiculos v group by ms.mes),
  dias as (select distinct m.motorista_id, m.data_roteiro from public.route_metrics m where m.motorista_id is not null),
  ad as (select date_trunc('month', d.data_roteiro)::date as mes, count(*) as dias,
                count(*) filter (where exists (select 1 from public.operational_events e
                      where e.actor_id = d.motorista_id
                        and (e.occurred_at at time zone 'America/Sao_Paulo')::date = d.data_roteiro)) as com
           from dias d group by 1),
  tm as (select date_trunc('month', occurred_at)::date as mes,
                percentile_cont(0.5) within group (order by ui_elapsed_ms) / 1000.0 as med,
                percentile_cont(0.9) within group (order by ui_elapsed_ms) / 1000.0 as p90
           from public.operational_events
          where event_type in ('collected', 'delivered') and ui_elapsed_ms is not null group by 1)
  select c.mes, c.ok::integer, c.total::integer, round(100.0 * c.ok / nullif(c.total, 0), 1),
         round(100.0 * a.com / nullif(a.dias, 0), 1), round(t.med, 1), round(t.p90, 1),
         case when 100.0 * c.ok / nullif(c.total, 0) >= (select target_value from public.poc_targets where indicator = 'S4_COBERTURA_CUSTO_KM')
              then 'meta_atingida' else 'abaixo_da_meta' end,
         case when a.dias is null then 'sem_dados'
              when 100.0 * a.com / nullif(a.dias, 0) >= (select target_value from public.poc_targets where indicator = 'S4_ADOCAO_APP')
              then 'meta_atingida' else 'abaixo_da_meta' end,
         case when t.med is null then 'sem_dados'
              when t.med < (select target_value from public.poc_targets where indicator = 'S4_TEMPO_REGISTRO_S')
              then 'meta_atingida' else 'abaixo_da_meta' end
    from cob c left join ad a on a.mes = c.mes left join tm t on t.mes = c.mes
   where private.has_any_scope(array['roi', 'gestao']) order by c.mes
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.rpc_kanban_routes(date,uuid,text,integer,integer)', 'public.rpc_equipe_campo()',
    'public.rpc_terceiros_cadastro()', 'public.rpc_fms_scorecard(date)', 'public.rpc_meus_dados(date,date)',
    'public.rpc_poc_s1_horas_planejamento()', 'public.rpc_poc_s2_eficiencia_rotas()',
    'public.rpc_poc_s3_fill_rate()', 'public.rpc_poc_s4_custos_adocao()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
```

**Índices recomendados** (mesma migration, depois das views): `roteiros_diarios (data_roteiro, janela)`, `route_stops (roteiro_id, ordem_parada)`, `route_stops (entidade_id)`, `movements (stop_id)`, `entidades_terceiras (cidade)`, `capacity_slots (entidade_id, effective_date)`, `operational_events (route_id, occurred_at)`, `route_metrics (data_roteiro)`.

---

### 4.8 Testes de banco (pgTAP) — `supabase/tests/`

Execução: `supabase test db` no projeto de homologação/local. Cada teste personifica um usuário com `set local role authenticated` e `set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true)`.

Casos obrigatórios (nome do arquivo → o que prova):

| Arquivo | Prova |
|---|---|
| `01_inspetora_all_routes.sql` | inspetora lê **todas** as rotas; mesma inspetora tenta `insert/update` em `roteiros_diarios`, `route_stops`, `movements` → `42501`; `record_field_event` com `collected` → `403 not_allowed_for_role`; com `inspected` → `200`. |
| `02_motorista_own_route.sql` | motorista A lê só a própria rota; A não lê a rota de B; A registra os 8 tipos na própria rota; A tenta `delivered` na rota de B → `403`. |
| `03_aux_proposals.sql` | auxiliar cria/edita/envia proposta; **não** executa `decide_route_change_proposal` (`42501`); não altera `roteiros_diarios` por DML; a rota só muda após decisão do distribuidor. |
| `04_distribuidor_decides.sql` | distribuidor aprova → `efetivada`, `version+1`, histórico e auditoria; rejeição exige nota; proposta com `base_version` defasada → `desatualizada` e rota inalterada; rota iniciada → `route_already_started`. |
| `05_admin_contingency.sql` | só `gestor_admin` executa `set_contingency_state`/`promote_contingency_import`; demais → `42501`; promoção sem contingência ativa falha; linhas promovidas têm `data_origin='contingencia'` e não alteram linhas `sisplan_api`. |
| `06_pcp_scopes.sql` | `pcp_consulta` com `mps_t1` lê `vw_mps_rastreabilidade` e **não** lê `vw_fms_custo_veiculo`; sem escopo, `0` linhas; nenhum `pcp_consulta` consegue `insert/update` em qualquer tabela. |
| `07_events_idempotency.sql` | mesmo `client_event_id` duas vezes → 1 linha, segunda resposta `duplicate`; `start_route` com `stop_id` → `422`; `arrived` sem `stop_id` → `422`; `base_version` defasada → `409` e evento gravado como `conflict`. |
| `08_environment_guard.sql` | com `app_environment` ausente/`production`, inserir `data_origin='demo'` ou `is_demo=true` → `42501`; com `demo`, permitido. |
| `09_city_not_person.sql` | `entidades_terceiras.cidade = <nome de perfil>` → `23514`; `vw_cidades_operacao` não contém nomes de perfis. |
| `10_privilege_guard.sql` | usuário não admin tentando mudar o próprio `papel`/`escopos` → `42501`. |

---

### Migration 10 — `20261202100000_driver_bundle.sql`

Pacote de dados autorizado para uso offline do motorista (sem CNPJ, sem endereço).

```sql
create or replace function public.rpc_driver_bundle(p_date date, p_all boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.rota order by x.rota->>'janela'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'roteiro_id', r.id, 'version', r.version, 'data', r.data_roteiro, 'janela', r.janela, 'rota_macro', r.rota_macro,
      'veiculo', jsonb_build_object('placa', v.placa, 'modelo', v.modelo),
      'stops', (select coalesce(jsonb_agg(jsonb_build_object(
                  'stop_id', s.id, 'ordem', s.ordem_parada, 'status', s.status,
                  'terceiro', e.razao_social, 'cidade', e.cidade,
                  'movimentos', (select coalesce(jsonb_agg(jsonb_build_object(
                                   'tipo', m.tipo, 'pecas', m.quantidade_pecas,
                                   'of', o.numero_of, 'referencia', o.referencia_produto)), '[]'::jsonb)
                                   from public.movements m left join public.ordens_fabricacao o on o.id = m.of_id
                                  where m.stop_id = s.id)
                ) order by s.ordem_parada), '[]'::jsonb)
                  from public.route_stops s left join public.entidades_terceiras e on e.id = s.entidade_id
                 where s.roteiro_id = r.id)
    ) as rota
    from public.roteiros_diarios r left join public.veiculos v on v.id = r.veiculo_id
   where auth.uid() is not null and r.data_roteiro = p_date
     and (r.motorista_id = auth.uid() or (p_all and private.has_any_scope(array['inspecao_global'])))
  ) x
$$;
revoke all on function public.rpc_driver_bundle(date, boolean) from public, anon;
grant execute on function public.rpc_driver_bundle(date, boolean) to authenticated;
```

---

## 5. Aplicação — contratos e código de referência

Os trechos abaixo são **referência**: integrar aos arquivos existentes (`lib/auth/roles.ts`, `lib/offline/*`, `app/api/field-events/route.ts`, `app/driver/driver-home.tsx`, `app/api/sisplan/sync/route.ts`) em vez de criar paralelos. Não codificar nomes nem e-mails de pessoas.

### 5.1 Capacidades (substitui `canManageApp`) — `lib/auth/capabilities.ts`

```ts
export const APP_ROLES = ["gestor_admin", "distribuidor", "aux_distribuidor", "pcp_consulta", "motorista", "inspetora"] as const;
export type AppRole = (typeof APP_ROLES)[number];
export type Capability =
  | "admin_sistema" | "aprovar_propostas" | "editar_propostas" | "editar_planejamento"
  | "ler_gerencial" | "ler_todas_rotas" | "registrar_evento_proprio" | "registrar_inspecao" | "ver_auditoria";
export const SCOPES = ["gestao", "roi", "mps_t1", "mps_full", "vmi_t1", "vmi_full", "tms_t1", "tms_full", "fms", "inspecao_global"] as const;
export type Scope = (typeof SCOPES)[number];

// ESPELHO de private.role_caps (migration 03). O teste de contrato compara os dois.
const ROLE_CAPS: Record<AppRole, readonly Capability[]> = {
  gestor_admin: ["admin_sistema", "editar_planejamento", "ler_gerencial", "ler_todas_rotas", "ver_auditoria"],
  distribuidor: ["aprovar_propostas", "editar_propostas", "editar_planejamento", "ler_gerencial", "ler_todas_rotas", "ver_auditoria"],
  aux_distribuidor: ["editar_propostas", "editar_planejamento", "ler_gerencial", "ler_todas_rotas"],
  pcp_consulta: [],
  motorista: ["registrar_evento_proprio"],
  inspetora: ["ler_todas_rotas", "registrar_inspecao"],
};
const STAFF: readonly AppRole[] = ["gestor_admin", "distribuidor", "aux_distribuidor"];

export type Profile = { id: string; nome: string; papel: AppRole; ativo: boolean; escopos: Scope[] };

export const isAppRole = (v: unknown): v is AppRole => APP_ROLES.includes(v as AppRole);
export const can = (p: Pick<Profile, "papel" | "ativo">, cap: Capability) => p.ativo && ROLE_CAPS[p.papel].includes(cap);
export const hasAnyScope = (p: Profile, wanted: readonly Scope[]) =>
  p.ativo && (STAFF.includes(p.papel) || wanted.some((s) => p.escopos.includes(s) || (s === "inspecao_global" && p.papel === "inspetora")));
export const isFieldProfile = (p: Profile) => p.papel === "motorista" || p.papel === "inspetora";
export const homePath = (p: Profile) => (isFieldProfile(p) ? "/driver" : "/dashboard");
```

Regra: **nenhum** componente ou endpoint chama `canManageApp()`; `RoleAction` recebe uma `Capability` (`<RoleAction cap="editar_propostas" …>`).

### 5.2 Guardas de servidor — `lib/auth/server.ts`

```ts
import "server-only";
import { can, type Capability, type Profile } from "./capabilities";

export class HttpError extends Error { constructor(public status: number, public code: string) { super(code); } }

export async function getSessionProfile(): Promise<Profile | null> { /* createServerClient + auth.getUser() + select
   id,nome,papel,ativo,escopos de perfis_usuarios (colunas explícitas). Sem sessão => null. */ }

export async function requireCapability(cap: Capability): Promise<Profile> {
  const p = await getSessionProfile();
  if (!p) throw new HttpError(401, "unauthenticated");
  if (!can(p, cap)) throw new HttpError(403, "forbidden");
  return p;
}
export function assertSameOrigin(req: Request) {         // mitigação de CSRF em POST autenticado por cookie
  const origin = req.headers.get("origin");
  if (!origin || new URL(origin).host !== req.headers.get("host")) throw new HttpError(403, "bad_origin");
}
```
Esta é a **primeira** barreira. A definitiva é o banco: todo endpoint mutável chama uma RPC com o JWT do usuário (nunca `service_role` para decidir permissão).

### 5.3 Cidade / Responsável — `lib/ui/location-label.ts`

```ts
/** Exibição apenas. Nunca usar em filtro nem gravar. Dois campos distintos na origem. */
export function formatCidadeResponsavel(cidade?: string | null, responsavel?: string | null): string {
  const c = cidade?.trim(), r = responsavel?.trim();
  if (!c) return "—";
  return r ? `${c} / ${r}` : c;
}
```
`RouteCardData` passa a ter `cidade` e `driverName` **separados**; o cabeçalho do cartão usa `formatCidadeResponsavel(card.cidade, card.driverName)`. Filtros: cidades vêm de `vw_cidades_operacao`, motoristas de `rpc_equipe_campo`.

### 5.4 Kanban, roteiro diário e filtros

Página servidora chama `rpc_kanban_routes({p_date, p_driver, p_city, p_limit:200, p_offset})`; agrupa por `placa + motorista_nome`; cada cartão mostra rota sugerida, terceiro, referência, quantidade (peças), tipo (coleta/entrega) e OF. Se `total_rows > linhas`, status persistente "Resultado truncado — refine os filtros". Kanban é **somente leitura** (sem arrastar, sem `PATCH`). Mudanças de rota só pela fila de propostas (5.8).

### 5.5 SISPLAN — ajustes (continua BLOQUEADO)

Em `app/api/sisplan/sync/route.ts`:
- `await requireCapability("admin_sistema")` (antes: papel `distribuidor` também) e `assertSameOrigin(req)`.
- Antes de ler qualquer coisa: `if (!SISPLAN_STAGING_MAPPING_READY) return 503 {error:"mapping_not_ready"}` e, se `sisplan_contingency_state.active`, retornar `409 {error:"contingency_active"}`.
- Upsert com `data_origin: "sisplan_api"` e `onConflict: "data_origin,source_type,external_id"`.
- **Hash:** quando a amostra oficial existir, calcular sobre os **campos allowlisted** confirmados (hoje cobre só o identificador).
- `SISPLAN_SYNC_ENABLED=false` permanece em todos os ambientes até aprovação formal.

**Adaptador único (fricção mínima na troca):** três fontes emitem o **mesmo** tipo normalizado, validado pelo **mesmo** schema zod.

```ts
// lib/sisplan/adapter.ts
export type NormalizedEntidade = { externalId: string; razaoSocial: string; cnpj?: string; cidade: string; uf: string;
  rotaMacro?: string; mei?: boolean; servicos?: string[]; colaboradores?: number };
export type NormalizedOF = { externalId: string; numeroOf: string; referenciaProduto: string; servico: string;
  entidadeExternalId: string; quantidadePecas: number; prazoEntrega?: string; statusOf?: "pendente" | "em_producao" | "concluido" };
export interface SisplanSource {
  readonly origin: "sisplan_api" | "contingencia" | "demo";
  entidades(): AsyncIterable<NormalizedEntidade>;
  ofs(): AsyncIterable<NormalizedOF>;
}
// Implementações: ApiSource (bloqueada), ContingencySource (arquivo), DemoSource (fixture anonimizada).
```
Quando a API for contratada, só `ApiSource` e o dicionário de campos são escritos; telas, views, RLS e testes já consomem o tipo normalizado.

### 5.6 Contingência SISPLAN (admin)

**Endpoints** (todos: `assertSameOrigin` + `requireCapability("admin_sistema")`; o banco revalida):

| Método/rota | Ação |
|---|---|
| `POST /api/admin/contingencia/state` `{active, reason, confirmText}` | chama `rpc('set_contingency_state')` com o JWT do usuário; `confirmText` deve ser `ATIVAR` / `ENCERRAR`. |
| `GET /api/admin/contingencia/template?type=OF\|ENTIDADE` | devolve o modelo canônico (CSV) versionado. |
| `POST /api/admin/contingencia/import` (multipart: `type`, `file`) | só com contingência ativa; valida e grava em `contingency_imports`/`_rows` (status `validado` ou `rejeitado`); devolve relatório. |
| `POST /api/admin/contingencia/promote` `{importId}` | `rpc('promote_contingency_import')`. |

**Modelo canônico v1** (cabeçalhos; `*` = obrigatório):
- `ENTIDADE`: `entidade*`, `razao_social*`, `cidade*`, `uf*`, `cnpj`, `rota_macro`, `mei` (`sim`/`nao`), `servicos` (separados por `;`), `colaboradores`.
- `OF`: `of*`, `numero_of`, `referencia_produto*`, `servico*`, `entidade*`, `quantidade_pecas*`, `prazo_entrega` (`AAAA-MM-DD` ou `DD/MM/AAAA`), `status_of`.

**Validação do arquivo** (`lib/contingency/validate.ts`): (1) tamanho ≤ 5 MB e ≤ 5.000 linhas; (2) assinatura: `.xlsx` começa com `PK`, `.csv` é texto UTF-8 (aceitar Latin-1 com conversão explícita); (3) cabeçalhos normalizados (minúsculas, sem acento/espaço) e resolvidos pelo dicionário `lib/contingency/aliases.ts` (**inicialmente só o modelo canônico**; completar com a amostra oficial); (4) coluna obrigatória ausente → rejeita o arquivo; (5) por linha: tipos (`quantidade_pecas` inteiro > 0, `uf` com 2 letras, `cnpj` com 14 dígitos e dígito verificador quando informado, datas válidas, `mei` ∈ {sim, nao}); (6) consistência: `entidade`/`of` únicos no arquivo; em `OF`, a `entidade` deve existir (API ou contingência); `cidade` ≠ nome de perfil; (7) fórmulas de planilha **não** são avaliadas — célula com fórmula é erro; valores iniciados por `= + - @` são tratados como texto; (8) hash SHA-256 do arquivo (reimportação idêntica é recusada); (9) **o arquivo bruto não é armazenado**: guardam-se só hash, metadados, linhas normalizadas e relatório; mensagens de erro citam linha e campo, nunca o conteúdo da célula.
Bibliotecas: `exceljs` (xlsx) e `papaparse` (csv); evitar `xlsx` do npm público por histórico de vulnerabilidades.

**Interface (somente `gestor_admin`):** card "Contingência SISPLAN": estado atual; botão **Ativar contingência** (modal com motivo ≥ 10 caracteres + digitar `ATIVAR`); com contingência ativa: baixar modelo, enviar arquivo, ver relatório (linhas válidas/rejeitadas, erros por linha), botão **Promover** (habilitado só se 0 rejeitadas) e botão **Encerrar contingência** (digitar `ENCERRAR`; abre a tabela de reconciliação `vw_contingency_reconciliation`). Selo **CONTINGÊNCIA** nas linhas com `data_origin='contingencia'` e faixa de **status persistente** no topo do painel enquanto ativa. Não aparece para nenhum outro perfil além do selo/status de leitura.

### 5.7 Inspetora — botão de "Modo inspeção"

```tsx
"use client";
// app/driver/inspection-toggle.tsx — só renderiza se o perfil tiver escopo/papel de inspeção
export function InspectionToggle({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  async function toggle() {
    const next = !on;
    const res = await fetch("/api/inspection-mode", { method: "POST", headers: { "content-type": "application/json" },
                                                      body: JSON.stringify({ on: next }) });   // grava auditoria (rpc log_inspection_mode)
    if (!res.ok) return;                                  // sem auditoria, não amplia a visão
    onChange(next);                                       // a tela passa a pedir rpc_driver_bundle(p_all=true) / kanban sem p_driver
  }
  return (
    <button type="button" role="switch" aria-checked={on} onClick={toggle}
      className="min-h-14 w-full rounded-xl border-2 px-4 text-lg font-bold">
      Modo inspeção — ver todas as rotas: {on ? "LIGADO" : "desligado"}
    </button>
  );
}
```
O estado do botão é **visão**, não permissão: RLS e RPC liberam leitura global à inspetora independentemente dele. Offline, o modo só funciona para rotas já em cache (o pacote `p_all=true` precisa ter sido baixado online). Na tela de ocorrência/inspeção da inspetora, os únicos tipos oferecidos são `inspected` e `exception`.

### 5.8 Propostas de alteração (auxiliar → distribuidor)

Tela "Propostas" (visível a quem tem `editar_propostas`/`ver_auditoria`): lista por status; editor com itens `reordenar_parada`, `trocar_veiculo`, `trocar_motorista`, `alterar_janela`; botões **Salvar rascunho**, **Enviar**, **Cancelar** (RPCs `create/update/submit/cancel`). Para quem tem `aprovar_propostas`: **Aprovar e efetivar** / **Rejeitar** (nota obrigatória) → `decide_route_change_proposal`. Resultado `desatualizada` mostra "A rota mudou desde a criação — reabra e revise" (status persistente na proposta). Linha do tempo do histórico visível. Auxiliar **não vê** os botões de decisão (e o banco os recusaria).

### 5.9 Painéis gerenciais e PoC

- Componentes por ID do catálogo 3.1 (`MpsGantt`, `MpsVariacaoPlano`, `TmsMapaCalor`…), cada um lendo **uma** view/RPC. Nada de dado mockado fora do ambiente demo; sem dado → estado vazio explícito.
- Mapa de calor: `react-leaflet` com `leaflet.heat`; sem dependência de tiles pagos (OSM padrão com atribuição); no app do motorista **não** há mapa.
- Painel "ROI da PoC": quatro cartões + tabela, chamando `rpc_poc_s1…s4`; cada indicador mostra baseline, meta fixa, valor atual e `situacao`. `sem_baseline` aparece como tal.
- Seletor de temporada (`operational_parameters.temporada`) visível a distribuidor/admin.
- Registro de horas de PCP (S1): formulário simples "minutos gastos em replanejamento/programação" para `editar_planejamento` (insere em `planning_time_logs`). É medição declarada, não monitoramento de pessoa; visível por pessoa só a admin/distribuidor.

### 5.10 Operação do motorista: offline e 3 telas

**Tipos** (`lib/offline/event-queue.ts`) — evento de rota ≠ evento de parada:

```ts
export type StopEventType = "arrived" | "checkin" | "checkout" | "collected" | "delivered" | "exception" | "inspected";
type Base = { clientEventId: string; deviceId: string; routeId: string; occurredAt: string;
              baseVersion: number | null; payload: Record<string, unknown>; uiElapsedMs?: number };
export type RouteEvent = Base & { eventType: "start_route"; stopId?: undefined };   // NÃO exige stopId
export type StopEvent  = Base & { eventType: StopEventType; stopId: string };
export type FieldEvent = RouteEvent | StopEvent;
export type QueuedEvent = FieldEvent & {
  status: "pending" | "sending" | "confirmed" | "conflict" | "rejected";
  attempts: number; nextAttemptAt: number; lastCode?: string; serverVersion?: number };
```

**Armazenamento** (`idb`, banco `ilog-field`): stores `events` (chave `clientEventId`; índices `status`, `nextAttemptAt`), `bundle` (chave `data:userId`; guarda o retorno de `rpc_driver_bundle` + `fetchedAt`), `meta` (`deviceId`). Pedir `navigator.storage.persist()` na primeira abertura.
**deviceId:** `crypto.randomUUID()` gerado uma vez e guardado em `meta` — substitui `"browser-device"`; sem fingerprint, sem IMEI, sem dado pessoal.
**clientEventId:** `crypto.randomUUID()` por evento, gerado **ao enfileirar** (nunca ao reenviar). `occurredAt` = hora do toque no aparelho (ISO).
**baseVersion:** `version` da rota no pacote em cache.
**Tempo de registro (S4):** `uiElapsedMs` = `performance.now()` na confirmação − abertura do cartão da parada.

**Envio** (`lib/offline/sync-events.ts`):

```ts
export async function flushQueue(db = getDb()): Promise<void> {
  await navigator.locks.request("ilog-sync", { ifAvailable: true }, async (lock) => {   // uma aba por vez
    if (!lock) return;
    const due = await dueEvents(db, Date.now());                    // status pending (ou sending travado > 60 s), em ordem de occurredAt
    for (const ev of due) {
      await mark(db, ev, { status: "sending" });
      let res: Response;
      try { res = await fetch("/api/field-events", { method: "POST", headers: { "content-type": "application/json" },
                                                     body: JSON.stringify(ev) }); }
      catch { await retry(db, ev, "network"); break; }               // sem rede: mantém pendente e preserva a ordem
      if (res.status === 200) await mark(db, ev, { status: "confirmed" });          // inclui 'duplicate'
      else if (res.status === 409) { const b = await res.json(); await mark(db, ev, { status: "conflict", serverVersion: b.server_version }); }
      else if (res.status === 401) { await mark(db, ev, { status: "pending" }); notifyLoginRequired(); break; }  // nunca descarta
      else if (res.status === 403 || res.status === 422) { const b = await res.json(); await mark(db, ev, { status: "rejected", lastCode: b.code }); }
      else { await retry(db, ev, `http_${res.status}`); break; }     // 5xx/503: tentar de novo
    }
  });
}
// retry(): attempts+1; nextAttemptAt = now + min(2^attempts * 2 s, 5 min) + jitter(0–1 s). Eventos nunca são apagados por falha.
```
**Gatilhos:** `window "online"`, `document "visibilitychange"` (visível), abertura do app, intervalo de 30 s se houver pendentes e `navigator.onLine`, e Background Sync quando o navegador suportar (progressivo; iOS não suporta — por isso os demais gatilhos). Recuperação após fechar/reabrir: a fila vive no IndexedDB; ao abrir, `sending` antigos voltam a `pending` e `flushQueue()` roda.
**Limpeza:** `confirmed` é mantido 7 dias para "Meus Dados" e removido depois; `conflict`/`rejected` permanecem até tratamento.

**Endpoint** `app/api/field-events/route.ts`: `assertSameOrigin`; valida corpo com zod (união discriminada: `start_route` **sem** `stopId`; demais com `stopId`); cria cliente Supabase **com o cookie do usuário** e chama `rpc('record_field_event', …)`; devolve `status = result.http`. Erro de transporte/RPC inesperado → `503 {code:"rpc_unavailable"}` (reenvio seguro, pois a RPC é idempotente); `42501` → 403; `22xxx` → 422. O `actor` vem de `auth.uid()` no banco, nunca do corpo.

| HTTP | Significado na fila |
|---|---|
| 200 (`confirmed`/`duplicate`) | confirmado |
| 409 | conflito: evento gravado como `conflict`, mantido no aparelho para revisão pelo distribuidor |
| 401 | pausa a fila e pede login; nada é descartado |
| 403 / 422 | rejeitado, visível ao motorista com o motivo |
| 503 / rede | permanece pendente, nova tentativa com backoff |

**Dados offline:** ao abrir online (e a cada 15 min), `GET /api/driver/route-bundle?date=YYYY-MM-DD[&all=1]` → `rpc_driver_bundle` → grava em `bundle`. Sem internet, a tela lê o cache (mostra "dados de HH:MM"). TTL 36 h; **logout apaga `bundle`** (eventos pendentes permanecem até sincronizar). Sem CNPJ, sem endereço de MEI no cache.

**Interface** — no máximo 3 telas (abas inferiores, botões ≥ 64 px):
1. **Rota:** cabeçalho (conectado/sem conexão, N pendentes, N conflitos); botão **Iniciar rota**; lista de paradas na ordem; cada parada mostra terceiro, cidade, OF, quantidade (peças) e o cartão informativo **"Coletar/Entregar: …"** (substitui o "alerta de carga/descarga"); ações **Cheguei → Check-in → Coletei/Entreguei → Check-out**. Sem edição de OF, terceiro ou sequência.
2. **Ocorrência:** `exception` com motivo (lista curta) e observação; para a inspetora, também `inspected`.
3. **Meus Dados:** minhas entregas e meu consumo (`rpc_meus_dados`), histórico pessoal e fila pendente/conflitos. Nenhum gráfico gerencial.
Login do motorista por link mágico (Supabase Auth OTP).

---

## 6. Homologação "quase real" com dados anonimizados

### 6.1 Ambientes

| Ambiente | Supabase | Vercel | `app_environment` | Dados |
|---|---|---|---|---|
| Local | `supabase start` | — | `demo` | seed completo |
| **Demo/Homologação** (apresentação) | **projeto separado** `ilog-texfan-hml` | Preview/Environment dedicado | `demo` | anonimizados (6.3) |
| Produção (futuro) | projeto próprio | Production | sem linha ⇒ `production` | só API SISPLAN / contingência |

As **mesmas migrations** rodam nos três; a única diferença é a linha de `app_environment` e as variáveis. Não existe ramificação de código por ambiente além das travas. Preferir projeto Supabase separado (não branch) para o demo, pois os dados nunca devem poder alcançar produção.

### 6.2 Declarar o ambiente (manual, uma vez por projeto, fora das migrations)

```sql
insert into public.app_environment (id, name, project_ref) values (true, 'demo', '<project-ref-do-projeto-demo>')
on conflict (id) do update set name = excluded.name, project_ref = excluded.project_ref, set_at = now();
```

### 6.3 Anonimização de dados reais (se Wesley/Texfan fornecerem exportações)

O arquivo real **não entra no repositório, no chat nem em ferramenta online**. O script local `scripts/anonymize-export.mjs` roda na máquina do responsável e gera o arquivo já anonimizado:

| Campo real | Tratamento |
|---|---|
| Código de entidade/OF | pseudônimo estável: `DEMO-` + 10 primeiros caracteres base32 de `HMAC-SHA256(segredo_local, id_real)`; o segredo fica fora do repositório (reexecuções geram os mesmos pseudônimos) |
| Razão social / nome | `Terceiro <Tipo> Demo <nnn>` (ordem do pseudônimo) |
| CNPJ, telefone, e-mail, endereço, contato | **removidos** |
| Cidade, UF, rota macro | mantidos (granularidade municipal) |
| Quantidades, prazos, status, capacidades | mantidos (ou datas deslocadas por um offset único e secreto) |
| Nome de motorista/PCP | `Motorista 01…`, `PCP 01…` |
| Placa | `DEM1A01…` |

```js
// trecho essencial
import { createHmac } from "node:crypto";
const SECRET = process.env.ANON_SECRET;                       // nunca versionar
if (!SECRET || SECRET.length < 32) throw new Error("ANON_SECRET ausente/curto");
const b32 = (buf) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "", out = "";
  for (const b of buf) bits += b.toString(2).padStart(8, "0");
  for (let i = 0; i + 5 <= bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5), 2)]; return out; };
export const pseudo = (id) => "DEMO-" + b32(createHmac("sha256", SECRET).update(String(id)).digest()).slice(0, 10);
```
Depois de anonimizado, o arquivo entra no pipeline como **fonte `demo`** (mesmo `SisplanSource`, `origin="demo"`). Quando a API for contratada, troca-se apenas a fonte.

### 6.4 Seed sintético completo — `scripts/seed-demo.mjs` (substitui o seed antigo)

**Guardas (todas obrigatórias, o script aborta se qualquer falhar):**
1. `APP_ENV === "demo"` e `DEMO_SEED_ENABLED === "true"`;
2. `VERCEL_ENV !== "production"`;
3. `SUPABASE_PROJECT_REF` ∈ `SEED_ALLOWED_PROJECT_REFS` (lista explícita, separada por vírgula) **e** igual ao host de `NEXT_PUBLIC_SUPABASE_URL`;
4. `select name, project_ref from app_environment` retorna `demo` com o mesmo `project_ref` (o banco confirma o que o ambiente diz);
5. flag `--yes` e impressão do `project_ref` antes de escrever.

**Comportamento:** gerador **determinístico** (PRNG `mulberry32` com semente fixa `ILOG-DEMO-1`), insere **nas tabelas reais** com `data_origin='demo'`/`is_demo=true`; `--reset` apaga **somente** linhas demo, em ordem segura de FK; idempotente (upsert por `(data_origin, sisplan_record_id)`); lotes de 200; nada de segredo em log.

**Volume (espelha o questionário):**

| Tabela | Conteúdo sintético |
|---|---|
| `veiculos` | 4: Sprinter (14 m³/1.060 kg; 20 lotes inverno = 540 pç / 35 verão = 650 pç), 2 Ducato (7,5 m³/1.400 kg; 10 lotes inverno = 540 pç / 20 verão = 650 pç; um `reserva=true`), Fiorino (3,3 m³/650 kg); placas fictícias `DEM1A01…` |
| `entidades_terceiras` | 70: 60 costuras (50 `mei=true`), 5 estamparias, 2 bordados, 1 strass, 1 peitilho, 1 caseado; cidades reais da região (Gaspar, São João do Itaperiú, Blumenau, Ituporanga, Brusque, Itajaí, Navegantes, Rio do Sul, Ilhota, Luiz Alves…) com `latitude/longitude` = centróide municipal aproximado + ruído; CNPJ **sintético com dígito verificador inválido** (nunca coincide com empresa real) ou nulo; sem endereço/telefone |
| `ordens_fabricacao` | ~30/dia útil por 4 semanas (≈ 600) + a semana corrente/seguinte; `DEMO-OF-nnnnnn`; status distribuídos |
| `plan_changes` | 8–14 por dia útil; causas ≈ 45% falha de MRP, 30% atraso de material, 20% prioridade, 5% outros |
| `capacity_slots` / `capacity_allocations` | por célula, dia e turno; nominal > efetiva; ~93–97% das alocações dentro da capacidade (para o S3 ter variação realista) |
| `roteiros_diarios` / `route_stops` / `movements` | 2–3 rotas/dia (janelas 07:00, 13:00 e 15:00 Alto Vale), ~30 coletas + ~30 entregas/dia; 3 motoristas fictícios |
| `route_metrics` | `km_real` ≈ 4–12% acima do planejado no início e convergindo no período; aderência 85–99% |
| `fuel_logs`, `vehicle_costs` | abastecimentos semanais por veículo; manutenção e folha **rateada** mensais |
| `planning_time_logs` | horas de PCP com tendência de queda após o "go-live" demo |
| `operational_events` | eventos dos 3 motoristas, `ui_elapsed_ms` entre 6 e 45 s |
| `poc_baselines` | baseline **sintético** marcado `is_demo` e `source='DEMO sintético'` |
| Usuários | via Admin API: `motorista.01@example.test`…, `distribuidor.demo@example.test`, `aux.demo@…`, `pcp.demo@…`, `inspetora.demo@…`, `admin.demo@…`; `perfis_usuarios` com papel e escopos conforme 2.2; senhas aleatórias gravadas em arquivo local ignorado pelo git |

Marcação visual: no ambiente `demo` a interface mostra o selo fixo **AMBIENTE DEMO — dados anonimizados** (lido de `app_environment`).

### 6.5 Variáveis de ambiente

| Variável | Onde | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | cliente/servidor | públicas por desenho |
| `SUPABASE_SERVICE_ROLE_KEY` | **só servidor** | usada por seed, importador de contingência e jobs |
| `SISPLAN_API_BASE_URL`, `SISPLAN_API_TOKEN`, `SISPLAN_OFS_PATH`, `SISPLAN_ENTIDADES_PATH` | só servidor | **vazias** até haver contrato |
| `SISPLAN_SYNC_ENABLED` | só servidor | `false` em todos os ambientes |
| `APP_ENV`, `DEMO_SEED_ENABLED`, `SEED_ALLOWED_PROJECT_REFS`, `SUPABASE_PROJECT_REF` | só scripts/servidor | demo apenas |
| `ANON_SECRET` | máquina local | nunca no repositório/Vercel |

---

## 7. Testes

Scripts em `package.json` (comparar com os existentes antes de editar): `test:unit` (Vitest + `fake-indexeddb`), `test:contracts`, `test:types`, `test:db` (`supabase test db`), `test:e2e` (Playwright). Gate final: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run test:contracts`, `npm run test:types`, `npm run test:unit`, `npm run test:db` (em homologação autorizada), `npm run test:e2e`.

| Área | Casos obrigatórios |
|---|---|
| Permissões (unit/contrato) | tabela `ROLE_CAPS` ≡ `private.role_caps` (consulta ao banco de homologação); `aux_distribuidor` não tem `aprovar_propostas` nem `admin_sistema`; `pcp_consulta` sem capacidade de escrita; nenhum arquivo importa `canManageApp`. |
| Inspetora | lê todas as rotas; só grava `inspected`/`exception`; botão de modo inspeção registra auditoria e, se a auditoria falhar, **não** amplia a visão. |
| Motorista | só a própria rota (RLS + RPC); `403` em rota alheia. |
| Propostas | aux cria/edita/envia, não decide; distribuidor decide; versão defasada → `desatualizada`; histórico imutável. |
| Contingência | só admin ativa; upload sem contingência ativa → `409`; arquivo inválido (coluna ausente, tipo errado, duplicado, fórmula, > 5 MB, reimportação) → relatório sem promover; promovido fica `data_origin='contingencia'` e **não** toca linhas da API; retomada da API sem mescla silenciosa. |
| Fila offline (unit) | persiste e **sobrevive a reabrir o banco**; `start_route` sem `stopId` é aceito, `arrived` sem `stopId` é recusado; `clientEventId` não muda no reenvio; duplicidade (200 `duplicate`) não cria evento; `409` mantém `conflict`; `401` pausa sem descartar; `503`/rede → backoff e ordem preservada; duas abas → um único envio (Web Locks). |
| API/RPC (contrato) | mapeamento `http` da RPC → status da rota para 200/409/401/403/422/503; corpo malformado → 422; `Origin` inválido → 403; `actor` nunca vem do corpo. |
| E2E offline (Playwright) | login → carregar pacote → `context.setOffline(true)` → "Cheguei" e "Coletei" → recarregar página → eventos ainda pendentes → `setOffline(false)` → sincroniza uma única vez → `confirmed`. |
| Cidade/Responsável | `formatCidadeResponsavel("Gaspar","Vancur") === "Gaspar / Vancur"`; sem responsável → `"Gaspar"`; filtro de cidade só lista cidades (nenhum nome de perfil); filtro devolve linha da rota nº 201 (fixture com 250 rotas). |
| Painéis | cada ID do catálogo 3.1 renderiza com dados demo e estado vazio sem dados; S1–S4 mostram `sem_baseline` quando não há baseline e as metas **50 / 12 / 95 / 100 / 90 / 30 s** exatas. |
| Seed | recusa rodar com qualquer guarda falhando; `--reset` apaga só linhas demo; roda duas vezes sem duplicar; produção (`app_environment` ausente) bloqueia `data_origin='demo'` por trigger. |

---

## 8. Ordem de execução, aceite e pendências

### 8.1 Ordem (cada passo = um commit **somente após autorização**)

1. **Diagnóstico** (4.0 + `rg` da 2.7) e relatório de divergências de schema.
2. Migrations 01–04 (+ testes `01`, `02`, `06`, `08`, `10`): enum, ambiente/origem, helpers, RLS de rotas.
3. Migration 05 + tela de propostas (+ testes `03`, `04`).
4. Migration 06 + telas/endpoints de contingência (+ teste `05`).
5. Migrations 07, 09, 10 + painéis dos 12 itens + painel ROI.
6. Migration 08 + fila offline, endpoint e 3 telas do motorista (+ testes de fila e E2E).
7. Projeto Supabase demo separado → declarar ambiente (6.2) → seed (6.4) → conferir painéis com dados.
8. Gate final (seção 7) e **relatório** (arquivos criados/alterados, migrations preparadas sem aplicação, testes e resultados, pendências reais, instruções de homologação).

### 8.2 Critérios de aceite

- `roteiros_diarios`, `route_stops`, `movements`: leitura por `can_read_route`; **sem** DML direto para `authenticated`.
- Inspetora lê todas as rotas e só grava `inspected`/`exception`; motorista só a própria rota; `pcp_consulta` nunca escreve.
- Auxiliar prepara/edita/envia; **só o distribuidor** decide e efetiva; histórico imutável; versão defasada não altera a rota.
- Só `gestor_admin` ativa contingência, importa e promove; dados `contingencia` identificados e isolados; API sem escrita no SISPLAN; `SISPLAN_SYNC_ENABLED=false`.
- Os 12 gráficos/tabelas e o painel S1–S4 existem, lêem views/RPCs reais e respeitam escopos; metas fixas preservadas.
- Fila offline: persiste, sincroniza ao reconectar, sem duplicidade; `start_route` sem `stopId`; 3 telas.
- Campo cidade só com cidade; rótulo "Cidade / Responsável" só na exibição; filtro antes do limite.
- Seed só roda em demo isolado com as 5 guardas; nenhum dado real em repositório.
- Nenhum token/segredo em cliente, log ou resposta; nenhuma tela de alerta/notificação proativa.

### 8.3 Pendências reais (dependem de terceiros ou decisão — não bloqueiam o demo)

| # | Pendência | Quem |
|---|---|---|
| P1 | Contrato SISPLAN, amostra oficial, endpoints, paginação, campos | Texfan / SISPLAN |
| P2 | Regra de capacidade por lote/peça/temporada e datas de inverno/verão | Texfan |
| P3 | Nomes reais de colunas divergentes do schema (4.0) | Manus ao inspecionar |
| P4 | Confirmar interpretação de "alertas" (2.9) e a escolha de Francisco como `pcp_consulta`+`roi` (2.10) | Responsável |
| P5 | Quem será a inspetora e se é usuária distinta dos motoristas | Texfan |
| P6 | Linha de base real de S1–S4 (período e fonte) | Texfan / PCP |
| P7 | Delegado do distribuidor em ausências (hoje só o admin reatribui perfil) | Texfan |
| P8 | Habilitar "leaked password protection" no Supabase Auth (painel do provedor) | Responsável |
| P9 | Avaliação jurídica/LGPD para uso de dados de MEIs em produção (base legal, retenção) | Responsável |

---

## 9. Prompt de abertura sugerido para o Manus

> Você vai executar o **Guia de execução v3 — ILOG | TEXFAN** na branch `work/offline-validation`. Leia as seções 0–3 inteiras. As decisões da seção 2 estão tomadas; não pergunte novamente. Comece pela seção 4.0 (inspeção somente leitura do schema real) e relate divergências antes de escrever migrations. Prepare **apenas migrations locais**; não aplique, não faça commit, push nem deploy, e não toque em `main`. SISPLAN permanece bloqueado e somente leitura. Não crie alertas/notificações proativas, não remova tabelas/gráficos/módulos, não troque os indicadores e metas da seção 3.2, não crie perfis além dos seis, preserve a leitura global de rotas da inspetora. Execute a ordem da 8.1, rode o gate da seção 7 e entregue o relatório da 8.1 passo 8. Não declare concluído o que estiver só desenhado ou simulado fora do ambiente demo.

---

## 10. Glossário rápido

**Capacidade** — permissão funcional atribuída por perfil. **Escopo** — recorte de consulta (qual tabela/painel). **Origem do dado** — `sisplan_api`, `contingencia` ou `demo`. **Proposta** — pedido de alteração de rota preparado pela auxiliar e decidido pelo distribuidor. **Evento de rota/parada** — fato registrado pelo motorista: de rota (`start_route`) ou de parada (os demais). **Fill rate** — % de OFs alocadas dentro da capacidade efetiva. **Baseline** — medição anterior à PoC que serve de referência para provar redução.
