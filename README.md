# Financeiro

Aplicativo Android de organização financeira pessoal, desenvolvido
com React Native, TypeScript e Expo.

O projeto tem como objetivo substituir planilhas de controle
financeiro por uma aplicação intuitiva, confiável, extensível
e inteiramente offline durante o uso cotidiano.

## Status do projeto

- Versão de desenvolvimento: 0.1.0.
- Plataforma principal: Android.
- Situação: em desenvolvimento.
- Idioma: português brasileiro.
- Moeda: Real brasileiro (BRL).

O projeto está sendo desenvolvido incrementalmente. Nem todas
as funcionalidades descritas neste documento estão disponíveis.

## Funcionalidades planejadas

### Dashboard

- Resumo do ciclo financeiro.
- Controle de entradas e saídas.
- Saldo real em dinheiro.
- Disponibilidade orçamentária.
- Crédito disponível.
- Distribuição dos gastos por categoria.
- Acompanhamento de investimentos e metas.

### Gastos

- Cadastro, edição e exclusão de gastos.
- Categorias personalizáveis.
- Gerenciamento de contas e bancos.
- Pesquisa e filtros.
- Modelos reutilizáveis de gastos rápidos.

### Gastos fixos

- Gerenciamento de compromissos recorrentes.
- Geração de ocorrências mensais.
- Reserva antecipada de valores.
- Controle de pagamentos.

### Crédito

- Gerenciamento de múltiplos cartões.
- Controle de limites.
- Associação automática de compras às faturas.
- Fechamento e vencimento configuráveis.
- Registro manual e automático de pagamentos.

### Investimentos e metas

- Registro de aportes e resgates.
- Controle do capital investido.
- Gerenciamento de metas financeiras.
- Alocação de investimentos às metas.
- Acompanhamento do progresso.

### Entradas e automações

- Registro de salários e rendas extras.
- Ciclos financeiros personalizados.
- Transferência de saldo entre ciclos.
- Registro automático de eventos financeiros.
- Prevenção de duplicidades.

### Relatórios e armazenamento

- Relatórios financeiros por período.
- Gráficos de acompanhamento.
- Exportação e importação de backups TXT.
- Cadastro manual dos registros no primeiro acesso.
- Armazenamento local.

## Tecnologias

### Atualmente utilizadas

| Tecnologia | Finalidade |
| --- | --- |
| React Native | Desenvolvimento mobile |
| TypeScript | Tipagem estática |
| Expo | Desenvolvimento e distribuição |
| npm | Gerenciamento de dependências |
| Jest | Testes automatizados |
| React Native Testing Library | Testes de componentes |
| ESLint | Análise estática |
| Prettier | Padronização de código |
| Git | Controle de versão |

### Planejadas

| Tecnologia | Finalidade |
| --- | --- |
| Expo Router | Navegação |
| Expo SQLite | Persistência local |
| React Hook Form | Formulários |
| Zod | Validação de dados |
| React Native SVG | Elementos gráficos |
| Expo FileSystem | Manipulação de arquivos |
| Expo DocumentPicker | Importação |
| Expo Sharing | Exportação |
| GitHub Actions | Integração contínua |
| EAS Build | Geração de APK |

As dependências serão adicionadas conforme a necessidade de cada
funcionalidade, respeitando a compatibilidade com o Expo SDK.

## Arquitetura

O projeto utiliza uma arquitetura modular orientada a funcionalidades,
com separação de responsabilidades inspirada em Clean Architecture.

Os princípios centrais são:

- Separação entre interface, regras de negócio e persistência.
- Baixo acoplamento e alta coesão.
- Reutilização de componentes.
- Tipagem estática rigorosa.
- Testabilidade.
- Integridade dos dados financeiros.
- Simplicidade e facilidade de manutenção.

A documentação arquitetural está disponível em
[docs/arquitetura.md](docs/arquitetura.md).

## Estrutura atual

    financeiro/
    ├── assets/
    ├── docs/
    ├── src/
    │   ├── features/
    │   │   └── startup/
    │   │       └── presentation/
    │   └── shared/
    │       └── constants/
    ├── tests/
    │   └── components/
    ├── App.tsx
    ├── app.json
    ├── index.ts
    ├── eslint.config.js
    ├── jest.config.cjs
    ├── package.json
    ├── package-lock.json
    └── tsconfig.json

A estrutura será expandida progressivamente durante o desenvolvimento.

## Pré-requisitos

- Node.js 22.23.1 ou versão compatível com o Expo SDK utilizado.
- npm.
- Git.
- Dispositivo Android físico.
- Expo Go compatível com o SDK utilizado.

O ambiente de desenvolvimento principal é o Fedora Linux.

Não é necessário instalar Android Studio ou utilizar um
emulador Android para as etapas atuais de desenvolvimento.

## Instalação

Clone o repositório:

    git clone git@github.com:Wendel-Costa/App-Financeiro.git

Acesse o diretório:

    cd App-Financeiro

Instale as dependências:

    npm ci

