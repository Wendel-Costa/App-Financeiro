# Financeiro

Aplicativo Android de organização financeira pessoal, em português brasileiro,
com valores em reais (BRL), armazenamento local SQLite e funcionamento offline
no uso cotidiano. Desenvolvido por Wendel Costa.

## Versão 1.0.0

Código da primeira versão de distribuição. A configuração EAS Build gera um APK
release assinado para instalação direta; a compilação na conta Expo e a validação
no aparelho ainda são necessárias antes de considerar o lançamento concluído.

- Android: `com.wendelcosta.financeiro`.
- Nome e identidade visual: Financeiro.
- Sem cadastro, sincronização remota ou conexão com bancos.
- O APK não depende do Expo Go nem de um servidor de desenvolvimento.

## Funcionalidades

| Área | Funcionalidades |
| --- | --- |
| Home | Resumo do ciclo vigente, dinheiro disponível, salário, gastos fixos, total gasto, investido, crédito livre e favoritos. |
| Gastos | Criação, edição, cancelamento, categorias, contas, filtros e modelos rápidos. |
| Gastos Fixos | Recorrências, ocorrências por ciclo, reservas, pagamentos, correções, estornos e automações individuais. |
| Crédito | Cartões, limites, faturas, compras e registro local de pagamentos manuais ou automáticos. |
| Investir | Aportes, resgates, metas e alocação de investimentos. |
| Entradas | Salário automático, entradas adicionais e abertura do controle. |
| Relatórios | Ciclos e períodos personalizados, gráficos de barras, pizza, colunas e evolução do disponível. |
| Configurações | Ciclo, salário, automações, categorias, contas, exportação e restauração TXT. |

O primeiro acesso oferece configuração manual, exploração livre ou restauração
de backup, sem exibir a navegação inferior. As cinco abas só aparecem após
concluir a escolha ou recuperar um banco já configurado.

## Instalação e distribuição

Para instalar no Android sem Expo Go, consulte o **[guia de distribuição 1.0.0](docs/distribuicao.md)**.
O EAS Build compila o APK na nuvem usando o perfil `production` (ARM64,
`arm64-v8a`). O perfil alternativo `production-arm32` gera um APK apenas
para ARM de 32 bits (`armeabi-v7a`). Confira o ABI do aparelho antes de
compilar. Nenhum dos dois empacota as bibliotecas x86 dos emuladores.
O identificador Android, a chave de assinatura e a sequência de versionCode
devem ser mantidos nas atualizações. Para conferir as arquiteturas realmente
incluídas no arquivo baixado, execute `bash scripts/check-apk.sh caminho.apk`
(ARM64 por padrão).

**Importante:** dados registrados no Expo Go não são automaticamente
transferidos ao APK independente. Antes de migrar, exporte o backup TXT,
guarde-o fora do aplicativo e restaure-o no APK. Não desinstale nem limpe
o Expo Go antes de conferir a restauração.

## Desenvolvimento

Pré-requisitos: Node.js 22.23.1 (conforme `.nvmrc`), npm, Git e Android físico.
Não é necessário Android Studio nem emulador para o fluxo de desenvolvimento
com Expo Go e build na nuvem.

Clone o repositório e instale as dependências:

```bash
git clone git@github.com:Wendel-Costa/App-Financeiro.git
cd App-Financeiro
npm ci
```

Com NVM, use `nvm install` e `nvm use` antes de instalar dependências.

Para executar no celular:

```bash
npx expo start --go --tunnel --clear
```

O túnel e a internet são necessários apenas para esse fluxo de desenvolvimento
e para gerar/baixar o APK; a gestão financeira funciona localmente.

### Qualidade

```bash
npm run check
npm run test:coverage
npx expo install --check
npx expo-doctor@latest
```

`npm run check` verifica a configuração de lançamento, formatação, ESLint,
TypeScript, Jest e testes de integração SQLite. A cobertura Jest é medida
separadamente dos testes de integração. O relatório HTML fica em
`coverage/lcov-report/`. O workflow GitHub Actions roda a sequência após
push em main, pull request para main ou acionamento manual.

Para corrigir formatação: `npm run format`. Para desenvolvimento: `npm run test:watch`.
Use `npm audit` para investigar dependências sem aceitar correções incompatíveis
automaticamente. O lockfile deve permanecer versionado.

## Tecnologias e estrutura

React Native, Expo SDK 58, Expo Router, Expo SQLite, TypeScript estrito,
React Native SVG, Expo FileSystem, Expo Sharing, Expo System UI, calendário nativo Android,
Jest, React Native Testing Library, ESLint, Prettier e GitHub Actions.

```text
financeiro/
├── .github/workflows/ci.yml
├── assets/
├── docs/
├── scripts/
├── src/
│   ├── app/           # rotas e navegadores
│   ├── core/          # dinheiro, datas e SQLite
│   ├── features/      # domínio, infraestrutura e apresentação
│   ├── shared/        # componentes, utilitários e constantes
│   └── theme/         # identidade visual
├── tests/
│   ├── components/
│   └── unit/
├── app.json
├── eas.json
├── package.json
└── package-lock.json
```

O banco local continua na versão de esquema 18. O formato de backup TXT v1
permanece compatível com backups da versão 0.1.0 que usem esse esquema.
Dinheiro é armazenado em centavos inteiros, datas em formato civil local,
e os cálculos são realizados pelos módulos de domínio e repositórios.

## Documentação

- [Distribuição, assinatura e atualizações](docs/distribuicao.md)
- [Auditoria de requisitos e validação de lançamento](docs/auditoria-final.md)
- [Histórico da versão](CHANGELOG.md)
- [Arquitetura](docs/arquitetura.md)
- [Desenvolvimento e integração contínua](docs/desenvolvimento.md)
- [Navegação](docs/navegacao.md)
- [Dashboard](docs/dashboard.md)
- [Relatórios](docs/relatorios.md)
- [Backup e restauração](docs/backup.md)
- [Automações](docs/automacoes-financeiras.md)
- [Configurações](docs/configuracoes-financeiras.md)
- [Motor financeiro](docs/motor-financeiro.md)

Cada módulo tem documentação adicional em `docs/`.

## Privacidade e limitações

- O SQLite e as preferências ficam no armazenamento privado do app.
  O backup automático do Android foi desabilitado para esse aplicativo.
- Backups TXT contêm registros pessoais legíveis e não são criptografados
  pelo aplicativo. Guarde-os em local seguro; não os envie ao GitHub ou EAS.
- A restauração substitui os dados em uma transação e exige backup de segurança.
- Automações são reconciliadas ao abrir/retornar ao aplicativo e em primeiro
  plano. Não há execução permanente com o aplicativo fechado.
- Os pagamentos e salários são registros contábeis locais; o app não realiza
  transferências, não confirma transações bancárias e não calcula rentabilidade.
- A conversão da planilha original (C37) foi dispensada pelo usuário.
- O build EAS necessita de uma conta Expo e da internet, mas o uso cotidiano não.
  A cobertura automatizada ainda não atingiu a meta documentada de 85%.
- O teste no Expo Go, o bundle JavaScript e a CI não substituem a validação
  da instalação e da atualização de um APK assinado no Android físico.

## Autoria

Financeiro © 2026 — Wendel Costa.
