# Distribuição Android — versão 1.0.0

## Identidade e configuração

| Item | Valor |
| --- | --- |
| Nome | Financeiro |
| Slug | financeiro |
| Package/applicationId | com.wendelcosta.financeiro |
| Scheme | financeiro |
| Versão visível | 1.0.0 |
| versionCode local inicial | 1 |
| Versionamento do build | Remoto, com incremento automático |
| Perfil EAS | production (ARM64), production-arm32 (ARM32) |
| Distribuição | Interna, APK release de arquitetura única |
| Assinatura | Keystore gerenciado pelo EAS |

O `eas.json` define APK de produção para instalação direta, sem development
client, sem publicação na Play Store e sem EAS Update. O Node segue a versão
de `.nvmrc`. O versionCode efetivo do APK é gerenciado no EAS e pode ser
diferente do valor local inicial. A versão visível é mantida em app.json,
package.json e na raiz de package-lock.json. `npm run check:release` confere
essas invariantes antes dos demais testes.

## 1. Backup antes da primeira instalação

Se já registrou dados pelo Expo Go, abra o Financeiro nele, entre nas
Configurações e selecione **Exportar backup TXT**. Use **Salvar em uma pasta**
e mantenha o arquivo fora do armazenamento privado do Expo Go e do repositório.
O APK independente tem seu próprio armazenamento; não recebe automaticamente
o banco do Expo Go. Não limpe o armazenamento nem desinstale o Expo Go até
concluir e conferir a restauração no novo aplicativo.

## 2. Vincular o projeto ao EAS uma única vez

