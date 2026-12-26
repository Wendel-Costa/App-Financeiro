# Reconciliação central de automações — C31

O serviço `getAutomationService(session)` fornece um coordenador por conexão
SQLite aberta. O `DatabaseProvider` é o único responsável pela programação
periódica: uma verificação ao abrir, ao retornar ao primeiro plano e a cada
60 segundos enquanto o aplicativo está ativo. As telas podem solicitar a mesma
reconciliação antes de ler ou ao tentar novamente. Não há serviço de segundo
plano permanente, integração bancária, nova tabela ou nova dependência.

Uma execução usa a data financeira civil local capturada no início. Solicitações
simultâneas para a mesma data compartilham a promessa em andamento. Se houver uma
mudança de configuração ou de saldo inicial já gravada, pode-se solicitar uma
nova execução com `reconcile(today, true)`, que é enfileirada na
`DatabaseSession` e não reutiliza a leitura anterior. Não existe cache que
impeça novas tentativas no mesmo dia.

## Ordem e transação

Dentro de uma única transação SQLite, sem chamar outras operações da sessão:

1. Gerar salários devidos conforme a vigência, a data inicial de controle e
   competências já ocupadas (inclusive canceladas).
2. Sincronizar as cobranças de gastos fixos conforme regras versionadas,
   inclusive períodos anteriores, e reservas do ciclo aberto.
3. Registrar cobranças automáticas elegíveis, ordenadas por vencimento. Antes
   de uma compra de fixo no crédito, liquidar as faturas automáticas vencidas
   em datas anteriores, para disponibilizar o limite reaproveitável.
4. Liquidar as demais faturas automáticas vencidas até a data da execução.
   No mesmo dia, o registro de compras precede a quitação.

Os auxiliares de transação continuam compartilhados pelos repositórios e pelo
coordenador, sem duplicação de regras. Métodos isolados dos repositórios
permanecem disponíveis para integrações e ações explícitas; as telas não
disparam mais essas rotinas isoladamente.

Uma pendência de negócio conhecida (como limite insuficiente para um gasto
fixo) usa o savepoint daquela operação, registra o aviso e não impede outras
baixas válidas. Falha inesperada de SQLite ou de integridade reverte toda a
execução, inclusive salários criados antes da falha. Uma nova tentativa é
permitida; preferências ou registros manuais confirmados em transações
anteriores permanecem salvos. Nenhum lançamento desfeito é recriado pelo
simples fato de a reconciliação ocorrer novamente.

O resultado (`AutomationReport`) distingue sucesso e falha. No sucesso,
contém data, contagem de salários, ocorrências criadas, gastos registrados,
faturas quitadas e pendências. Na falha, retorna a data e um estado de erro
sem divulgar dados internos. Assinantes recebem o resultado após commit ou
rollback, nunca no meio de uma gravação. Falhas dos observadores não alteram
um resultado já confirmado. A UI mostra aviso e permite nova tentativa,
sem repetir alertas idênticos a cada minuto.

## Integração com as telas

Entradas, Gastos, Gastos Fixos, Crédito e Investimentos consultam o serviço
compartilhado na abertura e atualizam as leituras após os relatórios de
reconciliação. Não possuem temporizadores independentes de automação.
Configurações solicita uma nova execução após salvar suas preferências;
Entradas solicita nova execução após confirmar a movimentação ou o saldo
inicial. Uma leitura periódica de Crédito sem alterações não reinicia um
formulário de pagamento aberto. Eventos de pagamento manual continuam
atualizando suas telas, inclusive correções que não alteram o total.

Gastos Fixos lê ocorrências materializadas após a reconciliação.
Consultar uma previsão futura não cria cobranças ou pagamentos por si só,
independentemente da rotina global de primeiro plano. O motor C29/C30
continua exclusivamente de leitura; depois de reconciliar, seu snapshot
reflete os registros confirmados, reservas e transporte corrigido.

## Limites e validação

O processamento ocorre localmente, não paga faturas ou realiza transferências
em bancos. O aplicativo deve ser aberto novamente para recuperar vencimentos
após um período sem uso. O C39 concentra a quitação de faturas nas configurações e o registro de fixos em cada recorrência. Reservas continuam independentes. Os limites de crédito e estornos são preservados.
Não há nova migração: o banco permanece na versão 18.

Os testes SQLite verificam recuperação de meses, coalescência, idempotência,
reserva, reaproveitamento de limite, rollback de salário/faturas/ocorrências,
pendência recuperável, nova execução após preferências e leituras sem
materialização. Jest verifica a continuidade do formulário e a possibilidade
de nova tentativa após falha na reconciliação, com repositórios simulados.

## C40 — notificações sem recarga desnecessária

O temporizador de 60 segundos continua operacional, mas verificações repetidas no mesmo dia sem alteração dos registros, reservas ou avisos não notificam os assinantes. Alterações efetivas de ocorrências, lançamentos, mudança de dia, falha ou recuperação continuam notificando. Os relatórios mantêm o modo de gráfico e a página selecionada durante a atualização dos dados.
