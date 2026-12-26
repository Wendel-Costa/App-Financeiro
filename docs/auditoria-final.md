# Auditoria de requisitos — versão 1.0.0 (C42–C44)

## Escopo e critérios

Revisão sobre a versão acumulada C41, considerando as decisões da continuação
do projeto e os ajustes posteriores C39–C41. O C37 foi dispensado pelo
usuário. C42–C44 foram agrupados sem alterar a arquitetura ou reiniciar o
planejamento. Nenhuma nova migração é necessária.

**Implementado** significa código e testes disponíveis. **Validado
localmente** significa verificação executada no ambiente de desenvolvimento.
**Pendente de aparelho/EAS** não equivale a aprovação. Testes Jest de
componentes usam mocks da ponte nativa; integração SQLite usa um banco real
e dados sintéticos. O build em nuvem, a assinatura e a instalação precisam
ser confirmados na conta Expo e no aparelho do responsável.

## Matriz de requisitos

| Requisito | Evidências no repositório | Estado |
| --- | --- | --- |
| Identidade Android, verde e português/BRL | app.json, assets, src/theme, src/shared/constants/app-info.ts | Implementado; aparência nativa a validar |
| Cinco abas, configurações e relatórios por ícones | src/app, tests/components/App.test.tsx | Implementado |
| Primeiro acesso sem navegação, configuração, exploração e recuperação TXT | FirstAccessHome, FirstAccessRepository, testes C38/C44 | Implementado |
| Persistência local sem dados fictícios e migrações incrementais | src/core/database/database.ts, scripts/test-database.mjs | Implementado; esquema 18 |
| Centavos inteiros, datas civis e calendário Android | src/core/money, src/core/dates, NativeDateField, testes unitários | Implementado |
| Ciclo personalizado, saldo inicial e transferência de saldo/déficit | financial-cycles, income, financial-summary, testes C29/C30 | Implementado |
| Salário sempre automático, conta de recebimento, entradas adicionais | settings, income, testes C12/C40 | Implementado |
| Categorias e contas, gastos, filtros, cadastro e favoritos | categories, accounts, expenses, expense-templates | Implementado |
| Gastos fixos versionados, reservas, pendências, pagamentos e estornos | fixed-expenses, testes C22–C24/C39/C40 | Implementado |
| Cartões, limite, faturas, quitação e correções sem dupla baixa | credit-cards, credit-invoices, testes C17–C21 | Implementado |
| Aportes, resgates, metas e alocações consistentes | investments, testes C25–C28 | Implementado |
| Automação idempotente, reabertura, transação única e avisos sem recarga a cada minuto | automations, DatabaseProvider, testes C31/C40 | Implementado |
| Home atual, total gasto inclui fixos pagos/pendentes sem contar duas vezes | dashboard, core/money/spending.ts, testes C39/C40 | Implementado |
| Relatórios por período, categorias e pagamentos, zero omitido, gráficos de evolução | reports, testes C33/C34/C39/C40/C41 | Implementado |
| Backup TXT local completo, segurança antes da restauração, rollback, histórico e sequência | backups, testes C35/C36 e C44 | Implementado |
| Conversão da planilha original | Decisão explícita do usuário anterior ao C39 | Dispensado |
| Qualidade e integração contínua | package.json, scripts/check-release.mjs, .github/workflows/ci.yml | Configurado; execução remota depende do push |
| APK release assinado e manutenção de identidade/versionCode | eas.json, app.json, docs/distribuicao.md, .easignore | Configurado; build assinado e instalação pendentes |
| Versão 1.0.0 e documentação de uso | README, CHANGELOG, app.json, package.json, package-lock.json | Implementado |

## Preservação dos dados e privacidade

- Identidade Android e chave de assinatura devem ser preservadas nos builds
  futuros. O versionCode aumenta por meio do EAS.
- As migrações 1–18, arquivo do banco, formato TXT v1 e repositórios
  financeiros permanecem inalterados nesta etapa.
- O teste C44 restaura uma base sintética completa exportada como 0.1.0 e
  confirma os registros, vínculos, sequências, versão do esquema e o backup
  de segurança 1.0.0.
- O primeiro acesso não deve criar salário, saldo ou registros fictícios.
- O arquivo .easignore preserva todas as exclusões do .gitignore. Não inclua
  backups renomeados, arquivos privados, chaves e credenciais no repositório.
- Backup TXT sem criptografia: proteger e guardar fora do Git e do EAS.
  O armazenamento nativo é privado, mas não há criptografia SQLite própria.

## Critérios de aceite do APK

- [ ] EAS vinculado à conta correta do responsável.
- [ ] GitHub Actions aprovado após o commit de lançamento.
- [ ] Build EAS `production` concluído com APK release assinado.
- [ ] Instalação e primeira abertura no Android sem Expo Go.
- [ ] Boas-vindas sem barra inferior; cinco abas após conclusão.
- [ ] Nova marca visível nas boas-vindas, splash e ícones do Android.
- [ ] Ícone temático legível, se o launcher Android oferecer esse recurso.
- [ ] Restauração de backup (se aplicável) e conferência dos registros.
- [ ] Reabertura, navegação e lançamento local em modo avião.
- [ ] Gráficos, calendário, áreas seguras e escala de fontes legíveis.
- [ ] Exportação de backup TXT e guarda em pasta externa ao aplicativo.
- [ ] Atualização por cima de uma instalação assinada anterior, quando houver
  próximo APK, sem perda de registros ou retorno indevido às boas-vindas.

## Limitações explícitas

- Não há integração bancária nem pagamentos reais; automações recuperam
  vencimentos na abertura e em primeiro plano, não permanentemente ao fundo.
