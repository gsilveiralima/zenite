import { createServerFn } from "@tanstack/react-start";

import { FEEDS, isFeed, listFeedDays, loadDay, type FeedId } from "./listen-archive";

export const fetchListenCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const [lunar, estacao] = await Promise.all([
    listFeedDays("lunar").catch(() => [] as string[]),
    listFeedDays("estacao").catch(() => [] as string[]),
  ]);
  return {
    lunar: { days: lunar.slice(0, 16), label: FEEDS.lunar.label, blurb: FEEDS.lunar.blurb },
    estacao: { days: estacao.slice(0, 12), label: FEEDS.estacao.label, blurb: FEEDS.estacao.blurb },
  };
});

export const fetchListenDay = createServerFn({ method: "GET" })
  .validator((data: { feed: string; day: string }) => {
    if (!data || !isFeed(data.feed) || !/^\d{8}$/.test(data.day)) throw new Error("pedido");
    return { feed: data.feed as FeedId, day: data.day };
  })
  .handler(async ({ data }) => {
    const { withSaved } = await import("./translate.server");
    return withSaved(data.feed, data.day, await loadDay(data.feed, data.day));
  });

export const translateClip = createServerFn({ method: "POST" })
  .validator((data: { feed: string; day: string; file: string }) => data)
  .handler(async ({ data }) => {
    const { translateLine } = await import("./translate.server");
    return translateLine(data.feed, data.day, data.file);
  });
