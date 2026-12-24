# Banco de dados — C06

O Financeiro usa `expo-sqlite` para armazenar dados localmente. O arquivo
`financeiro.db` é criado no diretório padrão de bancos do aplicativo Android.
Não é distribuído um banco preenchido; nenhum dado pessoal é incluído no Git.

## Inicialização e esquema

`DatabaseProvider` abre uma conexão nova, configura WAL, espera até cinco segundos
por bloqueios e habilita chaves estrangeiras antes de iniciar a migração.
Somente depois de uma inicialização bem-sucedida são renderizadas as rotas.
Uma falha de inicialização permite tentar novamente, sem excluir o banco.

`src/core/database/database.ts` contém o catálogo ordenado de migrações.
`schema_migrations` registra a versão, o nome e o instante de aplicação.
A versão 1 cria `settings` (chave textual única, valor textual, timestamp).
A versão 2 cria `financial_cycle_rules` para persistir o dia inicial e as vigências
das regras dos ciclos; veja [ciclos financeiros](ciclos-financeiros.md).
Não são criadas preferências ou transações fictícias. As regras financeiras e
suas tabelas específicas serão implementadas nos commits correspondentes.

| Tabela | Campos |
| --- | --- |
| schema_migrations | version (PK), name, applied_at |
| settings | key (PK), value, updated_at |
| financial_cycle_rules | id (PK), start_day, effective_from |

A inicialização lê e valida o histórico dentro de uma transação `BEGIN IMMEDIATE`.
Migrações pendentes e seus registros são aplicados atomicamente. Uma falha reverte
as alterações; versões desconhecidas ou históricos divergentes são rejeitados.
Migrações publicadas nunca devem ser alteradas: adicionar a próxima versão em
ordem, com nome estável. Não usar operações destrutivas sem estratégia de preservação.

## Acesso pelos módulos

`useDatabase()` retorna uma `DatabaseSession`. `read` recebe um executor de
consultas e `transaction` recebe um executor de comandos e consultas. As operações
são enfileiradas na mesma conexão para impedir que consultas concorrentes sejam
incorporadas acidentalmente a uma transação. A conexão mantém a configuração de
chaves estrangeiras durante as transações. Não expor a conexão nativa a consumidores,
não guardar o executor fora do callback, não iniciar transações aninhadas e não
chamar métodos da sessão dentro de callbacks da própria sessão. SQL com dados
variáveis deve utilizar parâmetros. `execAsync` é reservado a SQL estático confiável.
Em caso de falha de rollback, a sessão deixa de aceitar operações; não apagar dados.

## Testes

- `npm run test:database`: integração com SQLite real em arquivos temporários,
  usando o SQLite nativo do Node.js 22 e código TypeScript compilado para
  `build/database-tests`. Os testes usam apenas dados sintéticos.
- `npm test`: testes de interface e navegação; o provedor nativo é substituído
  por um mock apenas na suíte de navegação.
- `npm run check`: formatação, lint, tipos, Jest e integração SQLite.

A integração desktop verifica o mesmo código TypeScript e o SQL, mas não a ponte
nativa do Expo. Validar abertura, fechamento e reabertura no Android físico.
O armazenamento no Expo Go é de desenvolvimento e não é o banco do APK final.

## Limitações da etapa

Ainda não existem CRUDs financeiros, migração da planilha ou backups. A estrutura
SQLite não implica criptografia dos dados em repouso. O teste final de persistência
com registros reais do aplicativo será realizado após implementar o primeiro CRUD.

## Atualização C09 — versão 3

A migração `salary_settings` cria regras salariais com `effective_from` único, `amount_cents` inteiro positivo, `receipt_day` entre 1 e 31 e `auto_generate` booleano representado por 0 ou 1. As preferências gerais de automação são persistidas na tabela `settings` com chave `financial_automations`. A migração preserva as tabelas e registros anteriores. Consulte `configuracoes-financeiras.md` para a política de vigência.

## Atualização C10 — versão 4

A migração `categories` cria `categories(id, name, name_key, archived)`, com
identificador estável, chave de nome normalizada única e arquivamento lógico.
Insere as cinco categorias iniciais somente na migração. Veja [categorias](categorias.md).

