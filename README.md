# Foreword

Gere um vídeo vertical narrado a partir de um tema no estúdio 3D web. A prévia,
a voz e a exportação de MP4 são processadas no navegador.

O [guia de instalação e renderização](SETUP.md) inclui o estúdio web, o
renderizador Python offline e o exemplo da Torre de Pisa.


## Publicação e homologação

**Web:** a implantação do estúdio web deve ser validada separadamente da distribuição Android. Revisar build, ambiente, autenticação, domínio e smoke test antes de promover para produção; não usar o workflow Android como autorização de deploy Web.

**Android:** assinatura e distribuição continuam privadas na Oracle. O workflow [Publicar Android](.github/workflows/android-publish-approved.yml) usa o formulário manual comum (`confirmation`, `channel`, `version_name`, `version_code`, `approved_sha`) e exige o ID da execução candidata aprovada. O canal experimental é o padrão e único habilitado no servidor atual; a opção estável é recusada. A convenção histórica `0.1.0-exp.N`, onde N é o versionCode, continua compatível; versões nativas são autorizadas por pares explícitos de versão e código.

**Migração necessária:** antes de ativar, instalar de forma controlada o novo `deploy/android/automation/publish.py` no publicador restrito da Oracle, rever permissões do ambiente `android-publication` para a main e verificar a rejeição de pedidos inválidos. Não reutilizar o publicador legado que espera o repositório antigo e uma aprovação por push. Não executar publicação como teste da migração. A aprovação do candidato e a publicação exigem o mesmo SHA da main.

**Procedimento seguro:** para versões `0.1.0-exp.N`, executar [Android candidate](.github/workflows/android-candidate.yml) para o versionCode desejado e aguardar APK e emulador. As versões nativas autorizadas `0.1.6-native` (versionCode 38) e `0.1.7-native` (versionCode 39) exigem [Native Android UI](.github/workflows/native-android-ui.yml), conforme o gate Oracle, incluindo compile, release-compatibility, editor-gate / actual-activity e emulator. Para a linha `0.1.0-exp.N`, executar [Production smoke](.github/workflows/production-smoke.yml) e [Native auth](.github/workflows/android-native-auth.yml) no mesmo commit; abrir Actions → Publicar Android, confirmar PUBLICAR, escolher experimental, informar nome, código, SHA completo aprovado e ID do candidato. O publicador valida identidade, proveniência, resultados, artefato, pacote, canal, versão, certificado e progressão do código. Conferir checksum e instalação no dispositivo. Nunca usar um APK temporário como release.

**Falhas:** suspender publicação, verificar logs e estado do servidor, preservar versão anterior e nunca reutilizar tag, trocar chave, contornar gates ou presumir rollback automático. Mudanças nos workflows passam por PR; sem commits de bots e sem force-push.


### Cofre e workflows históricos

A chave Android permanece na Oracle sob controle do publicador restrito. Preservar o keystore original, senha, alias, certificado e as credenciais de transporte autorizadas e seus comprovantes de identidade. Backup cifrado do proprietário, fora do Git, com ensaio de restauração sem alterar a VM. O segredo de transporte `FOREWORD_ANDROID_PUBLISH_SSH_KEY` e o pin `FOREWORD_ANDROID_PUBLISH_KNOWN_HOSTS` não substituem o keystore Android. Não rotacionar nenhum dos dois sem validar o acesso restrito sucessor e a possibilidade de rollback.

Os workflows de assinatura legado, validações específicas de APK33/34/35/37 e experimentos de áudio com artifacts expirados foram retirados da lista ativa e preservados em `docs/ci-historico/`. Não executar como procedimentos atuais. Os checks do candidato, segurança de distribuição, testes do gate, emulador e regressões vigentes continuam ativos. As três regressões de publicadores APK32/33/37 passaram para jobs do `android-release-gate-tests.yml`, preservando seus comandos; versões históricas com runs fixos e artifacts expirados permanecem arquivadas. A rechecagem do emulador exige `candidate_run` explícito, sem ID histórico padrão. A publicação mantém `candidate_run` além dos parâmetros comuns: `confirmation`, `channel`, `version_name`, `version_code`, `approved_sha`. O publicador restrito continua validando a execução e o candidato no mesmo SHA; não alterar seu contrato.

## Credenciais e continuidade de publicação

Consulte [o procedimento de credenciais e recuperação](docs/credenciais-e-publicacao.md) e [AGENTS.md](AGENTS.md) antes de publicar ou migrar nomes de Secrets/Variables. Referências legadas permanecem compatíveis durante a transição. Nenhuma troca de chave ou remoção de credenciais faz parte da padronização de nomes.
