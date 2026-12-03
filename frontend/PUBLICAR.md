# Publicar o CS Hub em admin.calory.com.br/hub/

O CS Hub fala com a API do painel (`/api/*.php`) no mesmo domínio, então a versão de produção é gerada assim
(Git Bash: `MSYS_NO_PATHCONV=1` para o `/hub/` não virar caminho do Windows):

```
cd frontend
MSYS_NO_PATHCONV=1 VITE_CSADMIN_BASE=/api VITE_ROTEADOR=hash \
  npx vite build --base=/hub/ --outDir dist-hub --emptyOutDir
```

- `VITE_CSADMIN_BASE=/api`: no desenvolvimento a API passa pelo proxy `/csadmin`; em produção é `/api`.
- `VITE_ROTEADOR=hash`: rotas como `/hub/#/clientes`; o nginx não precisa devolver o index.html.
- O nginx manda CSP `default-src 'self'` e `X-Frame-Options: DENY`: nada de iframe, CDN ou script de fora.
  Por isso os PDFs são desenhados com o pdf.js do próprio painel (`/assets/pdfjs`), ver `PdfModal.tsx`.

Envio (chave SSH e porta do deploy do painel, ver `tools/deploy.php` no CSAdmin):
`tar -cf - -C dist-hub . | ssh ... "cd /www/wwwroot/admin.calory.com.br && mkdir -p hub && tar -xf - -C hub && chown -R www:www hub"`.
Voltar atrás: apagar a pasta `hub` (o painel antigo na raiz não é tocado).

## Raiz de admin.calory.com.br (desde 03/12/2026)

A raiz `/` abre o CS Hub: o `index.html` da raiz do servidor é uma **cópia** do `hub/index.html` do build.
Depois de enviar a pasta `hub/` (passos acima), copie também o index na raiz, senão ele aponta para arquivos antigos:

    cd /www/wwwroot/admin.calory.com.br && cp hub/index.html index.html && chown www:www index.html

O painel antigo continua em https://admin.calory.com.br/painel-antigo.html (o `tools/deploy.php` do CSAdmin
publica esse arquivo). Voltar atrás: `cp painel-antigo.html index.html` no servidor.
