import savedLines from "./voice-pt.json";
import { isFeed, loadDay, renderDayHtml, type FeedId, type ListenDay } from "./listen-archive";

type SavedLine = { feed: string; day: string; file: string; portuguese: string };

function readSaved(): Map<string, SavedLine> {
  const map = new Map<string, SavedLine>();
  for (const [id, row] of Object.entries(savedLines as Record<string, SavedLine>)) {
    if (row?.portuguese && row.file) map.set(id, row);
  }
  return map;
}

const store = ((globalThis as typeof globalThis & { __zeniteLines?: Map<string, SavedLine> }).__zeniteLines ??=
  readSaved());

export async function withSaved(feed: FeedId, day: string, recorded: ListenDay) {
  const saved = await linesForDay(feed, day);
  const byFile = new Map(saved.map((row) => [row.file, row.portuguese]));
  return {
    ...recorded,
    clips: recorded.clips.map((clip) => ({
      ...clip,
      portuguese: byFile.get(clip.file) || undefined,
    })),
  };
}

export async function renderSavedDay(feed: FeedId, day: string) {
  return renderDayHtml(await withSaved(feed, day, await loadDay(feed, day)));
}

const busy = new Set<string>();

export async function linesForDay(feed: FeedId, day: string) {
  return [...store.values()].filter((row) => row.feed === feed && row.day === day);
}

export async function translateLine(feed: string, day: string, file: string) {
  if (!isFeed(feed) || !/^\d{8}$/.test(day) || !/^\d{14}\.wav$/.test(file)) {
    return { ok: false as const, error: "Essa fala não existe." };
  }
  const id = `${feed}:${day}:${file}`;
  const cached = store.get(id);
  if (cached) return { ok: true as const, portuguese: cached.portuguese, cached: true };
  if (busy.has(id)) return { ok: false as const, error: "Esta fala já está sendo traduzida." };

  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) return { ok: false as const, error: "A tradução não está disponível agora." };

  busy.add(id);
  try {
    const recorded = await loadDay(feed, day);
    const clip = recorded.clips.find((item) => item.file === file);
    if (!clip) return { ok: false as const, error: "Essa fala não está neste dia." };
    if (clip.seconds > 180) {
      return { ok: false as const, error: "Essa fala passa de 3 minutos. Escolha outra." };
    }

    const audioRes = await fetch(clip.url, { signal: AbortSignal.timeout(25000) });
    if (!audioRes.ok) return { ok: false as const, error: "O áudio não abriu." };
    const audio = new Uint8Array(await audioRes.arrayBuffer());
    if (audio.byteLength > 12_000_000) {
      return { ok: false as const, error: "Esse áudio é grande demais para traduzir." };
    }

    const form = new FormData();
    form.set("model", "grok-voice-transcribe-2.0");
    form.set("language", "en");
    form.set("file", new File([audio], file, { type: "audio/wav" }));
    const stt = await fetch("https://api.x.ai/v1/stt", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(90000),
    });
    if (!stt.ok) return { ok: false as const, error: "Não consegui ouvir esta gravação." };
    const heard = (await stt.json()) as { text?: string };
    const transcript = (heard.text ?? "").replace(/\s+/g, " ").trim().slice(0, 4000);

    let portuguese = "(sem fala clara)";
    if (transcript) {
      const chat = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(40000),
        body: JSON.stringify({
          model: "grok-4.5",
          max_tokens: 700,
          temperature: 0.2,
          messages: [
            {
              role: "user",
              content:
                "Traduza para português do Brasil, no tom falado de rádio entre tripulação e controle. Mantenha indicativos, números e siglas. Se não houver fala, responda só: (sem fala clara). Não explique.\n\n" +
                transcript,
            },
          ],
        }),
      });
      if (!chat.ok) return { ok: false as const, error: "Não consegui traduzir esta fala." };
      const body = (await chat.json()) as { choices?: { message?: { content?: string } }[] };
      portuguese = (body.choices?.[0]?.message?.content ?? "").trim() || "(sem fala clara)";
    }

    store.set(id, { feed, day, file, portuguese });
    return { ok: true as const, portuguese, cached: false };
  } finally {
    busy.delete(id);
  }
}
