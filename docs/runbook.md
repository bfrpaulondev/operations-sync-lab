# Publicação e diagnóstico

1. Abrir PR e aguardar o job quality: tipos, testes unitários/integração, E2E e build do container.
2. Fundir apenas o SHA revisto com os checks verdes. No Render, selecionar main, runtime Docker, plano gratuito, sem disco pago e health check /healthz.
3. Ligar o repositório através do GitHub App do Render para usar **After CI Checks Pass**. Um serviço criado só a partir de uma URL pública pode exigir deploy manual; o Blueprint não prova que essa configuração está ativa numa instalação específica.
4. Em produção, abrir a página, percorrer duplicado → falha → recuperação e verificar o número de registos. Confirmar o estado de outra sessão e a leitura do contrato em /openapi.json.

O caminho /healthz confirma a disponibilidade do servidor e da base local. Para validar o fluxo no navegador de CI, **E2E_URL="$BASE_URL" npm run test:browser** reutiliza os mesmos cenários e opera apenas em sessões fictícias.

Se um release estiver defeituoso, rever o commit e os logs no Render; voltar ao último deploy saudável ou reverter o PR com um novo commit. Não desativar checks nem colocar segredos em logs. Uma inicialização lenta pode ser cold start do plano gratuito; não é um erro de idempotência. A base do ambiente público é descartável e não deve conter dados reais.
