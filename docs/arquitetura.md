# Arquitetura do Financeiro

## 1. Objetivo

Este documento descreve a arquitetura adotada no Financeiro
e estabelece diretrizes para o desenvolvimento dos módulos.

O aplicativo será desenvolvido para gerenciamento financeiro
pessoal, com armazenamento local e funcionamento offline.

A arquitetura deverá garantir integridade dos dados, precisão
dos cálculos, facilidade de manutenção e evolução incremental.

## 2. Estilo arquitetural

O projeto adota uma arquitetura modular orientada a funcionalidades,
com separação de responsabilidades inspirada em Clean Architecture.

A aplicação dos princípios arquiteturais deverá ser proporcional
à complexidade de cada funcionalidade.

Não serão criadas abstrações sem uma necessidade concreta.

## 3. Organização dos diretórios

### 3.1. Rotas e navegação

O diretório src/app será introduzido com o Expo Router.

Suas responsabilidades serão:

- Definição das rotas.
- Configuração da navegação.
- Organização das abas.
- Integração entre rotas e componentes de apresentação.

As rotas não deverão conter consultas SQL ou regras financeiras
complexas.

### 3.2. Núcleo

O diretório src/core concentrará recursos fundamentais utilizados
por diferentes funcionalidades.

Módulos planejados:

- database: conexão e migrações.
- money: representação e operações monetárias.
- dates: manipulação de datas financeiras.
- errors: tratamento de erros.
- validation: validações compartilhadas.

O núcleo não deverá depender de funcionalidades específicas.

### 3.3. Funcionalidades

O diretório src/features agrupará os módulos por responsabilidade
funcional.

Cada módulo poderá possuir as seguintes camadas:

- presentation: telas, componentes e hooks.
- application: casos de uso e coordenação de operações.
- domain: entidades, contratos e regras de negócio.
- infrastructure: repositórios e implementações técnicas.

Essas camadas serão criadas somente quando necessárias.

### 3.4. Recursos compartilhados

O diretório src/shared conterá recursos reutilizáveis.

Exemplos:

- Componentes.
- Hooks.
- Constantes.
- Utilitários.
- Tipos compartilhados.

Os recursos compartilhados deverão permanecer independentes
das funcionalidades específicas sempre que possível.

### 3.5. Identidade visual

O diretório src/theme será responsável pelos elementos fundamentais
da identidade visual.

Serão centralizados:

- Cores.
- Tipografia.
- Espaçamentos.
- Bordas.
- Dimensões.
- Outros tokens de design.

Os componentes visuais deverão utilizar esses valores
em vez de repetir definições arbitrárias.

## 4. Camadas arquiteturais

### 4.1. Apresentação

Responsável pela interação com o usuário.

Poderá realizar:

- Renderização de informações.
- Coleta de dados de formulários.
- Apresentação de erros.
- Solicitação de operações aos casos de uso.
- Gerenciamento de estados temporários da interface.

Não deverá realizar diretamente:

- Consultas SQL.
- Cálculos financeiros complexos.
- Alterações inconsistentes em múltiplas entidades.

### 4.2. Aplicação

Responsável por coordenar as operações do sistema.

Exemplos:

- Registrar gasto.
- Registrar pagamento de fatura.
- Criar entrada salarial.
- Registrar aporte.
- Executar automações.
- Restaurar backup.

Essa camada deverá utilizar as regras do domínio e os contratos
de persistência.

### 4.3. Domínio

Responsável pelas regras fundamentais do sistema.

Exemplos:

- Validação monetária.
- Classificação de ciclos financeiros.
- Controle do limite de crédito.
- Transferência de saldo.
- Contabilização de reservas.
- Controle de investimentos.
- Alocação de valores às metas.

O domínio deverá permanecer independente do React Native,
do Expo e do SQLite sempre que possível.

As regras deverão ser testáveis sem necessidade de renderizar
componentes ou iniciar o aplicativo.

