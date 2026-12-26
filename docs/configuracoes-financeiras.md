# Configurações financeiras — C09

## Escopo

A página interna de configurações permite salvar o dia de início do ciclo, o valor e dia de recebimento do salário e preferências de automação. Os dados são armazenados no SQLite, sem gerar movimentações financeiras nesta etapa. Nenhum valor salarial é preenchido automaticamente.

## Ciclo financeiro

A primeira regra deve ser confirmada explicitamente. O campo começa vazio e pede um dia de 1 a 31. Mudanças posteriores entram em vigor no próximo início de ciclo calculado pela regra vigente. Desde o C13, uma mudança pendente pode ser substituída ou cancelada (selecionando o dia vigente) antes de entrar em vigor. O período atual e a data da mudança são exibidos.

## Salário

`salary_settings` armazena regras versionadas pela data financeira de vigência. A primeira configuração entra em vigor na data local de gravação; mudanças posteriores entram em vigor no dia seguinte. Uma alteração ainda não vigente pode ser substituída, mas regras vigentes e registros anteriores não são reescritos. Valor positivo em centavos seguros, dia inteiro de 1 a 31, geração automática sempre habilitada (C40). O dia do salário independe do ciclo. O seletor de recebimento permite criar e selecionar uma conta sem sair do formulário. Salve o salário para gravar o vínculo.

O motor de entradas usa a regra vigente na data do evento, impedir duplicidade por competência salarial e não gerar entradas anteriores à primeira configuração. Nenhum salário previsto será contado como saldo. O tratamento de dias inexistentes utiliza o domínio de datas do C07.

## Automações

A chave `financial_automations` preserva o formato dos backups anteriores. Em cadastros novos, a quitação de faturas e a reserva de fixos começam ligadas. O registro automático de cada fixo começa desligado. O ícone de informação explica o efeito de cada opção.

- **Faturas** — um único controle para todos os cartões. Se houver cartão antigo com `auto_pay=0`, inclusive arquivado, o controle aparece desligado. Ativar e salvar inclui vencidas elegíveis e normaliza os cartões na mesma transação. Estornos não são refeitos.
- **Reserva** — separa os fixos pendentes fora do crédito. Uma reserva não registra a saída.
- **Registro do fixo** — o controle fica no próprio gasto. A chave antiga só orienta a leitura de cadastros legados sem data individual. Consulte [gastos fixos](gastos-fixos.md).
- **Salário** — o recebimento previsto só entra no caixa após o lançamento. As automações registram fatos locais e não movimentam o banco.

## Migração

A migração 3 cria `salary_settings`, sem remover ou modificar dados existentes. Restrições SQLite validam valores, dias e flags. O repositório valida datas, vigências e tipos; escritas são parametrizadas e transacionais. `tsconfig.database-tests.json` inclui o repositório para execução dos testes SQLite no Node.

## Correção de navegação Android

A barra inferior possui altura de conteúdo de 64 unidades lógicas mais a margem segura inferior fornecida por `useSafeAreaInsets`. O padding inferior usa a mesma margem, mais 4 unidades de espaçamento. Isso reserva espaço para a navegação de sistema em modo edge-to-edge, sem depender de um modelo específico de celular. A tela interna de configurações também utiliza a margem segura inferior. A validação final deve ocorrer em dispositivo físico, em navegação de três botões e por gestos, quando disponíveis.

## Validação

Os testes unitários verificam valores, vigências e padrões; testes de interface verificam a configuração de ciclo e sua validação; testes com SQLite real verificam a migração, preservação, reabertura e validação de registros. O C12 implementou entradas, saldo inicial e salário automático. O C31 centralizou a reconciliação das automações.

## C40

A geração de salário não é mais uma opção da interface: após configurar o salário e a abertura, o lançamento é automático. Uma regra legada desativada é habilitada a partir da primeira reconciliação, sem fabricar salários dos vencimentos anteriores. O rodapé de Configurações abre o repositório oficial mediante confirmação.
