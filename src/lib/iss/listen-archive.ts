const ARCHIVE = "https://space.rfnet.link/recordings";

export type FeedId = "lunar" | "estacao";

export type ListenClip = {
  file: string;
  url: string;
  seconds: number;
  clock: string;
  portuguese?: string;
};

export type ListenDay = {
  feed: FeedId;
  day: string;
  title: string;
  page: string;
  clips: ListenClip[];
  combined: string | null;
};

type FeedSpec = {
  id: FeedId;
  label: string;
  title: string;
  blurb: string;
  dir: string;
};

export const FEEDS: Record<FeedId, FeedSpec> = {
  lunar: {
    id: "lunar",
    label: "Estação lunar",
    title: "Voz da estação lunar",
    blurb:
      "Cada fala do sobrevoo da Lua na Artemis II, gravada automaticamente a partir do áudio público da NASA. Não precisa de rádio.",
    dir: "artemis2/",
  },
  estacao: {
    id: "estacao",
    label: "ISS",
    title: "Voz da estação",
    blurb:
      "Cada fala da Estação Espacial no áudio público, separada e gravada sozinha. A ISS é quem ainda fala todo dia.",
    dir: "",
  },
};

const DAY = /^\d{8}$/;
const WAV = /^(\d{14})\.wav$/;

const memory = new Map<string, { at: number; text: string }>();
const TTL = 10 * 60 * 1000;

export function isFeed(value: string): value is FeedId {
  return value === "lunar" || value === "estacao";
}

export function pagePath(feed: FeedId, day: string) {
  return `/escuta/${feed}-${day}.html`;
}

export function formatDayLabel(day: string) {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(4, 6)) - 1;
  const d = Number(day.slice(6, 8));
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m, d)));
}

export function formatSpan(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m <= 0) return `${r}s`;
  return `${m}m ${String(r).padStart(2, "0")}s`;
}

