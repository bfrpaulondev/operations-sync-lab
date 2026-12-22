# Decisões de arquitetura

## Fluxo e fronteiras

    Painel React → API Fastify → Casos de uso
                                       ↑
                            Processador da fila
                                       |
                            Porta Store → SQLite
                                          ├ Pedidos e estado de entrega
                                          ├ Trilho de eventos
                                          └ Registos do ERP fictício

A regra de negócio depende de uma interface, não de Fastify ou da implementação SQLite. Isso permite testar tempo e transições sem rede. A persistência é um adaptador; a mesma porta pode ser substituída numa evolução do projeto. Evitamos frameworks de injeção, classes e microserviços sem benefício para esta escala.

## Idempotência e recuperação

- A identidade do pedido é atribuída na origem simulada e preservada na repetição. (session, id) é única: uma nova tentativa não cria um segundo pedido nem um segundo registo de destino.
- A fila é persistida nos próprios registos de pedido. Uma falha mantém o pedido e agenda o próximo instante. Após as tentativas automáticas de 2, 4 e 8 segundos, o estado pede intervenção. Recuperar o ERP libera também os pedidos que aguardam revisão.
- O simulador ERP grava numa tabela distinta **na mesma base local**; o estado do pedido e o evento são atualizados na mesma transação. Não há transação distribuída nem alegação de entrega exatamente uma vez pela rede.
- Numa integração real, a alternativa seria um outbox transacional com processamento pelo menos uma vez, uma lease da mensagem, chamada HTTP com prazo e chave de idempotência e reconciliação depois de timeouts ambíguos. PostgreSQL, métricas e alertas passariam a ser justificados por volume e operação, não por uma lista de tecnologias.

## Isolamento e operação

O cliente só chama cenários predefinidos; não envia ficheiros, dados de pessoas nem URLs. Cookies opacos separam sessões. A API não guarda o estado no browser nem põe respostas privadas em cache. Há limites de corpo, sessões e pedidos. Isto não substitui autenticação, controlo por função, quotas distribuídas ou auditoria de um ERP real.

As cores, escalas e estados são tokens do CSS. A tabela tem navegação por teclado, estados têm texto além de cor e o layout é testado a 375 px. A UI indica erro e permite tentar novamente.
