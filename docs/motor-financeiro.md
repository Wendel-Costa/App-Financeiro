# Motor único de cálculos financeiros — C29/C30

A consulta `FinancialSummaryRepository.snapshot(today)` lê os dados atuais do SQLite
em uma única operação serializada da `DatabaseSession`, sem encadear sessões,
gravar lançamentos, materializar recorrências ou gerar salários. Retorna
`FinancialSummary` ou `null` se não há configuração de ciclo. A data recebida
deve ser a data civil local atual. As edições, exclusões e correções já confirmadas
são refletidas na próxima consulta; não há cache persistido nem migração.

## Contrato de valores

- `flows`: movimentos efetivos do ciclo atual desde o início inclusive até a data
  consultada inclusive (sempre anterior ao fim exclusivo do ciclo).
  Salários recebidos e demais entradas compõem a renda. Resgates são devoluções
  de principal. Consumo e aportes são separados por uso ou não de crédito.
  A quitação é saída de caixa, não novo consumo nem novo aporte.
- `salary`: total previsto para o ciclo inteiro segundo regra e vigência na data
  do recebimento programado, mesmo com geração automática desligada. Competências
  já ocupadas (inclusive canceladas ou recebimento corrigido de data) não entram
  na previsão pendente. A previsão é informativa, nunca saldo recebido.
  Sem regra salarial, o previsto é desconhecido.
- `opening`: saldo inicial informado, não uma receita. Sem registro inicial
  efetivo, o caixa, dinheiro disponível, capacidade de compra conjunta e patrimônio
  ficam desconhecidos (`null`), não zero.
- `budget`: caixa = saldo inicial + entradas + resgates − gastos não crédito
  − quitações efetivas. Disponível em dinheiro = caixa − reservas atuais.
  Comprometido = saídas de caixa dentro do ciclo + reservas; não inclui compras
  pendentes do cartão. A capacidade de compra conjunta é disponível em dinheiro
  + crédito livre, mas não equivale a dinheiro em conta ou patrimônio. Déficits
  em dinheiro permanecem negativos.
- Movimentos retroativos anteriores à data inicial aparecem nos totais brutos do
  ciclo (`flows`), mas não são novamente somados ao caixa; por convenção dos
  commits anteriores, também não integram as saídas acompanhadas em `budget`.
  Assim, `flows.outflowsCents` pode diferir de `budget.outflowsCents` se o início
  do controle estiver no meio do ciclo.
- `fixed`: cobranças já materializadas no ciclo, total previsto, pago, pendente,
  vencido, reservado e pendente no crédito. Apenas reservas não pagas entram no
  disponível. O pagamento de fixo registrado no crédito não cria reserva de caixa.
- `credit`: limites consolidados de cartões ativos, disponibilidade individual
  limitada a zero, excesso explícito e dívida total, inclusive cartões arquivados
  (cujos limites ficam fora do disponível). Crédito não é renda.
- `investments`: aportes, resgates e capital líquido registrados até a data;
  alocações atuais e progresso de metas. Classificar um aporte não cria movimento
  financeiro. Patrimônio acompanhado = caixa + capital líquido − dívida de cartões,
  sem rentabilidade presumida e sem deduzir novamente reservas ou alocações.

O leitor de movimentos e a aritmética em centavos são compartilhados com o
cálculo de caixa já utilizado por faturas, fixos e investimentos. Leitores de
limites, cartões, ocorrências, carteira e metas são reutilizados pelos repositórios
existentes e pela consolidação. O domínio compõe as regras de reserva, limite,
carteira e metas já validadas, sem duplicar fórmulas nas futuras telas.

## Limites do C30

A leitura representa o estado atual, não uma auditoria histórica de revisões de
cartões, metas, alocações ou ocorrências. Para reservas atualizadas, as automações
devem ter reconciliado previamente o ciclo pelo [coordenador central do C31](automacoes-financeiras.md). O transporte de caixa do C30 é calculado, não persistido como lançamento.
O [dashboard (C32)](dashboard.md) utiliza a consulta consolidada e acrescenta consumo por categoria e faturas. A [infraestrutura de relatórios históricos (C33)](relatorios.md) lê os mesmos movimentos e calcula séries por período. A interface e os gráficos ficam para o C34. O banco permanece na versão 18.

## Transporte entre ciclos — C30

