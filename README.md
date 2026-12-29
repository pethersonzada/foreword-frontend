# Foreword

Gere um vídeo vertical narrado a partir de um tema no estúdio 3D web. A prévia,
a voz e a exportação de MP4 são processadas no navegador.

O [guia de instalação e renderização](SETUP.md) inclui o estúdio web, o
renderizador Python offline e o exemplo da Torre de Pisa.


## Publicação e homologação

**Web:** a implantação do estúdio web deve ser validada separadamente da distribuição Android. Revisar build, ambiente, autenticação, domínio e smoke test antes de promover para produção; não usar o workflow Android como autorização de deploy Web.

**Android:** assinatura e distribuição continuam privadas na Oracle. O workflow [Publicar Android](.github/workflows/android-publish-approved.yml) usa o formulário manual comum (`confirmation`, `channel`, `version_name`, `version_code`) e exige o ID da execução candidata aprovada. O canal experimental é o padrão e único habilitado no servidor atual; a opção estável é recusada. A convenção nativa continua `0.1.0-exp.N`, onde N é o versionCode.

**Migração necessária:** antes de ativar, instalar de forma controlada o novo `deploy/android/automation/publish.py` no publicador restrito da Oracle, rever permissões do ambiente `android-publication` para a main e verificar a rejeição de pedidos inválidos. Não reutilizar o publicador legado que espera o repositório antigo e uma aprovação por push. Não executar publicação como teste da migração. A aprovação do candidato e a publicação exigem o mesmo SHA da main.

**Procedimento seguro:** executar [Android candidate](.github/workflows/android-candidate.yml) para o versionCode desejado, aguardar APK e emulador; executar [Production smoke](.github/workflows/production-smoke.yml) e [Native auth](.github/workflows/android-native-auth.yml) no mesmo commit; abrir Actions → Publicar Android, confirmar PUBLICAR, escolher experimental, informar nome, código e ID do candidato. O publicador valida identidade, proveniência, resultados, artefato, pacote, canal, versão, certificado e progressão do código. Conferir checksum e instalação no dispositivo. Nunca usar um APK temporário como release.

**Falhas:** suspender publicação, verificar logs e estado do servidor, preservar versão anterior e nunca reutilizar tag, trocar chave, contornar gates ou presumir rollback automático. Mudanças nos workflows passam por PR; sem commits de bots e sem force-push.
