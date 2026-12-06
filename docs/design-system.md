# Design System do Financeiro

## Objetivo

O design system estabelece os padrões visuais e os componentes
reutilizáveis do aplicativo Financeiro.

Seu objetivo é garantir consistência visual, acessibilidade,
facilidade de manutenção e reutilização de código.

## Identidade visual

A identidade visual é baseada em tons de verde-claro, superfícies
neutras e elementos de destaque em verde-escuro.

| Elemento | Cor |
| --- | --- |
| Verde principal | #A8D5BA |
| Verde secundário | #D8EBDD |
| Verde de destaque | #347A53 |
| Fundo | #F6F8F5 |
| Superfície | #FFFFFF |
| Texto principal | #26352D |
| Texto secundário | #52635A |
| Borda | #E3EAE5 |
| Sucesso | #438A5E |
| Atenção | #C68B35 |
| Erro | #C65454 |

Cores específicas de texto são utilizadas para mensagens de
sucesso, atenção e erro, buscando maior contraste e legibilidade.

## Tokens de design

Os tokens estão centralizados em src/theme/index.ts.

São disponibilizadas definições de:

- Cores.
- Espaçamentos.
- Tipografia.
- Arredondamentos.
- Dimensões.
- Opacidade.

As telas deverão utilizar os tokens compartilhados em vez de
repetir valores visuais arbitrários.

## Componentes

| Componente | Responsabilidade |
| --- | --- |
| AppText | Textos e variantes tipográficas |
| AppCard | Superfícies de informação |
| AppButton | Ações e estados de interação |
| BrandLogo | Identidade visual do aplicativo |

Os componentes estão disponíveis em src/shared/components.

Novos componentes serão adicionados conforme a necessidade das
funcionalidades.

## Acessibilidade

As interfaces deverão considerar:

- Contraste adequado.
- Identificação acessível dos elementos interativos.
- Áreas de toque de pelo menos 48 unidades lógicas.
- Suporte à ampliação de fontes.
- Estados desabilitados claramente identificáveis.
- Mensagens que não dependam exclusivamente de cores.
- Compatibilidade com leitores de tela.

## Logotipo e recursos gráficos

O logotipo é composto por um símbolo de cifrão estilizado,
utilizando o verde de destaque sobre fundo pastel.

Os recursos PNG são gerados pelo script:

    /usr/bin/python3 scripts/generate_assets.py

O script utiliza Python e Pillow exclusivamente como ferramentas
auxiliares de desenvolvimento.

O aplicativo Android não depende dessas ferramentas.

Os recursos gerados incluem:

- Logotipo interno.
- Ícone principal.
- Camadas do adaptive icon.
- Ícone monocromático.
- Imagem da splash screen.

## Splash screen

A tela de inicialização nativa é configurada por meio do plugin
expo-splash-screen no arquivo app.json.

A validação definitiva do ícone e da splash screen deverá ocorrer
em uma compilação Android independente.

## Testes

Os componentes reutilizáveis possuem testes automatizados de
renderização, aparência, acessibilidade e comportamento.

A interface também deverá ser revisada em dispositivo Android
físico antes da distribuição da versão estável.
