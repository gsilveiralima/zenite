import { useEffect, useRef, useState } from "react";

import { fetchListenCatalog, fetchListenDay, translateClip } from "@/lib/iss/listen.functions";
import { formatDayLabel, formatSpan, pagePath, type FeedId, type ListenClip } from "@/lib/iss/listen-archive";

type Catalog = Awaited<ReturnType<typeof fetchListenCatalog>>;

export function ListenPanel() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [feed, setFeed] = useState<FeedId>("lunar");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [clips, setClips] = useState<ListenClip[]>([]);
  const [note, setNote] = useState("Buscando as gravações…");
  const [index, setIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const chain = useRef(false);

  useEffect(() => {
    let cancel = false;
    fetchListenCatalog()
      .then((next) => {
        if (cancel) return;
        setCatalog(next);
        const preferred = next.lunar.days.includes("20260406") ? "20260406" : next.lunar.days[0];
        setDay(preferred ?? null);
        setNote(preferred ? "" : "O arquivo público não respondeu.");
      })
      .catch(() => {
        if (!cancel) setNote("O arquivo público não respondeu.");
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!day) return;
    let cancel = false;
    setNote("Abrindo as falas deste dia…");
    setClips([]);
    setIndex(null);
    fetchListenDay({ data: { feed, day } })
      .then((recorded) => {
        if (cancel) return;
        setClips(recorded.clips);
        setNote(recorded.clips.length ? "" : "Este dia não tem falas separadas.");
      })
      .catch(() => {
        if (!cancel) setNote("Não deu para abrir este dia.");
      });
    return () => {
      cancel = true;
    };
  }, [feed, day]);

  function playFrom(start: number) {
    const clip = clips[start];
    const audio = audioRef.current;
    if (!clip || !audio) return;
    chain.current = true;
    setIndex(start);
    audio.src = clip.url;
    void audio.play().catch(() => setNote("O navegador segurou o áudio. Toque de novo."));
  }

  async function translateAt(position: number) {
    const clip = clips[position];
    if (!clip || !day || busy != null) return;
    if (clip.portuguese) return;
    setBusy(position);
    setNote("Traduzindo esta fala para português do Brasil…");
    try {
      const result = await translateClip({ data: { feed, day, file: clip.file } });
      if (!result.ok) {
        setNote(result.error);
        return;
      }
      setClips((current) =>
        current.map((item, itemIndex) =>
          itemIndex === position ? { ...item, portuguese: result.portuguese } : item,
        ),
      );
      setNote("Tradução salva. Quem abrir o link HTML deste dia também vê.");
    } catch {
      setNote("Não deu para traduzir agora.");
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!day) return;
    const url = `${window.location.origin}${pagePath(feed, day)}`;
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link HTML copiado.");
    } catch {
      setNote(url);
    }
  }

  const days = catalog?.[feed].days ?? [];
  const blurb = catalog?.[feed].blurb;

  return (
    <section className="space-y-4">
      <p className="text-sm text-muted">{blurb}</p>
      <div className="grid grid-cols-2 gap-2">
        {(["lunar", "estacao"] as const).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setFeed(id);
              const list = catalog?.[id].days ?? [];
              setDay(id === "lunar" && list.includes("20260406") ? "20260406" : (list[0] ?? null));
            }}
            className={`rounded-xl border px-3 py-3 text-sm ${
              feed === id ? "border-gold text-gold" : "border-line text-muted"
            }`}
          >
            {id === "lunar" ? "Estação lunar" : "ISS"}
          </button>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setDay(item)}
            className={`shrink-0 rounded-full border px-3 py-2 text-sm ${
              item === day ? "border-gold text-gold" : "border-line text-muted"
            }`}
          >
            {formatDayLabel(item)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => playFrom(0)}
          disabled={!clips.length}
          className="rounded-xl bg-gold px-3 py-3 text-sm font-medium text-ink disabled:opacity-40"
        >
          Ouvir tudo
        </button>
        <button type="button" onClick={copyLink} disabled={!day} className="rounded-xl border border-line px-3 py-3 text-sm text-gold">
          Copiar link HTML
        </button>
        {day && (
          <a className="rounded-xl border border-line px-3 py-3 text-sm text-gold" href={pagePath(feed, day)}>
            Abrir página
          </a>
        )}
      </div>
      {note && <p className="text-sm text-muted">{note}</p>}
      <audio
        ref={audioRef}
        controls
        preload="none"
        className="w-full"
        onEnded={() => {
          if (!chain.current || index == null) return;
          if (index + 1 < clips.length) playFrom(index + 1);
          else chain.current = false;
        }}
      />
      <ul className="max-h-[28rem] space-y-2 overflow-y-auto">
        {clips.map((clip, position) => (
          <li key={clip.file} className="rounded-xl border border-line bg-surface px-3 py-2">
            <button type="button" onClick={() => playFrom(position)} className="flex w-full items-baseline justify-between text-left">
              <span className={position === index ? "text-gold" : "text-fg"}>{clip.clock}</span>
              <span className="readout text-sm">{formatSpan(clip.seconds)}</span>
            </button>
            {clip.portuguese && <p className="mt-1 text-sm text-gold-2">{clip.portuguese}</p>}
            <button
              type="button"
              onClick={() => translateAt(position)}
              disabled={busy != null}
              className="mt-1 text-sm text-gold disabled:opacity-40"
            >
              {clip.portuguese ? "Traduzido" : busy === position ? "Traduzindo…" : "Traduzir para português"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