- Recortes históricos do disponível são reconstruídos a partir dos registros
  conhecidos, não snapshots imutáveis de cada dia.
- Relatórios não inventam valores antes da abertura do controle.
- A cobertura desejada de 85% global e 95% nos módulos críticos não é uma
  barreira automática; a cobertura Jest não inclui a suíte SQLite executada
  separadamente.
- Não foi utilizada uma conta EAS do usuário no ambiente de desenvolvimento.
  A chave, o projectId e o APK assinado precisam ser gerados ou vinculados
  pelo responsável, conforme o guia de distribuição.

## Resultado da validação local

Ambiente: Linux, Node 22.23.1, npm 10.9.8.

| Verificação | Resultado |
| --- | --- |
| Instalação limpa pelo lockfile | Aprovada |
| Checagem de invariantes de lançamento | Aprovada |
| Prettier, ESLint e TypeScript | Aprovados |
| Jest, testes unitários e de componentes | 374/374 aprovados (37 suítes) |
| SQLite real, integração e regressão | 165/165 aprovados |
| Cobertura Jest | 64,54% linhas; 62,62% instruções; 63,48% branches; 59,20% funções |
| Compatibilidade das dependências Expo | Aprovada |
| Expo Doctor | 20/20 aprovados |
| Validação do perfil pelo parser @expo/eas-json (EAS CLI 28.5.0) | Aprovada |
| Expo Prebuild Android em cópia isolada, sem compilar Gradle | Aprovado |
| Geração do bundle JavaScript Android release | Aprovada |

A pré-compilação em cópia descartável confirmou applicationId
`com.wendelcosta.financeiro`, versionName 1.0.0, versionCode local 1,
allowBackup=false, scheme financeiro, Expo Updates desabilitado e tema claro
(Expo System UI 58.0.7, compatível com o SDK). Não foram incluídos arquivos
nativos gerados no pacote de atualização.

O comando `npm audit --omit=dev --json` reportou 24 pacotes afetados
(22 avisos moderados e 2 altos, nenhum crítico), incluindo a cadeia
`react-native-svg → css-select → domutils`. Os avisos altos se referem
ao processamento de documentos/seletores complexos na cadeia transitiva.
A aplicação constrói os gráficos por componentes e valores internos e não
oferece importação de XML/SVG arbitrário, mas isso não equivale a uma auditoria
de segurança completa. O npm sugeriu mudanças incompatíveis de versão
principal do Expo e do react-native-svg; não foram aplicadas. Acompanhe
correções compatíveis em futuras atualizações e não faça `npm audit fix --force`.
Esses avisos permanecem abertos e a cobertura está abaixo da meta.

O APK assinado e a execução no GitHub pertencem à etapa de validação externa:
não há aprovação desses itens neste relatório.

### Atualização visual do C44

A variante escolhida pelo usuário (opção 4) preserva as duas cédulas e
o brilho, com fundo verde. Os sete PNGs de aplicação foram regenerados
a partir de uma marca-fonte versionada. A geração é reproduzível
no mesmo ambiente (os hashes coincidiram em duas execuções). A checagem
de lançamento valida as referências, dimensões e tipos dos PNGs;
o teste de primeiro acesso verifica a nova descrição acessível.

A suíte de regressão voltou a passar (374 testes Jest em 37 suítes e
165 testes SQLite). Em uma cópia isolada, o Expo Prebuild gerou os
ícones de launcher, as três camadas do adaptativo e a splash nas
densidades Android. O XML do ícone contém as referências às três camadas
e a exportação do bundle Android release foi concluída. A aparência
no aparelho e no launcher temático continua pendente de validação
com o APK assinado; o Expo Go não substitui essa etapa.

### Otimização de distribuição (C45)

A partir do relato de APK universal de aproximadamente 108 MB, a configuração
EAS passou a gerar APKs release de arquitetura única (ARM64 por padrão e
ARM32 como alternativa). Isso não altera as funcionalidades, dependências,
a estrutura do SQLite, a versão visível nem o identificador e a assinatura
existentes. A redução efetiva depende de compilar, baixar e conferir o
novo arquivo; o APK real e o ABI do aparelho não foram fornecidos para
inspeção. O script `scripts/check-apk.sh` permite verificar a ABI incluída no
artefato gerado, e o guia de distribuição contém os passos de aceite.

Validação local do C45: Node 22.23.1, checagens de configuração e formatação,
ESLint, TypeScript, 374 testes Jest (37 suítes) e 165 testes SQLite aprovados.
O resolvedor oficial `@expo/eas-json` 28.5.0 aceitou ambos os perfis e
confirmou a herança das opções de assinatura e versionamento no ARM32.
O Expo Prebuild Android concluiu em cópia isolada, preservando o package
e a versão. O React Native 0.88.2 instalado utiliza a propriedade Gradle
`reactNativeArchitectures` para aplicar os filtros NDK; no EAS a propriedade
é passada na linha de comando, sem alterar o desenvolvimento normal.
O verificador de APK passou em oito casos sintéticos (ABI esperada,
ABI diferente, pacote universal, ausência de bibliotecas, arquivo sem
manifesto, arquivo ausente e ABI inválida). Esses testes não representam
uma compilação Gradle ou a instalação do APK otimizado.

Cobertura Jest: 64,54% de linhas (inalterada). Expo Doctor: 20/20
verificações aprovadas. A checagem de dependências Expo online encontrou
timeout no proxy; a execução offline informou dependências atualizadas
(com a ressalva do próprio CLI sobre validação offline). O package.json
e seu lockfile são idênticos aos do C44.
