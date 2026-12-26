# Acompanhamento do desenvolvimento

## 1. Metodologia

O Financeiro será desenvolvido incrementalmente, por meio
de commits pequenos, coerentes e verificáveis.

Cada etapa deverá incluir:

- Implementação.
- Testes pertinentes.
- Verificação de qualidade.
- Documentação, quando necessária.
- Registro das alterações no Git.

Uma etapa não deverá ser considerada completamente validada
enquanto possuir falhas relevantes ou verificações pendentes.

## 2. Ambiente de desenvolvimento

| Ferramenta | Versão inicial |
| --- | --- |
| Fedora | 44 |
| Node.js | 22.23.1 |
| npm | 10.9.8 |
| Git | 2.56.0 |
| Expo | 58.1.1 |
| React Native | 0.88.1 |
| React | 19.3.0 |
| TypeScript | 6.0.3 |

Os testes manuais serão realizados em dispositivo Android físico.

O Android Studio não será obrigatório.

## 3. Planejamento dos commits

### Fase 1 - Fundação

- [x] C01 - Inicializar Expo com TypeScript.
- [x] C02 - Configurar ESLint, Prettier e testes.
- [ ] C03 - Estruturar arquitetura e documentação.
- [ ] C04 - Implementar design system e identidade visual.
- [ ] C05 - Implementar navegação principal.
- [ ] C06 - Configurar SQLite e migrações.

### Fase 2 - Fundamentos financeiros

- [ ] C07 - Implementar domínio monetário e datas.
- [ ] C08 - Implementar ciclos financeiros.
- [ ] C09 - Implementar configurações financeiras.
- [ ] C10 - Implementar categorias.
- [ ] C11 - Implementar contas e bancos.
- [ ] C12 - Implementar entradas, salário e saldo inicial.

### Fase 3 - Gastos

- [ ] C13 - Implementar domínio e persistência de gastos.
- [ ] C14 - Implementar cadastro, listagem e detalhes.
- [ ] C15 - Implementar edição, exclusão, busca e filtros.
- [ ] C16 - Implementar modelos de gastos rápidos.

### Fase 4 - Crédito

- [ ] C17 - Implementar cartões de crédito.
- [ ] C18 - Implementar ciclos de crédito e faturas.
- [ ] C19 - Implementar validação e bloqueio de limite.
- [ ] C20 - Implementar pagamentos de faturas.
- [ ] C21 - Implementar interface de crédito.

### Fase 5 - Gastos fixos

- [ ] C22 - Implementar recorrências.
- [ ] C23 - Implementar ocorrências e reservas antecipadas.
- [ ] C24 - Implementar interface de gastos fixos.

### Fase 6 - Investimentos e metas

- [ ] C25 - Implementar aportes e resgates.
- [ ] C26 - Implementar interface de investimentos.
- [ ] C27 - Implementar metas financeiras.
- [ ] C28 - Implementar alocações de investimentos às metas.

### Fase 7 - Integração financeira

- [ ] C29 - Consolidar motor de cálculos financeiros.
- [ ] C30 - Implementar transferência de saldo.
- [ ] C31 - Implementar sistema centralizado de automações.
- [ ] C32 - Implementar dashboard.

### Fase 8 - Relatórios e portabilidade

- [ ] C33 - Implementar consultas e agregações.
- [ ] C34 - Implementar gráficos de relatórios.
- [ ] C35 - Implementar exportação de backup TXT.
- [ ] C36 - Implementar importação e restauração.
- C37 - Dispensado por decisão do usuário (cadastro manual de dados, sem commit).

### Fase 9 - Finalização

- [x] C38 - Finalizar primeiro acesso e configurações.
- [x] C39 - Refinar acessibilidade, interface e desempenho.
- [ ] C40 - Consolidar testes integrados e regressão.
- [ ] C41 - Configurar integração contínua.
- [ ] C42 - Consolidar EAS Build e geração de APK.
- [ ] C43 - Revisar documentação e realizar auditoria.
- [ ] C44 - Preparar a versão 1.0.0.

## 4. Histórico de commits

### C01

- Commit: 3435941.
- Mensagem: chore: inicializa projeto Expo com TypeScript.
- Situação: concluído.

Resultados registrados:

- Dependências compatíveis com o Expo.
- Expo Doctor: 20 de 20 verificações aprovadas.
- Verificação TypeScript aprovada.
- Compilação Android executada por meio do Expo Go.
- Código enviado ao GitHub.

### C02

- Commit: 2956732.
- Mensagem: chore: configura ESLint, Prettier e testes automatizados.
- Situação: commit realizado, com verificações complementares pendentes.

