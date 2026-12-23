# Gastos fixos — C22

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

## Próximas etapas

Este commit implementa apenas o domínio, a migração e o repositório de recorrências.
Não cria ocorrências persistentes, reservas, gastos, compras, faturas ou pagamentos;
não altera o saldo ou o limite. A preferência individual de pagamento automático
é armazenada e ainda não tem efeito financeiro. A geração idempotente de
ocorrências, reserva antecipada, confirmação e integração com o motor financeiro
pertencem ao C23 e às etapas de automação. A interface de cadastro e gerenciamento
será feita no C24. Não há dados recorrentes fictícios.

O C23 deve usar `readFixedExpenseHistories` no executor da própria transação,
preservar a competência e a revisão em cada ocorrência, impor unicidade por
recorrência e mês, e não gerar novamente uma ocorrência que já tenha sido
registrada ou cancelada. Compromissos no crédito devem passar pela mesma
validação de limite e fatura dos gastos comuns, sem dedução dupla de caixa.
