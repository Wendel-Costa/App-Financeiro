# Histórico de mudanças

## 1.0.0 — otimização do APK (C45)

- Perfil de distribuição `production` compila somente ARM64 (`arm64-v8a`);
  perfil `production-arm32` para dispositivos ARM de 32 bits.
- Mantidos o mesmo package, assinatura EAS, versionCode remoto incremental,
  dependências, banco de dados, backup e identidade visual do C44.
- Checagem da configuração de release e script para verificar as bibliotecas
  nativas do APK após a compilação. O tamanho final depende do novo build.

## 1.0.0 — primeira versão de distribuição (C42–C44)

Código e configuração de lançamento preparados. O APK e a instalação real
aguardam compilação na conta EAS do responsável e validação no Android.

- Boas-vindas fora do navegador de abas; a barra aparece só após concluir o
  primeiro acesso ou restaurar um banco configurado.
- Nova marca de duas cédulas e brilho, aprovada pelo usuário, com recursos
  internos, ícones Android adaptativo e temático, splash e favicon.
- Perfil EAS `production` para APK release assinado, versionCode remoto
  incremental, identidade Android preservada e exclusões de dados privados.
- Metadados Expo e npm em 1.0.0, checagem de configuração de lançamento na CI,
  documentação de uso, distribuição, auditoria e manutenção.
- Expo System UI na versão compatível do SDK para manter o tema claro no APK.
- Teste de compatibilidade de restauração do backup TXT 0.1.0 no 1.0.0.
- Esquema SQLite 18 e formato de backup 1 mantidos; nenhuma migração destrutiva.

## 0.1.0 — desenvolvimento (C01–C41)

- Base Android, design system, cinco abas, SQLite, datas, centavos e ciclos.
- Configurações, categorias, contas, entradas, salários, gastos e favoritos.
- Crédito, faturas, recorrências, ocorrências, reservas e automações.
- Aportes, resgates, metas, alocações, cálculo consolidado, Home e relatórios.
- Backup TXT validado, restauração atômica e primeiro acesso.
- Refinamentos de UX, gráficos, testes e integração contínua GitHub Actions.
- C37 (conversão de planilha) dispensado pelo usuário.
