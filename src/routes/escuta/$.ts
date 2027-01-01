import { createFileRoute } from "@tanstack/react-router";

import { isFeed } from "@/lib/iss/listen-archive";

function missing() {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Escuta</title></head><body style="background:#09080c;color:#f6efe4;font-family:system-ui"><main style="max-width:32rem;margin:2rem auto;padding:1rem"><img src="/brand/marca.svg" width="160" alt="Marca de Gabriel Silveira Lima"><img src="/brand/assinatura.svg" width="320" alt="Desenvolvido por Gabriel Silveira Lima"><p>Esse dia não está no arquivo.</p><p><a style="color:#e4b15c" href="/escuta.html">Ver os dias gravados</a></p></main></body></html>`;
  return new Response(html, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

export const Route = createFileRoute("/escuta/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const splat = params._splat ?? "";
        const match = splat.match(/^(lunar|estacao)-(\d{8})\.html$/);
        if (!match || !isFeed(match[1])) return missing();
        try {
          const { renderSavedDay } = await import("@/lib/iss/translate.server");
          const html = await renderSavedDay(match[1], match[2]);
          return new Response(html, {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "no-store",
            },
          });
        } catch {
          return missing();
        }
      },
    },
  },
});