### 4.4. Infraestrutura

Responsável pela implementação dos mecanismos técnicos.

Exemplos:

- Repositórios SQLite.
- Conexão com o banco.
- Migrações.
- Exportação de arquivos.
- Importação de backups.

A infraestrutura deverá implementar os contratos necessários
às operações da aplicação e do domínio.

## 5. Direção das dependências

As dependências deverão respeitar os seguintes princípios:

- A apresentação poderá utilizar casos de uso.
- Os casos de uso poderão utilizar regras e contratos do domínio.
- A infraestrutura implementará os contratos de persistência.
- O domínio não dependerá da infraestrutura concreta.
- O núcleo não dependerá dos módulos de funcionalidades.
- O código compartilhado não deverá introduzir dependências circulares.

A composição das dependências concretas será realizada em pontos
apropriados de inicialização dos módulos.

## 6. Persistência

O SQLite será utilizado como fonte primária dos dados financeiros.

As seguintes diretrizes deverão ser respeitadas:

- Migrações versionadas.
- Integridade referencial.
- Consultas parametrizadas.
- Operações atômicas.
- Restrições de unicidade.
- Índices adequados.
- Preservação do histórico.
- Tratamento consistente de falhas.

Os totais financeiros deverão ser derivados dos registros originais.

Caches poderão ser utilizados somente quando houver necessidade
comprovada e mecanismos confiáveis de invalidação.

## 7. Representação financeira

Todos os valores monetários serão armazenados em centavos inteiros.

As datas financeiras serão representadas internamente no formato
YYYY-MM-DD.

Timestamps técnicos de criação e atualização serão tratados
separadamente das datas financeiras.

Deverão existir implementações centralizadas para:

- Conversão monetária.
- Formatação monetária.
- Validação de valores.
- Operações com datas.
- Identificação dos ciclos financeiros.

As regras detalhadas serão documentadas durante a implementação
dos respectivos módulos.

## 8. Gerenciamento de estado

O banco de dados será a fonte primária de verdade das informações
persistentes.

Estados locais poderão controlar formulários, filtros e componentes.

Uma biblioteca de estado global poderá ser introduzida quando
existir necessidade concreta de compartilhar estados temporários.

Não deverão existir cópias independentes e inconsistentes
dos totais financeiros em múltiplas telas.

## 9. Tratamento de erros

Os módulos deverão identificar e tratar adequadamente:

- Dados inválidos.
- Registros inexistentes.
- Violações de regras de negócio.
- Limite de crédito insuficiente.
- Falhas de persistência.
- Dependências inválidas.
- Arquivos incompatíveis ou corrompidos.

Os erros deverão ser apresentados ao usuário em linguagem clara,
sem expor informações técnicas ou financeiras desnecessárias.

## 10. Testabilidade

As regras de domínio deverão possuir testes unitários.

A persistência deverá possuir testes de integração.

Os componentes deverão possuir testes de comportamento quando
aplicável.

Os fluxos críticos deverão ser validados também em dispositivo
Android físico.

Não deverão ser inventados resultados ou métricas de testes.

## 11. Segurança e privacidade

A arquitetura deverá preservar o funcionamento offline.

Não deverão ser incorporados:

- Serviços de publicidade.
- Rastreamento externo.
- Integração bancária.
- Armazenamento financeiro obrigatório na nuvem.
- Dependências de servidores para operações cotidianas.

Os dados pessoais não deverão ser versionados.

Os mecanismos de backup, restauração e exclusão deverão preservar
a integridade das informações.

## 12. Decisões arquiteturais iniciais

| Decisão | Justificativa |
| --- | --- |
| Arquitetura modular | Facilitar manutenção e evolução |
| TypeScript rigoroso | Reduzir erros de programação |
| SQLite local | Garantir persistência offline |
| Centavos inteiros | Preservar precisão monetária |
| Expo | Simplificar desenvolvimento Android |
| EAS Build | Evitar compilação Android local |
| Testes automatizados | Prevenir regressões |
| Desenvolvimento incremental | Permitir validação contínua |
| Identidade centralizada | Evitar informações inconsistentes |