## Atualização C11 — versão 5

A migração `accounts` cria `accounts(id, name, name_key, archived)` sem dados
iniciais. Identificadores são estáveis; arquivamento não remove registros.
As referências dos módulos futuros devem preservar contas arquivadas no histórico.

## Atualização C12 — versão 6

A migração `income_and_opening_balance` acrescenta a referência opcional
`salary_settings.account_id`, cria `opening_balance` (linha única com data de
início e saldo assinado), `income` (valores positivos em centavos, conta opcional,
competência salarial única, origem e cancelamento lógico) e índice por data.
Não insere entradas nem saldo fictícios. O saldo inicial é separado de receita.
Veja [entradas e saldo inicial](entradas-e-saldo-inicial.md).

## Atualização C13 — versão 7

A migração `expenses` cria os registros originais de gastos, com chaves estrangeiras para categorias e contas, valores inteiros positivos, cancelamento lógico e índices por data, categoria e conta. Nenhum gasto inicial é criado. Consulte [gastos](gastos.md).

## Atualização C16 — versão 8

A migração `expense_templates` cria modelos reutilizáveis com modos por campo,
favoritos e posições de ordenação. Categoria e conta usam chaves estrangeiras.
A migração não cria lançamentos nem altera os gastos existentes. Os registros
originados de modelos usam a mesma tabela `expenses`, com origem `template`.
Excluir um modelo não remove os gastos gerados. Consulte [gastos rápidos](gastos-rapidos.md).

## C17 — nomes fixos e cartões

A migração 9 reconstrói a tabela de modelos de gastos rápidos, preservando identificadores, campos, favoritos e ordem, e substitui o nome duplo pelo nome fixo do gasto. A migração 10 cria a tabela `credit_cards`, com referências às contas, limite em centavos, dias de fechamento e vencimento, preferências de fechamento e pagamento automático, cor opcional e arquivamento lógico. Nenhuma fatura ou compra é criada nesta etapa. Veja [cartões](cartoes.md).

## C18 — ciclos de crédito e faturas

A migração 11 cria `credit_invoices` com cartão, intervalo civil de compras, fechamento, vencimento, data de pagamento inicialmente nula e identificador estável. Acrescenta `expenses.invoice_id` com chave estrangeira e CHECK exigindo vínculo exclusivamente em compras no crédito. Os gastos comuns e cartões existentes são preservados. Faturas e compras são gravadas juntas em uma transação. O total da fatura é derivado dos gastos ativos vinculados; cancelamentos não somam, e faturas vazias não são exibidas. Consulte [faturas](faturas.md).

## C19 — limites e modelos no crédito

A migração 12 recria a tabela de modelos com referência opcional de cartão e modos fixo, variável e sugerido. Preserva IDs, nomes, valores, favoritos, ordem e referências anteriores. Acrescenta gatilhos SQLite para bloquear compras acima do limite comprometido e a redução indevida do limite do cartão. O limite utilizado considera as compras ativas de todas as faturas não pagas; a edição desconta o compromisso do próprio lançamento. A consulta de Gastos por ciclo exclui compras no crédito, sem apagar nenhuma linha. O registro de pagamento é responsabilidade do C20.

## C20 — pagamentos de faturas

A migração 13 cria `invoice_payments`, com eventos imutáveis de registro manual ou automático, correção e reversão. Cada evento mantém valor em centavos, conta, data efetiva, início do ciclo e instante de gravação. Uma reversão referencia a quitação original pelos dados vigentes e pela sequência de eventos da fatura. A visão `active_invoice_payments` considera apenas a última versão por fatura e omite reversões. Use essa visão nas agregações de caixa, nunca a soma do histórico inteiro.

O app verifica a versão e o total no momento da gravação. Um gatilho atualiza `credit_invoices.paid_on` na mesma transação do evento. Compras quitadas ficam protegidas contra edição ou exclusão. A migração não inventa quitações. A reconciliação verifica as preferências atuais e processa os vencimentos em ordem, excluindo faturas com qualquer evento anterior. Assim, nem um pagamento manual nem uma reversão são sobrescritos pela automação. Veja [faturas](faturas.md).

