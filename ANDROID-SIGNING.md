# Assinatura Android: procedimento atual

A chave privada existente permanece na Oracle, sob controle do publicador restrito. Não gere outra chave nem envie o keystore ao GitHub. Os comandos e IDs fixos da antiga preparação offline e do workflow android-owner-sign.yml são históricos, preservados no Git e não devem ser executados como procedimento atual.

Siga o [README](README.md), [procedimento de publicação Android](ANDROID-PUBLICACAO.md) e [credenciais e recuperação](docs/credenciais-e-publicacao.md). Preserve o pacote com.petherson.avc, a assinatura original, o backup cifrado e o versionCode crescente. O workflow manual aprovado exige o candidato e o SHA exatos; a VM verifica assinatura, manifesto e distribuição. Não publique APKs privados como GitHub Releases.