## 13. Estado atual

A estrutura modular foi iniciada com o módulo startup e com
as constantes compartilhadas de identificação do aplicativo.

As informações de nome e versão são obtidas diretamente do app.json.

As demais camadas serão implementadas conforme a evolução
das funcionalidades.

Este documento deverá ser mantido atualizado durante o desenvolvimento.

## Motor financeiro — C29

O serviço `FinancialSummaryRepository.snapshot(today)` é a entrada de leitura
consolidada para as próximas etapas. As regras de domínio são compostas em
`financial-summary/domain` e os movimentos de caixa são compartilhados com os
repositórios existentes. Consulte [motor financeiro](motor-financeiro.md)
para campos, fórmulas, limites e diferenças entre previsão e realização.

No C30, o caixa anterior é derivado do mesmo leitor e transportado com sinal
positivo ou negativo. A consulta de caixa por ciclo aplica as vigências de
calendário e recalcula os fechamentos a partir dos registros corrigidos, sem
persistir saldos derivados ou criar lançamentos de transferência.

O C31 concentra as rotinas programadas em um coordenador por sessão SQLite,
com execução atômica e atualização das telas após confirmação. Veja
[reconciliação central](automacoes-financeiras.md).

O C32 apresenta a Home por meio de `FinancialSummaryRepository.dashboard`,
reutilizando os cálculos do motor e uma leitura serializada para o ciclo. Veja
[dashboard](dashboard.md).

O C33 acrescenta consultas de relatórios somente de leitura em `features/reports`.
Reutiliza os leitores de caixa e classificação do motor e prepara séries temporais
por dia, mês ou ciclo sem depender da interface. Consulte [relatórios](relatorios.md).

O C34 acrescenta a rota `/relatorios` e a apresentação em `features/reports/presentation`.
A interface consome exclusivamente o contrato do C33; filtros e gráficos não
recalculam saldos nem persistem dados. A reconciliação usa o coordenador do C31
e a navegação principal permanece com cinco abas.

O C35 introduz `features/backups`: manifesto do formato lógico versionado,
repositório de exportação e serviço de arquivos Android separado da persistência.
`DatabaseSession.readSnapshot` serializa e mantém a transação de leitura;
o TXT completo é produzido sem alterar o banco. Consulte [backup](backup.md).


O C36 acrescenta a restauração de backups no mesmo esquema lógico:
validação estrita do JSON, reconstrução isolada em SQLite temporário e
resumo anterior à confirmação. A substituição usa a fila de escrita de
`DatabaseSession`, inclui um snapshot de segurança salvo e verificado
antes de alterar dados e é atômica, inclusive na recriação dos triggers
oficiais. O banco não é apagado nem substituído fisicamente. Após o
commit, as telas são remontadas para descartar estados anteriores.

### Primeiro acesso (C38)

A rota da Home verifica o banco com um snapshot de leitura antes de mostrar as
boas-vindas. Somente o banco sem registros, com as cinco categorias iniciais
inalteradas, apresenta o primeiro acesso. Instalações anteriores com qualquer
cadastro ou preferência seguem diretamente à Home; não há migração de esquema.
A confirmação explícita de configuração manual ou de exploração salva apenas
a preferência `first_access_completed` na tabela `settings`, incluída no backup.
O cancelamento da restauração não marca a conclusão. Após restaurar, a
interface é remontada e verifica o conteúdo efetivamente recuperado; um backup
antigo completamente vazio pode voltar a apresentar as boas-vindas.

As configurações permitem acesso direto às entradas e restauração. A edição
não salva é protegida ao sair; a restauração não fica disponível enquanto houver
alterações pendentes. O C37 foi dispensado por decisão do usuário.
