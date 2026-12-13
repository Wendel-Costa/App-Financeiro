# Categorias — C10

Acesse Home > Configurações > Gerenciar categorias. É possível criar, editar,
arquivar e reativar categorias. A migração 4 insere exatamente cinco categorias
iniciais: Alimentação, Transporte, Saúde, Lazer e Compras. A migração é aplicada
uma única vez, sem reativar categorias arquivadas na reabertura.

Os nomes são normalizados em NFC, com espaços excedentes removidos. A chave
única usa minúsculas e preserva acentos. O limite é de 80 caracteres Unicode.
Nomes vazios, caracteres de controle remanescentes e duplicatas são rejeitados,
inclusive se o nome já pertencer a uma categoria arquivada. A edição preserva
seu UUID. IDs iniciais são estáveis; novos IDs v4 usam bytes aleatórios do SQLite.

A exclusão da lista ativa é lógica (arquivamento), reversível, sem apagar linhas.
`CategoryRepository.list()` retorna somente ativas; `list(true)` inclui arquivadas.
Os futuros módulos de gastos devem usar chave estrangeira `REFERENCES categories(id)
ON DELETE RESTRICT`, validar categorias ativas para novas seleções e manter as
arquivadas acessíveis para histórico. O teste de integração usa uma tabela de
movimentação sintética para verificar essa política; a tabela real de gastos ainda
não existe. Não há exclusão definitiva nem substituição em massa nesta etapa.

Seleção e criação rápida dentro de gastos serão integradas quando o formulário
for implementado. Ícones e cores por categoria são opcionais e não foram incluídos.

## Testes

O script de SQLite testa migração, cinco padrões, normalização e duplicatas,
UUIDs, edição, arquivamento, integridade referencial simulada, reabertura e
concorrência. Os testes de Jest cobrem domínio e navegação/ações da interface
com repositório simulado. Validar também no dispositivo físico.