export function parseDays(html: string) {
  const found = new Set<string>();
  for (const match of html.matchAll(/href=['"](\d{8})\.(?:ogg|mp3|m3u8)['"]/g)) {
    found.add(match[1]);
  }
  return [...found].sort((a, b) => (a < b ? 1 : -1));
}

export function parsePlaylist(text: string, prefix: string): ListenClip[] {
  const lines = text.split(/\r?\n/);
  const clips: ListenClip[] = [];
  for (let i = 0; i < lines.length; i++) {
    const info = lines[i].match(/^#EXTINF:([0-9.]+),(.*)$/);
    if (!info) continue;
    const file = (lines[i + 1] ?? "").trim();
    if (!WAV.test(file)) continue;
    const seconds = Number(info[1]);
    const clock = info[2].match(/\d{2}:\d{2}:\d{2}/)?.[0] ?? clockFromFile(file);
    clips.push({
      file,
      url: prefix + file,
      seconds: Number.isFinite(seconds) ? seconds : 0,
      clock,
    });
  }
  return clips;
}

function clockFromFile(file: string) {
  const hit = file.match(/^\d{8}(\d{2})(\d{2})(\d{2})/);
  return hit ? `${hit[1]}:${hit[2]}:${hit[3]}` : "";
}

async function pull(url: string) {
  const hit = memory.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.text;
  const res = await fetch(url, {
    headers: { accept: "text/plain,text/html,*/*" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(String(res.status));
  const text = await res.text();
  memory.set(url, { at: Date.now(), text });
  return text;
}

function prefixFor(feed: FeedId) {
  return `${ARCHIVE}/${FEEDS[feed].dir}`;
}

export async function listFeedDays(feed: FeedId) {
  const html = await pull(prefixFor(feed));
  return parseDays(html);
}

export async function loadDay(feed: FeedId, day: string): Promise<ListenDay> {
  if (!DAY.test(day)) throw new Error("dia");
  const prefix = prefixFor(feed);
  const playlist = await pull(`${prefix}${day}.m3u8`);
  const clips = parsePlaylist(playlist, prefix);
  const combinedExt = feed === "lunar" ? "ogg" : "mp3";
  return {
    feed,
    day,
    title: `${FEEDS[feed].title} · ${formatDayLabel(day)}`,
    page: pagePath(feed, day),
    clips,
    combined: clips.length ? null : `${prefix}${day}.${combinedExt}`,
  };
}

export function escapeHtml(value: string) {
  const amp = String.fromCharCode(38);
  return value
    .replaceAll(amp, amp + "amp;")
    .replaceAll("<", amp + "lt;")
    .replaceAll(">", amp + "gt;")
    .replaceAll('"', amp + "quot;");
}

const BRAND = `<figure class="brand"><img src="/brand/marca.svg" width="220" height="220" alt="Marca de Gabriel Silveira Lima"><img src="/brand/assinatura.svg" width="1520" height="440" alt="Desenvolvido por Gabriel Silveira Lima"></figure>`;

const BRAND_CSS = `.brand{margin:1.1rem 0 0;display:grid;justify-items:center;gap:.35rem}.brand img:first-child{width:9rem;height:auto}.brand img:last-child{width:min(100%,22rem);height:auto}`;

export function renderDayHtml(day: ListenDay) {
  const spec = FEEDS[day.feed];
  const payload = JSON.stringify(
    day.clips.map((clip) => ({
      url: clip.url,
      file: clip.file,
      clock: clip.clock,
      seconds: clip.seconds,
      portuguese: clip.portuguese ?? "",
    })),
  ).replaceAll("<", "\\u003c");
  const rows = day.clips
    .map((clip, index) => {
      const said = clip.portuguese ? escapeHtml(clip.portuguese) : "";
      return `<li><button type="button" data-i="${index}"><span>${escapeHtml(clip.clock)}</span><span>${formatSpan(clip.seconds)}</span></button><p class="pt" id="pt-${index}">${said}</p><button type="button" class="tr" data-tr="${index}">${said ? "Ver de novo" : "Traduzir para português"}</button></li>`;
    })
    .join("");
  const combined = day.combined
    ? `<audio class="solo" controls preload="none" src="${escapeHtml(day.combined)}"></audio>`
    : "";
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(day.title)}</title>
<meta name="description" content="${escapeHtml(spec.blurb)}">
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100dvh; background: #09080c; color: #f6efe4;
    font: 16px/1.45 ui-sans-serif, system-ui, sans-serif;
  }
  main { max-width: 32rem; margin: 0 auto; padding: 1.25rem 1rem 7rem; }
  p.kicker { letter-spacing: .16em; text-transform: uppercase; color: #7d7468; font-size: .68rem; }
  h1 { font-size: 1.45rem; font-weight: 600; margin: .35rem 0 .5rem; }
  .note { color: #b3a89a; font-size: .92rem; }
  .row { display: flex; gap: .5rem; margin: 1rem 0; }
  button, .link {
    font: inherit; color: #e4b15c; background: #16131c; border: 1px solid #3a3228;
    border-radius: .9rem; padding: .7rem .9rem; cursor: pointer; text-decoration: none;
  }
  button.play { background: #e4b15c; color: #1a140c; border-color: #e4b15c; font-weight: 600; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: .4rem; }
  li button {
    width: 100%; display: flex; justify-content: space-between; text-align: left; color: #f6efe4;
  }
  li button[aria-current="true"] { border-color: #e4b15c; color: #e4b15c; }
  .dock {
    position: fixed; left: 0; right: 0; bottom: 0; background: #110e16ee;
    border-top: 1px solid #3a3228; padding: .75rem 1rem calc(.75rem + env(safe-area-inset-bottom));
  }
  .dock audio, audio.solo { width: min(32rem, 100%); display: block; margin: .4rem auto 0; }
  .now { text-align: center; color: #b3a89a; font-size: .85rem; }
  .pt { color: #f3d7a4; font-size: .92rem; margin: .15rem .15rem .2rem; white-space: pre-wrap; }
  .pt:empty { display: none; }
  button.tr { background: transparent; border: 0; padding: .15rem .2rem .7rem; }
  ${BRAND_CSS}
</style>
</head>
<body>
<main data-feed="${day.feed}" data-day="${day.day}">
  <p class="kicker">Zênite · gravação pública</p>
  <h1>${escapeHtml(day.title)}</h1>
  ${BRAND}
  <p class="note">${escapeHtml(spec.blurb)} Quem tiver este link escuta no navegador. Traduzir gera o português do Brasil daquela fala e deixa salvo na página. ${day.clips.length} falas neste dia.</p>
  <div class="row">
    <button class="play" type="button" id="all">Ouvir tudo</button>
    <button type="button" id="copy">Copiar link</button>
    <a class="link" href="/escuta.html">Outros dias</a>
  </div>
  ${combined}
  <ul id="list">${rows}</ul>
</main>
<div class="dock">
  <div class="now" id="now">Escolha uma fala, ou ouça o dia inteiro.</div>
  <audio id="player" controls preload="none"></audio>
</div>
<script type="application/json" id="clips">${payload}</script>
<script>
  const clips = JSON.parse(document.getElementById("clips").textContent || "[]");
  const player = document.getElementById("player");
  const now = document.getElementById("now");
  const buttons = [...document.querySelectorAll("#list button")];
  let index = -1;
  let chain = false;
  function mark(i) {
    buttons.forEach((btn, n) => btn.setAttribute("aria-current", n === i ? "true" : "false"));
    const clip = clips[i];
    if (!clip) return;
    now.textContent = clip.clock + " · " + (i + 1) + " de " + clips.length;
    if (buttons[i]) buttons[i].scrollIntoView({ block: "nearest" });
  }
  function playAt(i) {
    const clip = clips[i];
    if (!clip) { chain = false; return; }
    index = i;
    mark(i);
    player.src = clip.url;
    player.play().catch(() => { now.textContent = "O navegador segurou o áudio. Toque em ouvir de novo."; });
  }
  buttons.forEach((btn) => btn.addEventListener("click", () => { chain = true; playAt(Number(btn.dataset.i)); }));
  document.getElementById("all").addEventListener("click", () => { chain = true; playAt(0); });
  player.addEventListener("ended", () => { if (chain) playAt(index + 1); });
  document.getElementById("copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); now.textContent = "Link copiado."; }
    catch { now.textContent = location.href; }
  });
  const meta = document.querySelector("main");
  document.querySelectorAll("[data-tr]").forEach((btn) => btn.addEventListener("click", async () => {
    const i = Number(btn.getAttribute("data-tr"));
    const clip = clips[i];
    const slot = document.getElementById("pt-" + i);
    if (!clip || !slot) return;
    if (clip.portuguese) { slot.textContent = clip.portuguese; return; }
    btn.disabled = true;
    btn.textContent = "Traduzindo…";
    now.textContent = "Traduzindo esta fala para português do Brasil…";
    try {
      const res = await fetch("/escuta/traduzir", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ feed: meta.dataset.feed, day: meta.dataset.day, file: clip.file }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error("falha");
      clip.portuguese = data.portuguese;
      slot.textContent = data.portuguese;
      btn.textContent = "Ver de novo";
      btn.disabled = false;
      now.textContent = clip.clock + " · tradução salva neste link";
    } catch {
      btn.disabled = false;
      btn.textContent = "Traduzir para português";
      now.textContent = "Não deu para traduzir agora. Tente esta fala de novo.";
    }
  }));
</script>
</body>
</html>`;
}

export function renderIndexHtml(days: Record<FeedId, string[]>) {
  const block = (feed: FeedId) => {
    const spec = FEEDS[feed];
    const links = days[feed]
      .map((day) => {
        const href = pagePath(feed, day);
        return `<li><a href="${href}">${escapeHtml(formatDayLabel(day))}</a></li>`;
      })
      .join("");
    return `<section><p class="kicker">${escapeHtml(spec.label)}</p><h2>${escapeHtml(spec.title)}</h2><p class="note">${escapeHtml(spec.blurb)}</p><ul>${links || "<li>Nenhum dia no arquivo agora.</li>"}</ul></section>`;
  };
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zênite · escuta gravada</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #09080c; color: #f6efe4; font: 16px/1.45 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 32rem; margin: 0 auto; padding: 1.25rem 1rem 2rem; }
  a { color: #e4b15c; }
  h1 { font-size: 1.5rem; margin: .3rem 0 .4rem; }
  h2 { font-size: 1.1rem; margin: 0 0 .4rem; }
  .kicker { letter-spacing: .16em; text-transform: uppercase; color: #7d7468; font-size: .68rem; }
  .note { color: #b3a89a; }
  ul { padding: 0; list-style: none; display: grid; gap: .35rem; }
  li a { display: block; padding: .75rem .9rem; border: 1px solid #3a3228; border-radius: .9rem; text-decoration: none; background: #16131c; }
  section { margin-top: 1.5rem; }
  ${BRAND_CSS}
</style>
</head>
<body>
<main>
  <p class="kicker">Zênite</p>
  <h1>Escuta gravada</h1>
  ${BRAND}
  <p class="note">Cada dia é uma página HTML. Quem tiver o link ouve as falas no navegador, sem conta e sem rádio. A gravação vem do áudio público da NASA, já separado fala por fala.</p>
  ${block("lunar")}
  ${block("estacao")}
  <p class="note"><a href="/">Voltar ao Zênite</a></p>
</main>
</body>
</html>`;
}
