# Navegação do Financeiro

## 1. Tecnologia

A navegação utiliza Expo Router, com rotas definidas
por arquivos dentro do diretório src/app.

O aplicativo utiliza um Stack como navegador raiz
e um Tabs como navegador das funcionalidades principais.

## 2. Abas principais

| Aba | Rota |
| --- | --- |
| Home | / |
| Gastos | /gastos |
| Gastos Fixos | /gastos-fixos |
| Crédito | /credito |
| Investimentos | /investimentos |

A Home é a aba inicial do aplicativo.

A barra inferior deverá possuir exatamente cinco abas.

## 3. Páginas internas

| Página | Rota |
| --- | --- |
| Configurações | /configuracoes |

Outras páginas internas serão introduzidas conforme
a implementação das funcionalidades.

As páginas internas não deverão ocupar posições
adicionais na barra de navegação inferior.

## 4. Organização arquitetural

O diretório src/app deverá concentrar exclusivamente
as definições das rotas e dos layouts de navegação.

As implementações das telas definitivas deverão
permanecer nos respectivos módulos de funcionalidades.

Exemplo:

    src/app/(tabs)/index.tsx

    src/features/dashboard/presentation/HomeScreen.tsx

As rotas não deverão executar consultas SQL nem
implementar regras financeiras complexas.

## 5. Navegação de retorno

O navegador raiz será responsável pelas páginas internas.

O botão de retorno do Android deverá permitir retornar
das páginas internas para a tela anterior.

Na navegação principal, o comportamento de retorno
prioriza a Home como aba inicial.

## 6. Identidade visual

A barra de navegação utiliza os tokens do design system.

Os ícones são fornecidos pela biblioteca Expo Vector Icons.

As abas selecionadas utilizam a cor de destaque.

## 7. Acessibilidade

Os elementos de navegação deverão apresentar:

- Identificação acessível.
- Ícones reconhecíveis.
- Rótulos textuais.
- Diferenciação visual da aba selecionada.
- Áreas de interação adequadas.

## 8. Testes

Os testes de navegação utilizam Expo Router Testing Library.

Deverão verificar:

- Inicialização na Home.
- Existência das cinco abas.
- Navegação entre funcionalidades.
- Abertura das configurações.
- Retorno para a Home.

Os fluxos também deverão ser verificados em dispositivo
Android físico.

## 9. Estado atual

A estrutura principal de navegação está implementada.

As cinco abas e as páginas internas dos módulos financeiros estão implementadas.

Não são utilizadas transações financeiras fictícias.
## 10. Primeiro acesso — versão 1.0.0

O layout das cinco abas monta o navegador somente depois de verificar o
estado persistido pelo FirstAccessRepository. Durante a verificação, falha
ou boas-vindas, a interface não possui barra inferior nem ações de troca de
aba. A tela utiliza as áreas seguras superior e inferior.

A conclusão explícita habilita a navegação; configurar manualmente abre
Configurações no Stack após salvar a decisão. Restaurar backup continua
acessível pelo Stack e retorna às boas-vindas caso cancelado; uma
restauração bem-sucedida reavalia o estado real do banco. Usuários com
dados ou decisão já registrada seguem diretamente às abas.
