# Foreword
A marca comercial e o launcher usam Foreword. Motion mantém a paleta #1C111C, #FF9D66 e #F43F75.

## Compatibilidade
- `com.petherson.avc` identifica o aplicativo instalado e deve permanecer intacto.
- O namespace Kotlin e os caminhos internos permanecem por compatibilidade de código.
- `avc-google` e o domínio Vercel existente permanecem nos retornos OAuth até validar novos callbacks.
- Os caminhos de distribuição e nomes internos de artefatos permanecem compatíveis com clientes antigos.
- AVC/H.264 designa o codec quando usado nesse contexto.
- Repositórios, serviços, banco, arquivos de assinatura e históricos exigem migração específica com backup e rollback. Nenhum foi renomeado nesta etapa.

## Release 37
O build sem assinatura está no CI 50714563651. O teste de atualização com certificado descartável está no CI 50715283004. A assinatura original deve ser verificada na Oracle pelo proprietário antes da publicação experimental. O script owner-foreword37.py valida os pins e requer confirmação local. O canal stable permanece intacto.

## Pendências
Auditar backend, textos legais, metadados de exportação, workflows e referências restantes antes da migração integral. Validar callbacks e clientes antigos antes de remover aliases. Não alterar logs, backups ou histórico.

## Correção pós-publicação do APK 38

A homologação física da issue #15 identificou a confirmação do instalador atrás do Foreword e a persistência do ícone anterior. O APK 38 distribuído pela Oracle contém `ic_launcher` e `ic_launcher_round` ligados a `avc_motion_background`, `avc_motion_foreground` e `avc_motion_monochrome`. Portanto, o desenho antigo também está no pacote, independentemente de eventual cache do launcher.

O Android passa a derivar o ícone da marca já utilizada no web (`web/public/icons/foreword-dark.svg`), incluindo versões adaptativas para API 26 e API 33, ícone monocromático, cinco densidades, round, abertura e marca interna. Para regenerar: `python3 scripts/generate_foreword_android_assets.py`; para verificar sem reescrever: `python3 scripts/generate_foreword_android_assets.py --check`. O gate portátil `python3 scripts/check_motion_assets.py` confere recursos e manifestos.

O fluxo de instalação mantém PackageInstaller, sessão e verificação criptográfica existentes; a confirmação chega a um receiver explícito não exportado e somente a Activity retomada e com foco abre a Intent de sistema. Não é necessário URI FileProvider para o APK que já foi copiado à sessão. A callback legada é mantida para instalações anteriores. Se o processo for encerrado e a confirmação não estiver mais disponível, o usuário pode cancelar a sessão pendente e repetir a instalação sem baixar novamente.

A issue #15 permanece aberta. Repetir a atualização no aparelho, conferir diálogo imediatamente em primeiro plano, ícone comum e temático, recusa/cancelamento, retorno ao app e preservação de projetos e credenciais. Não publicar esta correção como APK 38 novamente; eventual próxima versão exige novo versionCode e publicação separadamente autorizada.