Caso utilize NVM, a versão do Node.js pode ser selecionada
a partir do arquivo .nvmrc:

    nvm install
    nvm use

## Execução

Inicie o servidor de desenvolvimento:

    npx expo start --go

Abra o Expo Go no dispositivo Android e escaneie o QR Code
apresentado no terminal.

O computador e o dispositivo deverão possuir conectividade
adequada pela rede local.

Caso a conexão local não funcione, utilize o modo túnel:

    npx expo start --go --tunnel

O modo túnel exige conectividade com a internet e é utilizado
somente durante o desenvolvimento.

## Qualidade de código

Verificação de formatação:

    npm run format:check

Formatação automática:

    npm run format

Análise estática:

    npm run lint

Correção automática de problemas de lint:

    npm run lint:fix

Verificação TypeScript:

    npm run typecheck

Verificação geral:

    npm run check

## Testes

Executar todos os testes automatizados:

    npm test

Executar testes em modo de observação:

    npm run test:watch

Gerar relatório de cobertura:

    npm run test:coverage

O relatório HTML é gerado no diretório coverage/lcov-report/.

Os testes serão expandidos progressivamente para contemplar
as regras financeiras, a persistência e os fluxos integrados.

## Integração contínua (C41)

O fluxo `.github/workflows/ci.yml` executa as verificações em cada push para
`main`, pull request destinado a `main` e execução manual em **Actions**.
Usa a versão Node de `.nvmrc`, instalação reproduzível por `npm ci`,
cache do npm e os mesmos comandos de qualidade do desenvolvimento local.

O fluxo executa formatação (somente conferência), lint, TypeScript, testes Jest
e SQLite, cobertura e diagnósticos Expo. Uma falha interrompe a execução.
Nenhum segredo, banco pessoal ou credencial de assinatura é necessário.
O relatório verde não substitui a validação no Android físico nem gera APK.

Consulte [o guia de desenvolvimento](docs/desenvolvimento.md#11-integração-contínua--c41).

## Compatibilidade das dependências

Verificar as dependências do Expo:

    npx expo install --check

Executar diagnóstico do projeto:

    npx expo-doctor@latest

Auditar dependências:

    npm audit
    npm audit --omit=dev

Atualizações de dependências deverão respeitar a compatibilidade
com o Expo SDK. Não devem ser aplicadas correções automáticas
que introduzam alterações incompatíveis.

## Privacidade

O aplicativo foi planejado para funcionar sem cadastro,
autenticação, integração bancária ou servidor remoto.

Os dados financeiros serão armazenados localmente no dispositivo.

Planilhas pessoais, bancos de dados, backups e credenciais
não deverão ser incluídos no repositório Git.

O armazenamento financeiro utiliza SQLite local. A exportação e a restauração validada de backup TXT estão disponíveis nas configurações. Antes de substituir os dados, a restauração exige confirmação e uma cópia de segurança verificada.

## Distribuição

A versão final será distribuída como um APK Android,
gerado por meio do EAS Build.

O APK deverá funcionar independentemente do Expo Go,
do computador e de servidores de desenvolvimento.

O processo de compilação e distribuição será documentado
nas etapas correspondentes.

## Documentação

- [Arquitetura](docs/arquitetura.md).
- [Acompanhamento do desenvolvimento](docs/desenvolvimento.md).
- [Dashboard da Home](docs/dashboard.md).
- [Relatórios e gráficos](docs/relatorios.md).
- [Backup financeiro](docs/backup.md).

Outros documentos serão adicionados conforme a implementação
dos respectivos módulos.

## Primeiro acesso

Em uma instalação sem dados, a Home oferece configuração manual, exploração sem configurar ou restauração de backup TXT. O aplicativo não preenche saldos ou lançamentos por conta própria. Nas configurações, acesse **Entradas de dinheiro** e **Restaurar backup TXT** diretamente.

## Uso no Android (C40)

A engrenagem à esquerda abre as configurações. O gráfico à direita abre os relatórios. A aba **Investir** reúne carteira, movimentações e metas. Consulte [os critérios do resumo](docs/dashboard.md) e [as automações](docs/configuracoes-financeiras.md).

O calendário do Android usa `@react-native-community/datetimepicker` 9.2.1, incluído no arquivo de dependências travadas. Execute `npm ci` ao aplicar a atualização. Dias recorrentes continuam numéricos de 1 a 31. Os novos gráficos usam `react-native-svg` 15.16.0 (compatível com o SDK instalado). A geração salarial é automática, e o total gasto inclui também os fixos pendentes.

## Limitações atuais

- O aplicativo ainda está em desenvolvimento.
- A Home consolidada e as cinco abas estão implementadas.
- Os relatórios por ciclo e período personalizado, com gráficos, estão implementados. A exportação e a restauração atômica de backup TXT estão implementadas; a migração da planilha foi dispensada pelo usuário (C37 não executado).
- O APK de distribuição ainda não foi gerado.

## Autoria

Desenvolvido por Wendel Costa.

Financeiro © 2026.
