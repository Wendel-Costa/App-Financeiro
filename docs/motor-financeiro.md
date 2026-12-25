# Motor único de cálculos financeiros — C29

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

## Limites do C29

A leitura representa o estado atual, não uma auditoria histórica de revisões de
cartões, metas, alocações ou ocorrências. Para reservas atualizadas, as automações
existentes devem ter reconciliado previamente o ciclo; a centralização desse
processo pertence ao C31. Não há transferência explícita entre ciclos (C30),
dashboard (C32), nem relatórios históricos (C33). O banco permanece na versão 18.

## Validação

Os testes Jest cobrem classificação de movimentos, centavos seguros, déficits e
previsão conforme vigência. Os testes SQLite executam operações reais e comparam
o caso integrado de referência com os repositórios anteriores, além de saldo
desconhecido, correção retroativa, quitação/estorno, crédito arquivado, metas,
resgates, reservas e leituras repetidas sem gravações.