A propriedade `carryover` da consulta consolidada distingue saldo informado no
primeiro ciclo (`opening`), saldo assinado vindo de ciclos anteriores
(`carryover`) e saldo desconhecido (`unknown`). A data de início do controle
continua sendo respeitada, inclusive se estiver no meio do período.

`FinancialSummaryRepository.cycleCash(selectedDate, today)` retorna o intervalo
real do ciclo selecionado, o último dia observado, se o ciclo terminou, a
referência de saldo inicial e o transporte do caixa. O ciclo aberto é calculado
até hoje, e o encerrado até seu último dia inclusivo. Ciclos futuros são
rejeitados; sem regra de ciclo, a consulta retorna `null`. O método não calcula
previsões ou o estado histórico de metas, cartões e reservas.

- `previousBalanceCents`: caixa assinado no fechamento anterior (positivo,
  zero ou negativo). É nulo antes do início do controle ou no primeiro ciclo,
  quando `openingAppliedCents` recebe o saldo inicial informado.
- `startingCashCents`: caixa de partida conhecido, inclusive zero. Não é renda.
- `inflowsCents` e `outflowsCents`: recebimentos reais + resgates e saídas
  em dinheiro no trecho acompanhado do ciclo, respectivamente.
- `priorSurplusUsedCents`: mínimo entre o saldo anterior positivo e as
  saídas efetivas; novos recebimentos só são atribuídos às saídas após esse
  saldo. `priorSurplusRemainingCents` é o restante.
- `priorDeficitCoveredCents`: mínimo entre o déficit anterior e as entradas
  efetivas de caixa; `priorDeficitRemainingCents` mantém o déficit anterior
  não compensado. Novas saídas podem aumentar o déficit final.
- `closingCashCents`: caixa de partida + entradas efetivas de caixa − saídas.
  No ciclo aberto, representa o saldo até a consulta, não uma previsão.
  Este valor é a base do transporte para o ciclo seguinte.
- Na consulta consolidada, `reservedFromPriorSurplusCents` atribui reservas
  vigentes ao restante do saldo anterior positivo, até o limite deste.
  `priorSurplusAvailableCents` desconta essa atribuição provisória. Reservas
  não são novas despesas e nunca alteram o caixa transportado. Se forem
  pagas, a saída efetiva é contabilizada uma vez, na data real do pagamento.

As atribuições são agregadas por ciclo; não simulam ordem intradiária, contas
bancárias ou transferências bancárias reais. Crédito livre e salário previsto
não são transportados como caixa. Compras no crédito somente afetam o caixa
na quitação; aportes à vista e resgates entram normalmente. Sem saldo inicial
efetivo, os valores de posição e atribuição são nulos, não zero.

Exemplo: saldo anterior de R$ 500, entradas de R$ 3.200, Pix de R$ 300 e reserva
de R$ 100. São consumidos R$ 300 do saldo anterior e provisoriamente reservados
mais R$ 100, restando R$ 100 dele livres. Após um aporte à vista de R$ 1.000,
todo o saldo anterior foi consumido, o caixa é R$ 2.400 e o dinheiro disponível
é R$ 2.300. O transporte considera apenas caixa, não a soma de caixa e crédito.

Cada leitura usa os movimentos vigentes e o saldo inicial do SQLite.
Corrigir data ou valor, cancelar, desfazer uma quitação ou ajustar o saldo
inicial altera o resultado dos ciclos afetados e de todos os seguintes.
Ciclos vazios preservam o saldo de fechamento anterior. Não há tabela de
transportes, fechamento irreversível, automação nova, lançamento duplicado ou
cache a invalidar. O resultado histórico é recalculado com as correções
conhecidas hoje, e não com uma fotografia do que era conhecido naquela data.

## Validação

Os testes Jest cobrem classificação de movimentos, centavos seguros, déficits e
previsão conforme vigência. Os testes SQLite executam operações reais e comparam
o caso integrado de referência com os repositórios anteriores, além de saldo
desconhecido, correção retroativa, quitação/estorno, crédito arquivado, metas,
resgates, reservas e leituras repetidas sem gravações.

O C30 acrescenta testes de transporte positivo e negativo, saldo desconhecido,
ciclos vazios, alterações de fronteira, reabertura, correções retroativas,
resgates e atribuição de reservas sem gravações adicionais.
