# Credenciais, assinatura e publicação

Distribuição privada Oracle por publicador restrito; canal experimental autorizado e candidato exato com gates completos. Não publicar APK no GitHub.

## Padrão de nomes

Use `FOREWORD_<FINALIDADE>` em GitHub Actions, maiúsculas e sublinhados. Segredos de autenticação, keystore privado, senhas e chaves privadas ficam em Secrets. Certificados públicos SHA-256 e configurações não sensíveis ficam em Variables quando o contrato do workflow permitir. O nome da variável interna de processo (por exemplo, EXPO_PUBLIC_API_URL ou KEYSTORE_B64) não é renomeado por conveniência.

## Migração aditiva

| Referência legada | Referência canônica |
| --- | --- |
| `secrets.AVC_ANDROID_PUBLISH_SSH_KEY` | `secrets.FOREWORD_ANDROID_PUBLISH_SSH_KEY` |
| `secrets.AVC_ANDROID_PUBLISH_KNOWN_HOSTS` | `secrets.FOREWORD_ANDROID_PUBLISH_KNOWN_HOSTS` |
| `vars.AVC_ANDROID_API_URL` | `vars.FOREWORD_ANDROID_API_URL` |

Durante a transição, o workflow seleciona a referência canônica não vazia e usa a legada como fallback. Cadastre os novos nomes no mesmo escopo da origem (repositório ou environment protegido); não mova secrets para um escopo mais amplo. Não remova nem revogue o nome antigo enquanto não houver backup testado e validação do fluxo novo. Nenhuma mudança no material criptográfico é necessária para renomear.

Nome do certificado público no cofre: `FOREWORD_ANDROID_CERT_SHA256`. A chave e a validação de certificado permanecem no publicador Oracle; não subir uma chave privada para GitHub para simular uniformidade.

## Backup e recuperação

Cofre local do proprietário: `Documents/Assinaturas/Foreword/foreword-frontend/`. Preservar o keystore original e seu alias, senha, certificado público, checksum e metadados de origem/escopo. Cifrar credenciais com o certificado de recuperação do proprietário; guardar a chave privada de recuperação e a senha separadamente. Não versionar ou imprimir valores; não executar exportação genérica de secrets; obter credenciais no provedor original ou cadastrar substitutas com menor privilégio quando não houver valor recuperável. Verificar a decifragem em ambiente independente antes de aposentar a credencial anterior. GitHub não disponibiliza valor plaintext das Actions secrets por API. Um inventário de nomes não é um backup dos valores.

## Publicação

Seguir o README, workflows ativos e gates do repositório. Não criar workflow de publicação alternativo sem justificativa, não usar artefato debug ou chave descartável como release, não contornar CI, pin, checksum, versionCode, aprovação ou restrição de canal. Registrar SHA aprovado, versão, código, certificado público, artefato, checks e destino. Nenhum token no histórico, no changelog, em issues ou logs.