Resultados registrados:

- Verificação Prettier aprovada.
- Uma suíte de testes aprovada.
- Quatro testes automatizados aprovados.
- Cobertura de instruções: 100%.
- Cobertura de funções: 100%.
- Cobertura de linhas: 100%.

Pendências identificadas:

- Verificação do script lint.
- Execução da verificação geral.
- Nova execução do Expo Doctor.
- Análise das vulnerabilidades informadas pelo npm.

### C03

- Situação: em validação.

Escopo:

- Organização modular inicial.
- Centralização da identificação do aplicativo.
- Separação da tela inicial.
- Documentação arquitetural.
- README.
- Correção do script lint.
- Verificação de regressão.

## 5. Convenção de commits

Serão utilizadas mensagens objetivas, preferencialmente seguindo
a estrutura Conventional Commits.

Prefixos utilizados:

- feat: introdução de funcionalidades.
- fix: correção de problemas.
- refactor: reorganização interna.
- test: implementação ou alteração de testes.
- docs: documentação.
- chore: configuração e manutenção.
- build: configuração de compilação.
- ci: integração contínua.

## 6. Critérios de qualidade

Antes de concluir cada etapa, executar as verificações pertinentes.

Comando principal:

    npm run check

Comandos complementares:

    npm run test:coverage
    npx expo install --check
    npx expo-doctor@latest

Resultados esperados deverão ser distinguidos dos resultados
efetivamente obtidos.

## 7. Metas de cobertura

- Cobertura global desejada: pelo menos 85%.
- Cobertura dos módulos financeiros críticos: pelo menos 95%.
- Cobertura de todos os cenários financeiros obrigatórios.

A cobertura não deverá substituir a qualidade e a relevância dos testes.

## 8. Gerenciamento de dependências

As dependências serão adicionadas conforme as necessidades
de cada etapa.

Antes de atualizar bibliotecas, deverá ser verificada
a compatibilidade com o Expo SDK utilizado.

Vulnerabilidades deverão ser investigadas antes da aplicação
de correções que possam introduzir incompatibilidades.

O arquivo package-lock.json deverá permanecer versionado.

## 9. Proteção de dados

Não deverão ser incluídos no Git:

- Planilhas financeiras pessoais.
- Bancos de dados locais.
- Backups.
- Arquivos contendo movimentações reais.
- Credenciais.
- Chaves de assinatura.
- Arquivos de ambiente privados.

Os testes deverão utilizar exclusivamente dados sintéticos.

## 10. Evolução do planejamento

A sequência de commits poderá ser refinada quando necessário,
desde que sejam preservados os requisitos funcionais,
a integridade dos dados e a qualidade da implementação.


## 11. Integração contínua — C41

O GitHub Actions utiliza o arquivo `.github/workflows/ci.yml`. O job
**Qualidade e testes** roda em Ubuntu 24.04, com limite de 20 minutos,
nas seguintes situações:

- Push para a branch `main`.
- Pull request destinado à branch `main`.
- Execução manual em Actions → Integração contínua → Run workflow.

O Node segue a versão exata de `.nvmrc`. O cache usa o arquivo
`package-lock.json` e armazena dependências baixadas pelo npm, não
`node_modules`. A instalação executa `npm ci`, sem alterar o lockfile.

A sequência de verificações é `npm run check` (Prettier, ESLint sem warnings,
TypeScript, Jest e integração SQLite), `npm run test:coverage -- --runInBand`,
`npx expo install --check` e `npx expo-doctor@latest`. A cobertura é
informativa; a meta definida neste documento ainda não é um bloqueio
automático. Falhas retornam status de erro, sem formatação automática ou
desativação de verificações.

O workflow tem permissão somente de leitura do código, não mantém a credencial
Git após checkout e cancela execuções obsoletas da mesma referência.
Não cria releases, não usa dados pessoais e não executa builds assinados.

Após aplicar e validar o commit localmente, faça push e acompanhe o resultado
na aba **Actions** do repositório. Se falhar, abra o job e a etapa indicada,
corrija a causa e faça nova validação. O GitHub poderá exigir que Actions
esteja habilitado nas configurações do repositório. Não se considera o
workflow aprovado sem observar uma execução real no GitHub.

## 12. Versão 1.0.0

C42–C44 foram agrupados a pedido do usuário. A checagem local de lançamento
(`npm run check:release`) integra o comando `npm run check` e, por isso,
o workflow C41. Consulte [o guia de distribuição](distribuicao.md) e a
[auditoria final](auditoria-final.md). A versão do código não implica que
o build assinado já foi concluído.
