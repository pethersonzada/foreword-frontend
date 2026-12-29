# Foreword

Gere um vídeo vertical narrado a partir de um tema no estúdio 3D web. A prévia,
a voz e a exportação de MP4 são processadas no navegador.

O [guia de instalação e renderização](SETUP.md) inclui o estúdio web, o
renderizador Python offline e o exemplo da Torre de Pisa.


## Publicação e homologação

**Web:** a implantação do estúdio web deve ser validada separadamente da distribuição Android. Revisar build, ambiente, autenticação, domínio e smoke test antes de promover para produção; não usar o workflow Android como autorização de deploy Web.

**Android:** os workflows [android-candidate.yml](.github/workflows/android-candidate.yml), [android-release-gate-tests.yml](.github/workflows/android-release-gate-tests.yml), [android-distribution-check.yml](.github/workflows/android-distribution-check.yml) e [android-publish-approved.yml](.github/workflows/android-publish-approved.yml) representam fases diferentes: candidato, gates, verificação de distribuição e aprovação/publicação. **Não acionar publicação até revisar o fluxo ativo de ponta a ponta.** O workflow `android-publish-approved.yml` contém condição explícita para o repositório antigo `pethersonzada/ai-video-creator-frontend` e a branch `feat/cinema-engine-v2`, além de depender de aprovação e SSH restrito. No repositório atual `foreword-frontend`, essa condição impede o job; não remover a proteção sem comprovar migração do publicador e do servidor.

**Procedimento seguro:** (1) escolher commit aprovado e canal; (2) executar testes Android e validações de candidato; (3) confirmar certificado, `versionCode`, destino e credenciais do ambiente sem revelá-las; (4) obter aprovação explícita do proprietário; (5) validar o publicador remoto e a rejeição de requisições inválidas; (6) somente então autorizar a distribuição; (7) conferir checksum, versão, assinatura, download e instalação em dispositivo. Não considerar um APK temporário como release.

**Falhas:** suspender publicação, verificar logs e estado do servidor, preservar versão anterior e nunca reutilizar tag, trocar chave, contornar gates ou presumir rollback automático. Mudanças nos workflows passam por PR; sem commits de bots e sem force-push.
