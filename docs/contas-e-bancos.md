# Contas e bancos (C11)

Configurações → Contas e bancos. A lista começa vazia. O cadastro permite nome,
edição no próprio cartão, arquivamento e reativação. Nomes são normalizados em
Unicode NFC, sem espaços excedentes, com chave única independente da capitalização.
O limite é de 80 caracteres. Não há exclusão definitiva. Contas arquivadas ficam
fora de novas seleções. As contas são identificadores para associação futura,
não saldos independentes nem conexões com instituições bancárias.

A versão 5 cria a tabela `accounts` sem modificar migrações publicadas.
Vínculos com gastos, entradas e cartões serão implementados nos respectivos commits.

## Interface

Categorias e contas usam o mesmo componente de gerenciamento: formulário de criação
fechado por padrão, linhas compactas com controles acessíveis, itens arquivados
cinza com contorno tracejado, edição no lugar e confirmação/cancelamento.
Configurações apresentam botões de salvamento apenas quando o conteúdo difere do
persistido; no primeiro ciclo, o dia 20 é sugerido pelo placeholder, mas precisa
ser digitado para confirmar a escolha. Textos auxiliares redundantes foram removidos.
As confirmações, erros e informações de vigência relevantes permanecem.
