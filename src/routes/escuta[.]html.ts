import { createFileRoute } from "@tanstack/react-router";

import { listFeedDays, renderIndexHtml } from "@/lib/iss/listen-archive";

export const Route = createFileRoute("/escuta.html")({
  server: {
    handlers: {
      GET: async () => {
        const [lunar, estacao] = await Promise.all([
          listFeedDays("lunar").catch(() => [] as string[]),
          listFeedDays("estacao").catch(() => [] as string[]),
        ]);
        return new Response(renderIndexHtml({ lunar: lunar.slice(0, 16), estacao: estacao.slice(0, 12) }), {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "public, max-age=300",
          },
        });
      },
    },
  },
});
