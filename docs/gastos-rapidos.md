# Gastos rápidos — C16 a C19

Os modelos são atalhos de lançamento, não recorrências automáticas. Um modelo tem o próprio nome do gasto, sempre fixo, favorito e posição. Valor, categoria, pagamento, conta/cartão e descrição podem ser fixos, variáveis ou sugeridos. A data é sempre calculada no momento do uso, ou informada manualmente.

- Fixo: usa o valor persistido; não solicita o campo.
- Variável: solicita o campo sem sugestão.
- Sugerido: preenche o valor sugerido e permite modificar.
- Data atual: usa a data civil local no registro. Informar data: abre o campo/calendário.
- Um modelo totalmente fixo registra em um toque. Caso contrário, abre uma tela só com os campos variáveis/sugeridos. O usuário pode cancelar.
- O resultado tem origem "Gasto rápido"; pode ser editado ou excluído enquanto permitido. Crédito é exibido nas faturas, não na lista de Gastos. O aviso de sucesso oferece Desfazer, que cancela apenas o lançamento recém-criado.
- Um bloqueio de operação e intervalo de 900 ms por último modelo evitam toques repetidos acidentais. Lançamentos intencionais posteriores continuam permitidos.

A gestão está disponível em Gastos e Configurações: novo, editar, duplicar, excluir, favoritar, subir/descer. Também é possível criar um modelo a partir dos detalhes de um gasto. Favoritos aparecem como atalhos compactos em Gastos. A partir do C18, novos modelos (inclusive duplicados ou criados de um gasto) começam desfavoritados; os modelos existentes mantêm a preferência. Toque no nome/valor do modelo ou pressione por 450 ms: as setas aparecem, inclusive antes de soltar o dedo. Toque novamente, em outro modelo ou no X ao lado das setas para ocultá-las. Os favoritos ficam em uma única linha com rolagem horizontal independente do restante da aba.

A migração 9 unifica o nome (usa o nome do gasto antigo quando preenchido, ou o nome do modelo antigo quando variável). Duplicar preserva o nome do gasto. A migração 8 cria `expense_templates` com chaves estrangeiras para categorias e contas. Não altera/destrói registros de gastos existentes. Excluir um modelo não exclui gastos históricos. O lançamento resolve o modelo salvo dentro da mesma transação SQLite e reaproveita os validadores e a inserção do repositório comum de gastos; campos fixos do modelo prevalecem sobre os dados enviados pela interface. Referências arquivadas são bloqueadas na criação/edição do modelo e na gravação do gasto.

A forma de pagamento começa sem seleção ao criar modelo. A migração 12 habilita crédito nos modelos e acrescenta cartão fixo, variável ou sugerido. Conta é utilizada somente nas formas comuns; cartão, somente no crédito. A execução valida o cartão e o limite na mesma transação usada pelos gastos manuais. Um modelo fixo no crédito exige cartão fixo para execução em um toque. Investimento permanece para etapas futuras.

## Verificação no dispositivo

1. Crie um modelo fixo favorito (ex.: almoço em dinheiro). Registre com um toque; confira total, histórico, origem e botão Desfazer.
2. Crie um segundo modelo com valor variável e uma descrição sugerida; confira os únicos campos solicitados. Cancele e depois salve. Faça o mesmo com data manual.
3. Duplique, edite, favorite/desfavorite, reordene e exclua modelos. Confira que o histórico permanece e os favoritos refletem as alterações.
4. Crie modelo a partir dos detalhes de gasto existente. Teste referências arquivadas e inválidas.
5. Navegue a um ciclo anterior e use o botão discreto "Voltar ao ciclo atual". Ele desaparece ao retornar ao ciclo corrente.
