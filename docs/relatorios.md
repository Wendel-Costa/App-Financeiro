# Relatórios financeiros — C33 e C34

O C33 introduziu as consultas em `src/features/reports`. O C34 integra a interface
e os gráficos ao mesmo módulo, sem alterar consultas, tabelas ou migrações.
Não há dependências novas nem dados de exemplo no aplicativo.

## Contrato de leitura

`FinancialReportRepository` usa a mesma `DatabaseSession` dos demais
repositórios. Métodos assíncronos:

- `forCycle(selectedDate, today, grouping = 'day')`: resolve o ciclo
  financeiro que contém a data selecionada, conforme a regra e sua vigência.
  Retorna `null` se ainda não há regra. Um ciclo futuro é rejeitado.
- `forPeriod(from, through, today, grouping = 'month')`: intervalo
  personalizado, inclusive nas duas pontas. Aceita data inicial igual à final.
  Não exige ciclo configurado, exceto para agrupamento por ciclos.

As datas são civis locais YYYY-MM-DD. A data final solicitada pode estar
no futuro se o início já tiver sido alcançado. Nesse caso `period.through`
é limitado a hoje, `period.requestedThrough` mantém o fim pedido e
`period.truncated` informa que o intervalo foi recortado. Um intervalo
totalmente futuro ou invertido é rejeitado. A seleção por ciclo usa os
limites reais (início inclusivo e fim exclusivo no domínio de ciclos),
convertendo o fim em último dia inclusivo para a consulta.

O agrupamento pode ser `day` (dias), `month` (meses civis) ou `cycle` (ciclos
financeiros). A série é ordenada, sem lacunas nem sobreposição, incluindo
trechos sem movimentos, com recortes nas extremidades do período.
Nos pontos por ciclo a propriedade `cycle` identifica o ciclo completo,
inclusive os ciclos curtos de transição. Para limitar o custo de renderização
e memória, cada solicitação admite até 400 pontos. Para períodos mais longos,
o consumidor deve escolher agrupamento maior ou reduzir o intervalo. Não há
uma data inicial arbitrária imposta pelo relatório.

Todos os valores monetários são centavos inteiros seguros.

## Campos do resultado

| Campo | Significado |
| --- | --- |
| `period` | Limites pedidos e realizados, data de referência, identificação do ciclo quando selecionado |
| `grouping` | Granularidade solicitada |
| `flows` | Movimentos efetivos do intervalo, com as mesmas categorias do motor financeiro |
| `cash` | Caixa de abertura e fechamento, início do trecho acompanhado e fluxos de caixa desse trecho |
| `series` | Pontos cronológicos com limites inclusivos, `flows`, `cash` e ciclo quando aplicável |
| `categories` | Consumo por categoria, ordenado do maior valor ao menor |
| `paymentMethods` | Uma linha por forma de compra, inclusive zeros, com consumo e aporte separados |
| `forecast` | Previsão separada, somente quando foi selecionado explicitamente o ciclo atual; `null` em outros casos |

A leitura utiliza os mesmos classificadores de movimentos da Home. O consumo
inclui compras fora e dentro do crédito por data da compra; não inclui
aportes, resgates ou quitações. Os agrupamentos de consumo incluem categorias
arquivadas com seus nomes vigentes, mas não registros cancelados.
O agrupamento por forma de pagamento abrange débito, crédito, Pix, dinheiro
e boleto, separando consumo e aporte. Não atribui formas de pagamento
a entradas, resgates ou quitações. Uma quitação aparece uma vez no fluxo
de caixa, por data efetiva, usando somente o pagamento vigente.

## Caixa e dados desconhecidos

`flows` contém a atividade bruta do período, incluindo eventuais registros
explícitos anteriores ao início do controle. O caixa tem outra semântica:
a atividade anterior ao saldo inicial já está refletida nesse valor, e não
pode ser descontada ou somada outra vez.

- `cash.openingCents`: caixa no início do intervalo, antes dos movimentos
  desse dia; nulo se o saldo inicial ainda não era efetivo.
- `cash.closingCents`: caixa ao fim do trecho observado, nulo quando não
  existe saldo inicial efetivo.
- `cash.trackedFrom`: primeira data do trecho de caixa acompanhado,
  ou nulo sem abertura efetiva.
- `cash.trackedOpeningCents`: caixa conhecido no início do trecho acompanhado
  (pode ser uma abertura no meio do período).
- `cash.trackedInflowsCents`: receitas efetivas e resgates do trecho acompanhado.
- `cash.trackedOutflowsCents`: saídas efetivas do trecho acompanhado.
- `cash.trackedChangeCents`: entradas de caixa menos saídas de caixa
  no trecho acompanhado, não necessariamente igual a `flows.cashChangeCents`.

Sem abertura efetiva, todos os campos de caixa são nulos; as movimentações
brutas continuam disponíveis. Zero informado não é confundido com ausência.
Um período que começa antes da abertura e termina depois pode ter caixa
inicial desconhecido e caixa final conhecido. Cada ponto da série transporta
o fechamento conhecido para o trecho seguinte, inclusive déficits.

