# Gastos fixos — C22 e C23

Compromissos mensais recorrentes possuem identidade estável e revisões imutáveis.
O cadastro inclui nome, valor inteiro positivo em centavos, categoria, forma de
pagamento, conta ou cartão, dia de cobrança (1–31), início e término opcional,
observações, situação e preferência individual de pagamento automático.

## Cadastro e histórico

- `fixed_expenses` contém a identidade. `fixed_expense_revisions` guarda cada
  versão completa do compromisso. A visão `current_fixed_expenses` recupera a
  última versão por identificador.
- Criar aceita início passado ou futuro, escolhido explicitamente. O cadastro
  inicial tem vigência a partir do menor valor entre início e data atual.
- Alterações têm vigência na data civil atual; alterações no mesmo dia são
  ordenadas pelo identificador da revisão. Edições sem mudanças não geram uma
  revisão. A gravação exige a revisão esperada para evitar sobrescrita concorrente.
- Desativar ou arquivar interrompe cobranças futuras. Reativar restabelece a
  recorrência a partir da data da mudança, sem preencher meses inativos.
  Excluir é lógico e terminal, mantendo a identidade para o histórico.
- Novas referências e reativações exigem categoria, conta e cartão ativos.
  Uma referência arquivada já vinculada pode ser preservada durante uma edição.
  O processamento de pagamentos deverá revalidar referências ativas.
- Pix, débito e boleto exigem conta. Dinheiro admite conta opcional.
  Crédito exige cartão e usa conta nula no cadastro, pois a conta de quitação
  será administrada pela fatura. A escolha de crédito não cria compra.

## Calendário

O dia configurado permanece entre 1 e 31. Para meses mais curtos, utiliza-se o
último dia válido, sem mudar o dia configurado para os meses seguintes.
As datas de início e término são inclusivas. A consulta `preview` aceita um
intervalo civil com início inclusivo e fim exclusivo, inclusive os limites de
um ciclo financeiro personalizado.

A previsão escolhe a primeira cobrança elegível de cada compromisso e competência
civil (YYYY-MM). Mudanças de vencimento respeitam a vigência da revisão: mudar
do dia 5 para o dia 25 depois de uma cobrança do dia 5 não cria outra cobrança
no mesmo mês. Mudar para um dia já passado antes da cobrança anterior não
fabrica uma cobrança retroativa; o novo dia passa a valer na próxima competência.
Alterações feitas antes de uma cobrança futura afetam essa cobrança. Ocorrências
materializadas deverão manter sua própria versão, com ajuste explicitamente
selecionado pelo usuário quando pendentes; não reescrever valores pagos.

## Cobranças mensais e reservas — C23

A migração 15 cria uma ocorrência por compromisso e mês civil. O identificador
da revisão preserva categoria, conta, cartão, forma de pagamento e observações.
A ocorrência guarda valor, vencimento, início do ciclo, situação e versão.
O cadastro da recorrência permanece separado das movimentações.

O calendário é sincronizado até o último dia do ciclo aberto. A reconciliação
consulta também competências anteriores, inclusive após meses sem uso.
Sem ciclo configurado, nenhuma cobrança é gerada. Duas execuções para o mesmo
período reutilizam a mesma ocorrência. A mudança de dia de início do ciclo
segue as fronteiras das regras financeiras. Em meses curtos o vencimento usa o
último dia, preservando o dia originalmente configurado.

### Preferências

| Reserva no ciclo | Registro automático | Comportamento de uma cobrança comum |
|---|---|---|
| Ativada | Desativado | O valor fica reservado até a confirmação manual. |
| Ativada | Ativado | A reserva dá lugar à saída na data de cobrança. |
| Desativada | Ativado | A saída entra na data de cobrança. |
| Desativada | Desativado | A previsão permanece disponível até o registro manual. |

O registro automático é local. O aplicativo não movimenta uma conta bancária.
Desde o C39, a ativação individual grava a data civil inicial em `fixed_auto_since:<id>` na tabela `settings`, também exportada no backup. Um cadastro legado sem essa chave conserva a regra antiga até a escolha individual. O botão **Pagar** registra a data de hoje diretamente na lista. Para outra data, abra os detalhes. Vencimentos anteriores a essa
data ficam para conferência manual. A reconciliação conserva o vencimento
original ao recuperar registros posteriores à ativação. Ao mudar a preferência
de reserva, as pendências do ciclo aberto são recalculadas. Os ciclos já
encerrados preservam a preferência materializada. Cobranças atrasadas continuam
disponíveis no ciclo de vencimento. A saída entra no ciclo da data paga.

### Movimentações e orçamento

