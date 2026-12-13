# Gastos — C13

A migração 7 cria a tabela `expenses`, inicialmente vazia. Cada movimentação original tem UUID, data civil, nome, categoria, forma de pagamento, valor positivo em centavos inteiros, conta condicional, descrição, tipo, origem e timestamps. Cancelamento lógico preserva identidade. Categorias e contas são chaves estrangeiras; referências arquivadas permanecem no histórico, mas novas referências devem ser ativas.

`ExpenseRepository` oferece cadastro, consulta, edição e cancelamento em operações serializadas. A classificação do ciclo é derivada da data e das regras versionadas, sem gravar totais redundantes. `listForCycle` retorna total dos registros ativos no intervalo inclusivo/exclusivo; não representa saldo real nem orçamento consolidado. A data do gasto efetivo não pode ser futura; despesas previstas serão tratadas separadamente. Registros retroativos explícitos são aceitos. Uma regra de ciclo precisa estar configurada antes do cadastro.

O domínio define as cinco formas de pagamento e distingue consumo de investimento. Nesta etapa, o repositório manual só aceita gastos comuns sem crédito; crédito e investimentos exigirão suas operações atômicas específicas nos commits correspondentes. Não há lançamento automático de despesa, dados fictícios ou interface nova de gastos. C14 introduzirá cadastro, listagem e detalhes.

As mudanças pendentes do ciclo podem ser revistas ou canceladas antes da vigência; a classificação das despesas históricas permanece intacta. Testes de integração usam SQLite do Node e não substituem a validação nativa do Expo.
