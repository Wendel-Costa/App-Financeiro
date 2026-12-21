# Configurações financeiras — C09

## Escopo

A página interna de configurações permite salvar o dia de início do ciclo, o valor e dia de recebimento do salário e preferências de automação. Os dados são armazenados no SQLite, sem gerar movimentações financeiras nesta etapa. Nenhum valor salarial é preenchido automaticamente.

## Ciclo financeiro

A primeira regra deve ser confirmada explicitamente. O dia 20 é apenas uma sugestão. Mudanças posteriores entram em vigor no próximo início de ciclo calculado pela regra vigente. Desde o C13, uma mudança pendente pode ser substituída ou cancelada (selecionando o dia vigente) antes de entrar em vigor. O período atual e a data da mudança são exibidos.

## Salário

`salary_settings` armazena regras versionadas pela data financeira de vigência. A primeira configuração entra em vigor na data local de gravação; mudanças posteriores entram em vigor no dia seguinte. Uma alteração ainda não vigente pode ser substituída, mas regras vigentes e registros anteriores não são reescritos. Valor positivo em centavos seguros, dia inteiro de 1 a 31, geração automática habilitada por sugestão após salvar a primeira configuração. O dia do salário independe do ciclo. A conta de recebimento será integrada após o módulo de contas (C11/C12).

O futuro motor de entradas deverá usar a regra vigente na data do evento, impedir duplicidade por competência salarial e não gerar entradas anteriores à primeira configuração. Nenhum salário previsto será contado como saldo. O tratamento de dias inexistentes utiliza o domínio de datas do C07.

## Automações

A chave `financial_automations` da tabela `settings` guarda as preferências de pagamento automático de faturas, reserva de gastos fixos na virada do ciclo e registro automático de pagamentos de gastos fixos. Os padrões são, respectivamente, ligado, ligado e desligado. No C20, o registro automático de faturas depende também da preferência do cartão. A próxima verificação inclui pendências vencidas de cartões e contas de pagamento ativos. O app não movimenta dinheiro no banco. Consulte [faturas](faturas.md).

## Migração

A migração 3 cria `salary_settings`, sem remover ou modificar dados existentes. Restrições SQLite validam valores, dias e flags. O repositório valida datas, vigências e tipos; escritas são parametrizadas e transacionais. `tsconfig.database-tests.json` inclui o repositório para execução dos testes SQLite no Node.

## Correção de navegação Android

A barra inferior possui altura de conteúdo de 64 unidades lógicas mais a margem segura inferior fornecida por `useSafeAreaInsets`. O padding inferior usa a mesma margem, mais 4 unidades de espaçamento. Isso reserva espaço para a navegação de sistema em modo edge-to-edge, sem depender de um modelo específico de celular. A tela interna de configurações também utiliza a margem segura inferior. A validação final deve ocorrer em dispositivo físico, em navegação de três botões e por gestos, quando disponíveis.

## Validação

Os testes unitários verificam valores, vigências e padrões; testes de interface verificam a configuração de ciclo e sua validação; testes com SQLite real verificam a migração, preservação, reabertura e validação de registros. O C12 implementou entradas, saldo inicial e salário automático. A centralização das automações está prevista para o C31.
