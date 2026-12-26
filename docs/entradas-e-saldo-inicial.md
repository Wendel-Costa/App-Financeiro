# Entradas e saldo inicial — C12

A Home oferece Registrar entrada, sem uma nova aba inferior. O histórico permite
criar, corrigir e excluir entradas. Tipos: salário, freelance, renda extra,
reembolso, bonificação e outro. Valor positivo em centavos, data civil local
não futura, descrição opcional (usa o tipo), conta opcional. A data determina o
ciclo financeiro calculado pelas regras versionadas. O tipo de uma entrada
existente é imutável; para corrigir a classificação, exclua e cadastre novamente.
A exclusão é lógica: consultas de totais futuras devem filtrar `cancelled = 0`.
Uma entrada manual retroativa é permitida, mas o saldo inicial já deve refletir
corretamente os valores anteriores à data de início; evite dupla contagem.

## Saldo inicial

Em **Entradas de dinheiro**, o bloco permanece disponível para configurar a abertura. Depois de salvar, só aparece durante o ciclo que contém a data de início. O saldo continua no banco para transporte e recálculos. Se a data escolhida pertencer a um ciclo encerrado, o bloco some após a gravação. O Android abre o calendário nativo. Digite os centavos da direita para a esquerda e alterne o sinal pelo botão. Por exemplo, `123456` produz R$ 1.234,56.

`opening_balance` tem uma única linha, com data inicial e saldo em dinheiro
assinado, inclusive zero. A data fica fixa após confirmação; o valor pode ser
corrigido. Não é uma receita, não cria entrada de salário e não representa
limite de cartão ou patrimônio investido. Os saldos iniciais investidos e os
compromissos de crédito serão tratados nos módulos próprios. A consolidação
contábil, o transporte de saldos e o dashboard completo virão nos C29–C32.

## Salário

A conta de recebimento opcional é versionada junto do valor, dia e automação.
Uma regra nova vale no próprio dia no primeiro cadastro e no dia seguinte nas
alterações posteriores, conforme C09. Datas anteriores ao início do controle ou
à vigência da primeira regra não geram salários automaticamente. Em cada mês
civil, usa-se o primeiro vencimento elegível segundo a regra efetiva naquele dia.
Dia 31 é ajustado ao último dia válido sem mudar a regra original. Só uma entrada
salarial por competência (YYYY-MM), independentemente do ciclo financeiro.
A competência é preservada ao corrigir a data de recebimento de um salário.
Um salário manual já registrado impede a geração automática; excluir uma entrada
salarial mantém sua competência ocupada. Novo cadastro manual explícito para
uma competência excluída reativa o mesmo identificador.

A automação só começa após a configuração do saldo inicial e do salário. Ela
reconcilia os vencimentos elegíveis na abertura, retorno ao aplicativo e
periodicamente em primeiro plano (até um minuto), e ao consultar entradas.
Não executa em segundo plano com aplicativo fechado nem acessa bancos. A data
programada representa um lançamento contábil presumido, não uma confirmação
bancária: se não houver recebimento, corrija/exclua a entrada. Desde o C40 a opção de desativar a geração foi removida; regras legadas desativadas são habilitadas a partir da primeira reconciliação sem preencher vencimentos anteriores. Uma conta arquivada continua associada às regras já salvas e ao histórico.
Novas seleções manuais exigem conta ativa. Desde o C31 a automação utiliza o [coordenador central](automacoes-financeiras.md).
Falhas ao reconciliar são mostradas ao abrir a tela de entradas.

## Interface

Ações secundárias neutras, botões de texto compactos e áreas de toque de 48 dp.
Edição permanece no cartão, os botões de salvar dependem das mudanças nas
configurações. A data de vigência aparece sem o prefixo redundante.

## Testes

`npm run prelint` compila os módulos de integração antes do ESLint.
`npm run test:database` verifica SQLite real; Jest cobre domínio e navegação.
A ponte Expo e a aparência precisam ser validadas no Android físico.
