# Backup financeiro — C35

## Uso no Android

Na Home, abra Configurações pela engrenagem e selecione **Exportar backup TXT**.
Há duas ações independentes:

- **Salvar em uma pasta:** o seletor de documentos do Android solicita uma pasta.
  O aplicativo cria um novo arquivo TXT nela, escreve em UTF-8 e compara o texto
  lido de volta com o texto preparado antes de confirmar o salvamento. Se o
  usuário cancelar, nada é consultado ou gravado. O Android pode restringir a
  escolha de algumas pastas (por exemplo, a raiz de Downloads); escolha uma
  subpasta permitida ou Documentos. O provedor pode desambiguar nomes de arquivos.
- **Compartilhar backup:** cria e verifica um TXT no cache privado do aplicativo,
  depois abre o seletor de compartilhamento do Android com MIME `text/plain`.
  O destinatário é escolhido pelo usuário. O fechamento do compartilhamento não
  comprova que outro aplicativo tenha recebido ou salvo o arquivo.

O nome sugerido é `financeiro_backup_YYYY-MM-DDTHH-mm-ss-mmmZ.txt` (timestamp UTC,
com caracteres seguros para nomes de arquivos). A leitura é realizada no momento
de cada exportação, depois de escolher a pasta ou verificar disponibilidade do
compartilhamento. Não existe exportação automática. A tela não permite duas
exportações simultâneas. Uma escrita/verificação que falha tenta excluir apenas
o novo arquivo incompleto; se a remoção também falhar, a tela informa que ele
deve ser descartado.

## Formato lógico v1 (esquema SQLite 18)

O TXT contém um único documento JSON UTF-8 sem BOM, com quebra de linha no final.
Campos:

| Campo | Significado |
| --- | --- |
| `format` | Marcador constante `financeiro-backup` |
| `formatVersion` | Versão do formato lógico: 1 |
| `schemaVersion` | Versão do esquema de origem: 18 |
| `appVersion` | Versão do aplicativo de origem |
| `exportedAt` | Timestamp técnico UTC ISO 8601 |
| `currency` | BRL |
| `tables` | Objeto com as 18 tabelas lógicas, incluindo listas vazias |
| `sequences` | Objeto com `investment_allocations`: último contador AUTOINCREMENT ou null quando nunca inicializado |

Cada tabela é um array de objetos com os nomes exatos das colunas SQLite,
ordenado pela chave primária. O manifesto `src/features/backups/domain/backup-schema.ts`
define as tabelas, nomes de colunas, tipos e nulabilidade da versão 1. São elas:

- Configuração: `settings`, `financial_cycle_rules`, `salary_settings`,
  `opening_balance`, `categories`, `accounts`.
- Movimentos e crédito: `income`, `expenses`, `expense_templates`,
  `credit_cards`, `credit_invoices`, `invoice_payments`.
- Fixos: `fixed_expenses`, `fixed_expense_revisions`, `fixed_expense_occurrences`.
- Investimentos e metas: `investment_redemptions`, `investment_goals`,
  `investment_allocations`.

Não há arredondamento, conversão de moeda, filtros por ciclo ou exclusão de
arquivados/cancelados. Datas civis, timestamps, vínculos, revisões, versões,
identificadores, flags inteiras, valores nulos e centavos inteiros seguros são
preservados. As tabelas de dados são exportadas como registros originais,
não como totais ou resultados derivados. Esquema, índices, triggers e views
são gerenciados pelas migrações; o histórico técnico de aplicação destas
(`schema_migrations`) não é uma tabela de dados a copiar. Seu conteúdo é
verificado antes da extração e a versão de esquema é registrada no envelope.
O contador da única tabela AUTOINCREMENT é preservado separadamente.

## Consistência e integridade

`BackupRepository` usa uma única operação `DatabaseSession.readSnapshot`:
fila existente mais transação de leitura SQLite `BEGIN DEFERRED`. Os
registros correspondem a um snapshot consistente mesmo se outra conexão
confirmar uma escrita durante a leitura. Nenhuma automação é acionada pelo
exportador, nenhum lançamento é criado e nenhum valor é alterado. As tabelas,
colunas, histórico de migrações e escalares são verificados; diferenças de
esquema ou valores impossíveis de representar sem perda abortam a exportação.
O arquivo é criado só depois de montar e serializar o documento.

O C36 deve validar completamente o formato recebido, referências, invariantes
de domínio e compatibilidade, mostrar resumo, confirmar, gerar backup de
segurança e restaurar atomicamente. O C35 não aceita arquivos nem altera dados.
A checagem de colunas/escalares aqui é uma garantia de exportação sem perda; não
equivale à validação de um arquivo externo ou à implementação da restauração.

## Privacidade e limites

O TXT **não é criptografado**: é legível por quem tiver acesso a ele. O aplicativo
não realiza upload, integração bancária ou envio automático. Escolher aplicativo
de terceiros na folha de compartilhamento pode fazer o arquivo sair do dispositivo
conforme comportamento desse destinatário. Uma cópia compartilhável fica no cache
privado para que o destinatário possa ler o URI depois de fechar o seletor; em
exportações por compartilhamento futuras, arquivos temporários deste mecanismo
com mais de 24 horas são removidos quando possível. O Android também pode limpar
o cache; ele não é backup permanente. O arquivo salvo na pasta escolhida não é
apagado pelo aplicativo.

São utilizados `expo-file-system` e `expo-sharing` compatíveis com SDK 58. O
arquivo é processado em memória: bancos excepcionalmente grandes podem exigir
maior memória disponível; um erro não deve produzir confirmação falsa.
Nunca inclua um backup real no Git, nos testes, nos logs ou em um pacote de código.

## Teste manual

1. Abrir Configurações → Dados e backup → Exportar backup TXT.
2. Cancelar a escolha de pasta e tentar novamente.
3. Salvar em pasta de confiança. Abrir o TXT no gerenciador de arquivos e
   conferir formato, 18 tabelas e registros esperados. Não enviar dados reais a
   locais não autorizados.
4. Compartilhar e verificar o recebimento por um destino local de confiança;
   cancelar e conferir que não há confirmação falsa de entrega.
5. Voltar à Home e conferir que os saldos e lançamentos continuam inalterados,
   ressalvadas as automações normais disparadas pelo aplicativo ao receber foco.
