# Ciclos financeiros — C08

A data financeira é civil (`YYYY-MM-DD`), sem hora ou fuso horário. O dia de
início configurado é um inteiro de 1 a 31. Cada ocorrência usa o último dia
válido quando necessário, sem alterar o dia original. O dia 20 é uma sugestão,
não uma configuração gravada automaticamente.

## Regra de classificação

O intervalo é `[start, endExclusive)`: início inclusivo e fim exclusivo.
`endInclusive` é a data anterior ao próximo início. O mês de referência é o
mês civil desse último dia. Por exemplo, com dia 20, o ciclo de fevereiro de
2027 vai de 20/01/2027 até 19/02/2027. A data 20/02 inicia o ciclo seguinte.
Com dia 1, o ciclo coincide com o mês civil.

O identificador estável do ciclo é a data de início. O mês de referência não
é chave única: duas transições podem terminar no mesmo mês. A interface deverá
mostrar também o intervalo de datas para distingui-las. Os limites extremos do
calendário suportado (anos 0001 a 9999) são rejeitados se o intervalo exigir um
limite fora dessa faixa.

## Mudanças de configuração

A primeira regra tem `effectiveFrom: null` e cobre inclusive datas retroativas.
A mudança de dia é prospectiva: entra em vigor na fronteira seguinte da regra
ativa. Nenhum ciclo encerrado ou vigente é encurtado. A primeira vigência nova
começa nessa fronteira e termina na primeira ocorrência do novo dia estritamente
posterior a ela. Exemplo de mudança de 20 para 5 solicitada em 10/02/2027:

| Início | Último dia | Regra |
| --- | --- | --- |
| 20/01/2027 | 19/02/2027 | 20 |
| 20/02/2027 | 04/03/2027 | 5 (transição) |
| 05/03/2027 | 04/04/2027 | 5 |

Mudança para 25 na mesma data cria um período de transição de 20/02 a 24/02.
É possível que dois ciclos terminem em fevereiro. O algoritmo nunca pula dias.
Desde o C13, uma mudança pendente pode ser revisada antes da vigência, mantendo a mesma fronteira. Escolher o dia vigente cancela a mudança pendente.
Antes de permitir alterações com movimentações futuras já cadastradas, será
necessário validar e informar o impacto dessas alterações; não há movimentações
persistidas nesta etapa.

## Persistência

A migração 2 cria `financial_cycle_rules` com dia configurado e início de
vigência. A regra inicial é única; novas vigências são únicas e cronológicas.
O repositório `CycleRuleRepository` usa a fila e as transações do C06.
`initialize(day)` deve ser chamado explicitamente na configuração inicial e
não altera registros existentes. `list()` retorna vazio antes da configuração.
`resolve(date)` exige uma regra inicial existente; `scheduleChange(day,today)`
programa ou revisa a mudança de modo atômico, sem sobrescrever histórico vigente.

Os períodos são derivados deterministicamente das regras versionadas, sem
materializar antecipadamente ciclos vazios ou futuros. No C30, o transporte de caixa é derivado diretamente dos movimentos já
persistidos, sem tabela de ciclos materializados nem lançamentos de transferência.
Consulte [motor financeiro](motor-financeiro.md#transporte-entre-ciclos--c30).

## Testes

Jest verifica o domínio, incluindo transições, datas retroativas e todas as 31
configurações durante dois anos. A integração SQLite usa os módulos TypeScript
compilados para `build/database-tests` e o SQLite real do Node.js. A migração
anterior permanece intacta; testes antigos foram adaptados à nova versão de
esquema, e testes novos verificam a migração real de v1 para v2 e o repositório.
O diretório build é ignorado no Git. O Node.js pode emitir aviso experimental
sobre SQLite; a integração Android continua sendo validada separadamente.
