# Operations Sync Lab

Reconstrução independente para portfólio, inspirada no problema de sincronizar pedidos entre dois sistemas. Não reutiliza código, clientes, dados nem métricas do projeto original. Implementação desenvolvida com assistência de IA; arquitetura e limitações estão documentadas para revisão e discussão técnica.

## O que experimentar

| Cenário | O que deves observar |
| --- | --- |
| Pedido duplicado | Uma referência, um registo no destino e um evento de duplicado. |
| Falha do ERP | O pedido fica persistido, não aparece no destino e tem uma nova tentativa agendada. |
| Recuperação | A fila volta a entregar. O histórico mantém a falha e a confirmação. |
| Reinício | Apaga apenas os pedidos fictícios da tua sessão. |

O painel React consome a API Fastify. Os valores do painel dizem respeito à tua sessão.

## Começar

    npm ci          # Node 24, npm e Git
    npm run build
    npm start       # http://localhost:3000

Em desenvolvimento, usa **npx vite build web --watch** noutro terminal para reconstruir o front. Para um arranque isolado: **docker compose up --build**.

| Configuração | Uso |
| --- | --- |
| PORT | Porta HTTP; 3000 localmente, fornecida pela plataforma em produção. |
| DB_PATH | Caminho SQLite; por omissão ./data/sync.sqlite, Docker usa /data/sync.sqlite. |
| COOKIE_SECURE | true em HTTPS; false no Compose local. |

Sem chaves nem API paga. Em alojamento sem disco persistente, reinício ou novo deploy podem apagar sessões. O Compose conserva dados num volume local. Nenhum dado pessoal é necessário para experimentar.

## Verificação

    npm run check
    npm test
    npm run build
    npx playwright install chromium
    npm run test:browser

**Unitários:** regras com relógio controlado. **Integração:** API, SQLite e persistência após reabrir a base. **E2E:** navegador real, interface + API + base, estados da fila, contagem de duplicados, isolamento de sessão e layout móvel.

[GitHub Actions](https://github.com/bfrpaulondev/operations-sync-lab/actions) corre as verificações em PR e em main, incluindo build e health check do container. O [Blueprint do Render](render.yaml) declara o plano gratuito e o deploy após CI para instalações com GitHub conectado. Ver [runbook](docs/runbook.md) para conferência da publicação e rollback. Referências: [GitHub Actions](https://docs.github.com/en/actions/tutorials/build-and-test-code/building-and-testing-nodejs), [SQLite no Node](https://nodejs.org/docs/latest-v24.x/api/sqlite.html), [Deploys no Render](https://render.com/docs/deploys).

## Organização

- server/application.ts: casos de uso da fila, política de tentativas e porta Store.
- server/sqlite.ts: persistência e destino simulado, com chaves compostas por sessão.
- server/index.ts: camada HTTP, validação, cookies e recursos estáticos.
- web/: React, tokens de interface, estados e consumo da API REST.
- tests/: percursos de utilizador, incluindo mobile.
- [Decisões de arquitetura e limites](docs/architecture.md) · [OpenAPI](docs/openapi.json).

Demo de uma instância. Não é uma alegação de desempenho, de experiência profissional adicional ou de entrega exatamente uma vez entre sistemas reais.