Depois de aplicar os arquivos e validar o app, execute na raiz do repositório:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
```

Entre em sua própria conta Expo. Caso não tenha conta, crie uma em
https://expo.dev/. Se for a primeira compilação, confirme a criação do projeto
`financeiro` na sua conta; se já houver um projeto correspondente, vincule-o.
Não use um projeto de terceiros nem troque o identificador Android. O comando
pode inserir `extra.eas.projectId` no app.json; esse identificador **não é
um segredo** e deve acompanhar o commit. Não invente um UUID nem exponha
senhas, tokens ou chaves. Se já estiver vinculado corretamente, preserve o ID.

Rode `npm run check` depois da vinculação e antes do commit. O perfil exige
um repositório limpo (`requireCommit`); inclua a configuração do EAS no
mesmo commit de lançamento. O GitHub Actions pode verificar a versão após o push.

## 3. Compilar na nuvem

Desde o C45, o perfil padrão inclui somente as bibliotecas nativas ARM64.
O perfil anterior não restringia as arquiteturas; a configuração padrão do React
Native inclui `arm64-v8a`, `armeabi-v7a`, `x86` e `x86_64`. Para uso pessoal
não é necessário incluir ABIs incompatíveis com o aparelho.

Antes do build, se houver dúvida, conecte o dispositivo com depuração USB
habilitada e confira os ABIs suportados pelo Android instalado:

```bash
adb shell getprop ro.product.cpu.abilist
```

Use `production` se a lista incluir `arm64-v8a`:

```bash
npx eas-cli@latest build --platform android --profile production
```

Se a lista incluir apenas ARM de 32 bits (`armeabi-v7a`), utilize:

```bash
npx eas-cli@latest build --platform android --profile production-arm32
```

Aparelhos exclusivamente x86/x86_64 não são compatíveis com esses dois
APKs. A configuração de desenvolvimento via Expo Go permanece a mesma.
Os perfis usam a tarefa Gradle `:app:assembleRelease` com a propriedade
`reactNativeArchitectures` configurada para um único ABI, incluindo apenas
as bibliotecas daquele destino. O perfil de 32 bits herda a mesma política
de assinatura, distribuição, Node e versionamento do perfil padrão.
Nenhuma dependência foi removida e a versão visível continua 1.0.0.

A redução elimina bibliotecas de arquiteturas não utilizadas, mas o tamanho
não é dividido exatamente por quatro: código JS, recursos e outros arquivos
continuam no APK. Meça o tamanho real depois da compilação.

Na primeira compilação de um aplicativo que nunca teve APK assinado, aceite
**Generate new keystore** quando o EAS perguntar. Se já existe APK assinado
com esse package, reutilize a mesma keystore que o assinou. Não gere outra
chave por conveniência. O EAS armazena a chave de assinatura associada ao
projeto em sua conta. A autenticação não faz parte do aplicativo.

O EAS envia o código-fonte para os servidores de build. O arquivo .easignore
inclui as exclusões do .gitignore e outras proteções. Mantenha backups
pessoais renomeados, bancos, planilhas, credenciais, tokens e chaves fora do
repositório; as regras por nomes/extensões não conseguem identificar todo
arquivo privado. A compilação não requer dados financeiros reais.

O terminal informa o andamento e um endereço de build. Após o sucesso,
abra essa página no celular, baixe o APK e instale-o. Pode ser necessário
autorizar temporariamente a instalação pelo navegador ou gerenciador de
arquivos; revogue essa permissão depois. Não desabilite proteções do Android
nem instale APKs de fontes desconhecidas. Em um projeto privado, revise o
acesso aos links internos no painel Expo (desative acesso não autenticado
se desejar restringir downloads à conta autorizada).

O build pode depender de fila ou cota da conta Expo. Não é necessário criar
conta de desenvolvedor Google Play para instalação direta. A configuração
não publica o aplicativo em lojas.

### Conferir o arquivo baixado

Na raiz do repositório, informe o caminho do APK já baixado:

```bash
bash scripts/check-apk.sh "/caminho/Financeiro.apk"
```

A saída deve listar apenas `arm64-v8a` e o tamanho do arquivo. Para o perfil
alternativo, informe o ABI esperado como segundo argumento:

```bash
bash scripts/check-apk.sh "/caminho/Financeiro.apk" armeabi-v7a
```

O script verifica o conteúdo ZIP e as bibliotecas `.so` em `lib/<ABI>/`,
não a assinatura nem a execução no dispositivo. Se aparecer mais de um ABI,
não considere a otimização confirmada; confira o perfil e os logs do build.
Não descompacte, modifique ou reassine o APK para reduzir seu tamanho.

## 4. Restaurar dados e conferir

1. Abra o APK e confirme versão 1.0.0, identidade visual e ausência de navegação
   nas boas-vindas.
2. No primeiro acesso, escolha **Restaurar backup** se já possui dados.
3. Selecione o TXT exportado do Expo Go, confira o resumo e a confirmação.
   Escolha uma pasta para a cópia prévia de segurança.
4. Confira saldo, salário, fixos, cartões/faturas, investimentos, metas e relatórios.
5. Feche o aplicativo, desligue internet (modo avião) e abra-o novamente.
   Verifique acesso, criação/edição de um registro de teste e persistência.
6. Exporte um novo backup TXT e confira se pode ser selecionado e validado.
   Remova apenas o registro de teste que você criou.

Apenas após validar esses pontos considere o APK aprovado. Não descarte o
backup original. A validação automatizada não comprova o funcionamento nativo,
a entrega do build em nuvem ou a assinatura no aparelho.

## 5. Atualizações futuras sem perder dados

- Preserve o mesmo applicationId, scheme, projeto EAS e chave de assinatura.
- Nunca remova nem reescreva migrações já aplicadas; mudanças de esquema devem
  ser incrementais e acompanhadas de teste de atualização.
- Atualize a versão visível nos três arquivos de metadados, se necessário.
  O perfil incrementa o versionCode remotamente a cada compilação.
- Se já houver APK distribuído fora desse projeto EAS, sincronize o contador
  a partir do versionCode realmente instalado antes da próxima compilação
  (`npx eas-cli@latest build:version:set --platform android`).
- Antes de atualizar, exporte o backup TXT. Gere o próximo APK, instale por
  cima do anterior e confira se os dados e o primeiro acesso permanecem.
- Se o Android recusar a atualização por assinatura incompatível ou versão
  inferior, **não desinstale a versão anterior** para forçar a instalação.
  Corrija a assinatura ou o contador e gere novo APK.

A chave privada é indispensável para futuras atualizações. Use
`npx eas-cli@latest credentials --platform android` para conferir e, se
necessário, guardar uma cópia protegida do keystore fora do projeto, junto
das senhas em armazenamento seguro. Não envie ao GitHub, EAS archive ou chat.
Não redefina nem exclua uma chave já utilizada.

## Referências oficiais

- https://docs.expo.dev/build-reference/apk/
- https://reactnative.dev/docs/build-speed
- https://docs.expo.dev/build/internal-distribution/
- https://docs.expo.dev/eas/json/
- https://docs.expo.dev/tutorial/eas/manage-app-versions/
- https://docs.expo.dev/build-reference/easignore/
- https://docs.expo.dev/build/setup/
- https://developer.android.com/google/play/app-updates