## C22 — recorrências de gastos fixos

A migração 14 cria `fixed_expenses`, identidade do compromisso mensal, e
`fixed_expense_revisions`, histórico completo com valor em centavos, referências
a categoria, conta e cartão, calendário, estado e preferência de pagamento.
A visão `current_fixed_expenses` consulta a última revisão. As revisões são
protegidas contra edição, exclusão e inserção fora de ordem; a exclusão do
compromisso é lógica. A migração não altera lançamentos, faturas ou pagamentos
existentes e não gera cobrança automática. Veja [gastos fixos](gastos-fixos.md).

## C23 — ocorrências e reservas de gastos fixos

A migração 15 adiciona `fixed_expense_occurrences` e a visão
`fixed_expense_schedule`. A chave única combina identificador do compromisso e
competência civil. A referência composta mantém a revisão ligada ao compromisso
correto. Cada ocorrência pode ter vários pagamentos históricos em `expenses`,
com um único pagamento ativo, protegido por índice parcial. Os campos novos
`fixed_occurrence_id` e `fixed_action` identificam a ocorrência e a forma de
registro. Os gatilhos sincronizam baixa e reversão com o lançamento correspondente.

A preferência de reserva fica na ocorrência. A visão calcula `reservedCents`
apenas para pendências fora do crédito com reserva ativada. A chave de
configuração `fixed_expenses_auto_from` indica desde quando a opção global
de registro automático pode confirmar cobranças. A migração não cria exemplos
nem pagamentos. Consulte [gastos fixos](gastos-fixos.md).

## C24 — interface de gastos fixos

Sem nova migração. A edição de dados e situação da recorrência utiliza uma
única transação e revisão esperada. A previsão de ciclo futuro usa leitura
do histórico e das competências fixadas, não grava ocorrências nem pagamentos.
As ações individuais conservam os gatilhos, transações e proteções da migração 15.

## C25 — aportes e resgates

A migração 16 cria `investment_redemptions` com FK para `expenses.id` e
`accounts.id`, versão, datas, centavos positivos e cancelamento lógico.
O aporte continua sendo uma única linha `expenses.kind='investment'`.
Gatilhos protegem o vínculo, capital disponível, data de origem e histórico.
Não são alteradas migrações anteriores nem criados registros financeiros
automáticos. A consulta de caixa passa a incluir resgates ativos como devolução
de capital, sem alteração da tabela `income`. Veja [investimentos](investimentos.md).


## Atualização C27 — versão 17

A migração 17 cria `investment_goals` com identificador, nome,
`target_cents` inteiro positivo e seguro, `due_date` civil opcional,
observações, situação (active, archived, deleted), versão e timestamps.
A exclusão é lógica e irreversível pela interface; gatilhos impedem a
exclusão física, alterações em registros excluídos, troca de identidade
e atualizações sem incremento de versão. O repositório verifica a versão
esperada em transação, evitando sobrescritas concorrentes. Não há
movimentação, reserva ou alocação vinculada ao cadastro nesta etapa.
A migração preserva as tabelas anteriores e não cria metas iniciais.


## Atualização C28 — versão 18

A migração 18 cria `investment_allocations` (id sequencial, contribution_id,
goal_id, amount_cents inteiro seguro não negativo, version, created_at,
updated_at) com par aporte/meta único e chaves estrangeiras. Zero mantém
a identidade do vínculo, sem alocação ativa. A visão
`investment_allocation_capacity` calcula o principal remanescente de cada
aporte, sem duplicar movimentos. Gatilhos impedem ultrapassar o principal,
vincular a aporte ou meta indisponível e excluir fisicamente vínculos.
Reduções por resgate, correção ou cancelamento de aporte preservam os
vínculos mais antigos (ordem do id); arquivar/excluir meta zera seus vínculos
na mesma transação. Aumentos de capital não restauram automaticamente
alocações antigas. Nenhum gasto, renda, pagamento ou reserva é criado pela
alocação. A migração não cria vínculos fictícios nem altera dados anteriores.
