import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/escuta/traduzir")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as {
          feed?: string;
          day?: string;
          file?: string;
        } | null;
        const { translateLine } = await import("@/lib/iss/translate.server");
        const result = await translateLine(body?.feed ?? "", body?.day ?? "", body?.file ?? "");
        return Response.json(result);
      },
    },
  },
});
