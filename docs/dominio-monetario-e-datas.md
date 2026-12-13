# Domínio monetário e datas financeiras

## Escopo do C07

Este commit introduz funções puras em `src/core/money/money.ts` e
`src/core/dates/dates.ts`. Não altera o banco de dados, as rotas ou a interface.
Os módulos não dependem de React Native, Expo ou SQLite.

## Valores monetários

O tipo `Cents` representa valores monetários em centavos inteiros. É um alias
numérico; as funções de domínio validam os valores em tempo de execução.
São aceitos inteiros seguros de -9.007.199.254.740.991 a 9.007.199.254.740.991.
Saldos podem ser negativos; gastos, aportes e entradas utilizarão a validação
positiva apropriada quando suas regras forem implementadas.

| Função | Responsabilidade |
| --- | --- |
| `isCents`, `assertCents` | Validar inteiro seguro |
| `requirePositiveCents` | Exigir valor maior que zero |
| `requireNonNegativeCents` | Exigir valor maior ou igual a zero |
| `parseBRL` | Converter texto em reais para centavos |
| `formatBRL` | Apresentar centavos no formato brasileiro |
| `addCents`, `subtractCents`, `sumCents` | Operações com verificação de operandos e resultado |

Exemplos de entrada e saída:

- `parseBRL('12,90')` resulta em `1290`.
- `parseBRL('R$ 1.000,00')` resulta em `100000`.
- `parseBRL('0,01')` resulta em `1`.
- `formatBRL(-15050)` resulta em `-R$ 150,50`.
- `addCents(10, 20)` resulta em `30`.

A conversão aceita separador decimal vírgula, agrupamento opcional de milhares
com ponto, prefixo opcional R$ e sinal negativo antes do prefixo. Aceita zero,
uma ou duas casas decimais. Entradas ambíguas como `12.90` e valores com três
casas decimais são rejeitados; não há arredondamento silencioso. A formatação
separa os dígitos dos centavos diretamente para evitar perda de precisão em
valores grandes. Operações que excedam a faixa segura, inclusive em resultados
intermediários de somas, são rejeitadas. O SQLite deverá receber os centavos
inteiros, nunca a string de apresentação.

## Datas financeiras

`FinancialDate` é uma string validada no formato `YYYY-MM-DD`, com anos de
0001 a 9999. O tipo distingue datas financeiras de strings arbitrárias no
TypeScript; dados vindos de formulários, SQLite e arquivos devem ser validados
em tempo de execução. Timestamps de auditoria são conceitos distintos.

| Função | Responsabilidade |
| --- | --- |
| `makeFinancialDate`, `parseFinancialDate`, `isFinancialDate` | Criar e validar datas |
| `getDateParts`, `formatDateBR` | Extrair partes e apresentar DD/MM/YYYY |
| `todayLocal` | Obter o dia civil local do dispositivo |
| `isLeapYear`, `daysInMonth` | Calendário gregoriano |
| `compareDates`, `daysBetween` | Comparar e medir distâncias civis |
| `addDays` | Deslocar uma data em dias |
| `shiftMonth` | Deslocar um par ano/mês |
| `dateInMonth`, `addMonths` | Determinar ocorrências em meses de duração variável |

O cálculo de diferenças e deslocamentos em dias usa UTC exclusivamente como
representação intermediária de um calendário. Não converte datas financeiras
em instantes locais ou timestamps persistidos. A data de hoje é obtida pelos
componentes locais do relógio, não por `toISOString()`.

### Dias recorrentes

O dia configurado deve permanecer separado da ocorrência efetiva. Para uma
configuração de dia 31:

| Mês | Ocorrência |
| --- | --- |
| Janeiro/2027 | 2027-01-31 |
| Fevereiro/2027 | 2027-02-28 |
| Março/2027 | 2027-03-31 |
| Abril/2027 | 2027-04-30 |
| Fevereiro/2028 | 2028-02-29 |

Utilize `dateInMonth(ano, mes, diaConfigurado)` ou
`addMonths(data, deslocamento, diaConfigurado)` para recorrências.
Sem o terceiro argumento, `addMonths` usa o dia da data recebida; isso é útil
para deslocamentos pontuais, mas não deve substituir o dia original de uma
regra recorrente.

Os ciclos financeiros, incluindo identificação de competências, serão
implementados no C08. As regras de salário, faturas e gastos fixos utilizarão
estas funções nas respectivas etapas.

## Testes

Os testes unitários ficam em `tests/unit/`. São executados pelo Jest existente,
sem novas dependências, e integram sua cobertura. Os testes do SQLite do C06
continuam no executor Node.js e não integram automaticamente a cobertura Jest.

    npm run check
    npm run test:coverage

A validação no ambiente do projeto permanece necessária antes do commit.