A previsão é um bloco distinto dos movimentos: no ciclo aberto, contém a
previsão salarial por competência e o resumo de ocorrências fixas já
materializadas, conforme as regras do C29/C31. Não constitui renda ou saída
realizada. A leitura não materializa fixos nem cria salários. Antes de uma
reconciliação, a previsão dos fixos pode estar incompleta; a interface do C34
deverá usar o coordenador existente quando necessário.

A consulta não fornece snapshots históricos de reservas, metas, limites
ou posições patrimoniais mutáveis. O resultado histórico é reconstruído com
os movimentos e as correções hoje conhecidos.

## Integridade e desempenho

Uma leitura serializada por relatório. O leitor de caixa retorna os movimentos
do intervalo já lido; os pontos cronológicos são particionados em memória,
sem repetir consulta de histórico para cada ponto. O agrupamento de categorias
é compartilhado com a Home. SQL parametrizado, sem escrita, cache persistido
ou automação implícita; nenhum cálculo de posição é duplicado na UI.

Os testes cobrem datas inválidas, períodos personalizados, ano bissexto,
transições de ciclo, meses curtos, limites de pontos, abertura desconhecida
ou no meio do período, déficits, dias vazios, categorias arquivadas,
cancelamentos, aportes, resgates, pagamentos em outro ciclo, correções,
estornos e equivalência com a Home. Uma consulta é testada sob
`PRAGMA query_only=ON` para comprovar que nenhuma escrita é necessária.


## Interface e gráficos — C40

A Home abre a rota `/relatorios` pelo ícone de gráfico. O relatório offline permite
consultar ciclos com dados ou períodos personalizados inclusivos, usando o
calendário nativo. A visualização agrupa a evolução por dia, mês ou ciclo.

- O cartão verde exibe dinheiro disponível no fim do período acompanhado,
  salário recebido, outras entradas (se houver), fixos, total gasto e aportes.
  Resgates aparecem quando existentes; crédito livre é uma posição atual,
  exibida apenas quando o fim observado é hoje.
- Total gasto inclui fixos pagos ou pendentes pelo vencimento, gastos comuns
  fora do crédito e a parte não fixa das faturas quitadas. O valor monetário
  disponível continua baseado nos movimentos efetivos e reservas aplicáveis;
  esses dois indicadores respondem a perguntas diferentes.
- Consumo por categoria e compras por forma de pagamento usam a data da compra.
  Permitem barras, pizza e colunas; itens de valor zero não aparecem.
- Evolução: colunas de total gasto por intervalo e linha do dinheiro disponível
  ao fim de cada intervalo, inclusive zero e déficits. Saldo desconhecido
  não é inventado. Fixos a vencer no intervalo escolhido entram no total e
  são identificados abaixo do gráfico, que termina hoje.
- Sete pontos por página, seleção para conferir data e valor preciso, escala
  constante ao navegar. A linha reconstrói os saldos dos registros hoje
  conhecidos; não é uma série de snapshots históricos imutáveis.

Os gráficos usam SVG nativo; centavos permanecem inteiros e somente a geometria
usa frações. O coordenador mantém a reconciliação periódica, mas não publica
eventos repetidos sem alterações. A tela preserva a seleção de gráfico durante
uma atualização real e descarta respostas de consultas antigas.

### Validação manual no Android

1. Abrir Relatórios pela Home e navegar entre ciclos e períodos personalizados.
2. Alternar entre barras, pizza e colunas nos dois grupos; conferir legendas e
   paginação, sem meios de pagamento de valor zero.
3. Conferir fixos pendentes/pagos, faturas, aportes e salário com a Home.
4. Verificar quedas e aumentos do dinheiro disponível e dias sem movimentação.
5. Aguardar mais de um minuto com uma visualização selecionada: não deve mudar.
6. Registrar uma movimentação e voltar ao relatório; o resultado deve refletir
   os dados atualizados.

## Navegação a partir do C39

A consulta de vizinhos considera datas de entradas, despesas, aportes, resgates, quitações, abertura e vencimentos de fixos pendentes ou pagos. A navegação pula intervalos sem dados. Os gráficos por ciclo preservam o transporte de saldo, mas omitem trechos sem abertura, compromisso fixo ou movimento efetivo. Um saldo carregado sozinho não cria um ponto. Os gráficos diários e mensais continuam mostrando os intervalos completos.

Gastos considera a lista fora do crédito. Investimentos usa aportes e resgates. Fixos também permite previsão futura com vencimentos, sem gravar pagamentos. As datas completas usam o calendário nativo do Android.


## Ajustes C41

Compras por forma de pagamento mostra apenas o valor consolidado (consumo +
aportes) e sua participação no total; o detalhamento por tipo continua nos
dados, mas não ocupa espaço na legenda de nenhum dos três modos.

A evolução do dinheiro disponível mantém linhas entre valores consecutivos
conhecidos. Se houver apenas um valor na página ou uma medida isolada entre
valores desconhecidos, apresenta uma coluna a partir do eixo zero, acima dele
para saldo positivo e abaixo para déficit. Zero conhecido recebe um marcador
horizontal no eixo; saldo desconhecido não recebe coluna nem ligação.
A escala continua comum a todas as páginas. Nenhum ponto ou data futura é
fabricado para desenhar uma linha. Os testes incluem os quatro estados de um
saldo isolado e uma série com paginação.
