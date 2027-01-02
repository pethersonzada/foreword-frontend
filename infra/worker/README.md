# Worker isolado para homologação Oracle

Referência: issue 9 do backend. Não é instalação nem autorização para executar
carga na VM de produção. O renderer permanece WebGL2 Cinema, com um único job
por processo, mesma resolução/FPS/codec e mesmos limites do ledger.

O host consultado tem 2 vCPUs, 956 MiB de RAM, cerca de 514 MiB disponíveis,
swap compartilhado, e nenhum NVIDIA detectado. A API está ativa com
MemoryMax=256M. O orçamento preliminar de 320 MiB para a renderização é um
teto de isolamento, **não** evidência de que Chromium/Kokoro caibam nele.
O perfil de produção deve ser executado no ambiente otimizado até demonstrar
que o worker cabe nesse teto e não degrada a API. Não subir o limite da VM,
reduzir a qualidade ou usar swap para maquiar essa capacidade.

O modelo systemd exige um usuário separado, releases imutáveis de backend e
frontend em /opt/foreword-render, assets previamente verificados e navegador
local. Não herda o ambiente da API, não acessa sua árvore, não recebe chaves de
provedor, não tem rede externa. Loopback privado permite o servidor Vite.
CPU 50% de um núcleo, MemoryHigh 256 MiB, MemoryMax 320 MiB, sem swap para o
worker, 128 tarefas, baixa prioridade de I/O, OOM contido ao cgroup,
pré-verificação de 512 MiB disponíveis e 2 GiB de disco livre. Não habilitar
automaticamente no boot. Medir cgroup memory.peak, CPU, PSI, disco e latência
da API em ambiente separado, depois em janela explicitamente aprovada.

O launcher reaproveita o Ledger e AtelierRenderer do backend; o lock local
exclusivo precede a recuperação, que marca tentativas interrompidas. A
publicação de resultado depende da validação do backend. Não reprocessa
automaticamente tarefas interrompidas. O ambiente é marcado como oracle
pelo lançador Node; métricas gráficas numéricas passam pelo adaptador restrito.
Em CI o mesmo esquema registra ci; o ambiente otimizado usa optimized.

Distribuição futura é por **job inteiro**, não por quadros ou por um SQLite
compartilhado em rede. O ledger atual é prova de host único: não há roteamento
remoto nem entrega de resultados entre hosts nesta alteração. Antes de ativar
Oracle junto ao ambiente otimizado, implementar no backend um despacho
autenticado com identificação de worker, lease atômico, heartbeat, retry
limitado, verificação de SHA-256 de entrada/saída e isolamento por conta. Sem
acesso direto do worker às credenciais ou banco da API. A capacidade deve
participar da seleção do destino e o ambiente otimizado deve receber a fila
quando Oracle estiver indisponível. Não fechar a issue 9 sem essa homologação.