A visão `fixed_expense_schedule` calcula a reserva a partir da própria
ocorrência pendente. A baixa insere um único gasto com origem `fixed`.
O vínculo com a ocorrência e a mudança de situação são atômicos.
O orçamento do ciclo soma as saídas reais e apenas as reservas ainda pendentes
do ciclo. O saldo disponível em dinheiro resulta do saldo real menos essas
reservas. Se o saldo inicial estiver ausente, o valor disponível fica
indeterminado. Valores negativos são preservados.

Por exemplo, com R$ 3.000,00 no dia 20 e R$ 100,00 a pagar no dia 5, a
reserva deixa R$ 2.900,00 disponíveis. Confirmar o pagamento reduz o saldo
real para R$ 2.900,00, zera a reserva e mantém a disponibilidade.

No crédito, a previsão aparece separada. Registrar a cobrança significa criar
a compra na fatura e consumir limite. A saída de dinheiro ocorre na quitação
da fatura. A aba Gastos continua excluindo compras no crédito. Se o cartão
estiver sem limite ou houver uma referência arquivada, a ocorrência fica
pendente com aviso. A próxima verificação tenta novamente enquanto a automação
estiver habilitada. As demais cobranças válidas podem ser concluídas.

### Processamento e correções

O provedor verifica pagamentos na abertura, no retorno ao primeiro plano e
periodicamente enquanto o aplicativo está ativo. A rotina programada processa
cobranças por data e identificador. Faturas automáticas vencidas em dias
anteriores são liquidadas antes de reutilizar limite. No mesmo dia, a compra
precede a quitação. A rotina não garante execução com o aplicativo fechado.

- A revisão esperada protege contra toque duplicado ou dados desatualizados.
- A edição da recorrência atualiza previsões futuras. Pausas retiram cobranças
  projetadas. Uma retomada aplicável pode reutilizar a identidade da previsão.
- Uma pendência selecionada pode receber valor e vencimento próprios dentro do
  mês, em ciclo já iniciado. O ajuste não modifica as outras competências.
- Cancelar uma ocorrência libera sua reserva e bloqueia sua recriação automática.
- Desfazer cancela o gasto e mantém a cobrança em modo manual. A correção cancela
  o gasto antigo e grava o novo na mesma transação. Uma falha preserva o
  lançamento original. Compras de faturas pagas permanecem protegidas.
- A interface de gerenciamento das ocorrências está descrita na seção C24.
  O painel consolidado e os investimentos completos seguem nas etapas próprias.

### Verificação

Os testes do Jest conferem totais, atrasos, precisão e conversão de reserva
em saída. Os testes de integração usam SQLite em arquivos temporários.
Cobrem migração, reabertura, execuções repetidas, permissões de automação,
pausas, correção, reversão, falha transacional, limite insuficiente e faturas.
No C23 o cenário integrado usava uma saída de aporte sintética de R$ 1.000,00.
A partir do C25, o mesmo cenário registra o aporte pelo serviço de investimentos
e conserva as verificações de caixa, reserva, fatura e disponibilidade.

## Interface — C24

A aba abre no ciclo atual; os controles de período permitem consultar ciclos
anteriores e previsões futuras sem materializar cobranças futuras. O total
mensal soma somente recorrências ativas vigentes na data atual, e o percentual
usa o salário previsto vigente nessa mesma data (não saldo recebido). Sem
salário, não há percentual. O total do ciclo, os registros, as pendências,
atrasos e reservas são separados. Compras no crédito aparecem como registros
locais; não são quitação da fatura.

O cadastro e a cobrança têm telas próprias. A edição com situação grava uma
única revisão, validando as referências na reativação e a versão esperada.
Arquivar ou excluir interrompe previsões futuras, sem apagar o histórico.
A cobrança pode ser registrada com data, corrigida, desfeita, ajustada ou
cancelada individualmente. A fatura quitada bloqueia correção e reversão.
A exclusão da recorrência e as ações financeiras pedem confirmação. Campos
alterados também exigem confirmação para sair. Erros mantêm o formulário e
permitem nova tentativa ou recarregar dados. O ciclo e os filtros da lista
são mantidos ao voltar. Categorias e contas podem ser criadas no formulário.

A previsão futura por ciclo é de leitura: competências já canceladas,
registradas ou fixadas manualmente não reaparecem com mudança de dia.
As demais previsões acompanham o histórico de revisões sem consumir caixa
ou limite antes de sua materialização. A previsão não representa reservas.
Nenhum dado financeiro de exemplo é criado.

Desde o C31, a [reconciliação central](automacoes-financeiras.md) inclui o salário,
as reservas e os pagamentos na mesma transação. Consultas da tela não
materializam o calendário separadamente da rotina central.
