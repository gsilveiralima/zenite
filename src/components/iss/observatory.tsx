import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, Check, Copy, Crosshair, Menu, Share2, X } from "lucide-react";
import { fetchIssTle, type TlePayload } from "@/lib/iss/tle.functions";
import { FALLBACK_TLE } from "@/lib/iss/fallback-tle";
import {
  findPasses,
  groundTrack,
  sampleLive,
  subsolar,
  tleEpoch,
  type LiveFix,
  type Pass,
} from "@/lib/iss/predict";
import {
  bearing,
  formatClock,
  formatCountdown,
  formatDay,
  formatDuration,
  formatMag,
  formatRa,
  formatUtc,
  signedDeg,
  spokenDirection,
} from "@/lib/iss/format";
import { GOIANIA, PLACE_KEY, PLACES, type Place } from "@/lib/iss/places";
import { EarthView } from "./earth-view";
import { ListenPanel } from "./listen-panel";
import { SkyRadar } from "./sky-radar";

type Tab = "radar" | "detalhes" | "aovivo" | "escuta";
type Sheet = "passes" | "place" | "about" | "help" | null;

const TABS: { id: Tab; label: string }[] = [
  { id: "radar", label: "Radar" },
  { id: "detalhes", label: "Detalhes" },
  { id: "aovivo", label: "Ao vivo" },
  { id: "escuta", label: "Escuta" },
];

export function Observatory() {
  const [place, setPlace] = useState<Place>(GOIANIA);
  const [tab, setTab] = useState<Tab>("detalhes");
  const [tle, setTle] = useState<TlePayload>({
    ...FALLBACK_TLE,
    fetchedAt: 0,
    serverNow: 0,
    source: "fallback",
  });
  const [now, setNow] = useState<number | null>(null);
  const [passes, setPasses] = useState<Pass[]>([]);
  const [selectedAos, setSelectedAos] = useState<number | null>(null);
  const [live, setLive] = useState<LiveFix | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [copied, setCopied] = useState(false);
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [center, setCenter] = useState({ lat: GOIANIA.lat, lon: GOIANIA.lon });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PLACE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Place;
        if (Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) {
          setPlace(saved);
          setCenter({ lat: saved.lat, lon: saved.lon });
        }
      }
    } catch {
      /* ignore broken storage */
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    fetchIssTle()
      .then((payload) => {
        if (!cancel) setTle(payload);
      })
      .catch(() => {
        /* a cópia local continua valendo */
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!tle) return;
    let cancel = false;
    const run = () => {
      const list = findPasses(tle.line1, tle.line2, place, Date.now(), 16);
      if (cancel) return;
      setPasses(list);
      setSelectedAos((current) => {
        if (current && list.some((p) => p.aos === current && p.los > Date.now())) return current;
        const upcoming = list.find((p) => p.los > Date.now());
        return upcoming?.aos ?? list[0]?.aos ?? null;
      });
      setReady(true);
    };
    run();
    const refresh = window.setInterval(run, 5 * 60 * 1000);
    return () => {
      cancel = true;
      window.clearInterval(refresh);
    };
  }, [tle, place]);

  useEffect(() => {
    if (!tle) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      setLive(sampleLive(tle.line1, tle.line2, place, new Date(t)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [tle, place]);

  const pass = passes.find((p) => p.aos === selectedAos) ?? passes[0] ?? null;
  const epoch = tle ? tleEpoch(tle.line1) : null;
  const track = useMemo(() => {
    if (!tle || now == null) return [];
    return groundTrack(tle.line1, tle.line2, now - 8 * 60_000, 100);
  }, [tle, now == null ? 0 : Math.floor(now / 30_000)]);
  const sun = useMemo(() => (now == null ? { lat: 0, lon: 0 } : subsolar(new Date(now))), [now == null ? 0 : Math.floor((now ?? 0) / 60_000)]);

  function choosePlace(next: Place) {
    setPlace(next);
    setCenter({ lat: next.lat, lon: next.lon });
    localStorage.setItem(PLACE_KEY, JSON.stringify(next));
    setSheet(null);
    setGeoNote(null);
  }

  function useGps() {
    if (!navigator.geolocation) {
      setGeoNote("Este aparelho não entregou a localização.");
      return;
    }
    setGeoNote("Buscando…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        choosePlace({
          name: "Minha posição",
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          altM: pos.coords.altitude ?? place.altM,
        });
      },
      () => setGeoNote("Não foi possível usar o GPS. Escolha uma cidade."),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  async function sharePass() {
    if (!pass) return;
    const text = [
      `ISS · ${formatDay(pass.aos)}`,
      `Começa ${formatClock(pass.aos)} em ${spokenDirection(pass.aosAz)}, a 10° de altura.`,
      `Sobe até ${Math.round(pass.maxEl)}° e dura ${formatDuration(pass.los - pass.aos)}.`,
      pass.brightest ? `Magnitude ${formatMag(pass.brightest.mag)}.` : "",
      "Zênite",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "Passagem da ISS", text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }
    } catch {
      /* dismissed share sheet */
    }
  }

  const active = pass && now != null && now >= pass.aos && now <= pass.los;
  const countdown = pass && now != null ? (active ? pass.los - now : pass.aos - now) : null;
  const skew =
    tle && tle.source === "live" && now != null ? Math.abs(tle.serverNow - now) / 1000 : null;

  return (
    <div className="sky safe-pad relative">
      <div className="sky-stars" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-lg px-4 pb-10">
        <header className="flex items-start justify-between gap-3 pt-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-gold">ISS</h1>
            <p className="text-sm text-muted">International Space Station</p>
            <button type="button" onClick={() => setSheet("place")} className="mt-1 text-left text-sm text-gold">
              {place.name}
            </button>
          </div>
          <div className="flex gap-1">
            <Icon label={copied ? "Copiado" : "Compartilhar passagem"} onClick={sharePass}>
              <Share2 className="size-4" />
            </Icon>
            <Icon label="Próximas passagens" onClick={() => setSheet("passes")}>
              <CalendarDays className="size-4" />
            </Icon>
            <Icon label="Ajustes" onClick={() => setSheet("about")}>
              <Menu className="size-4" />
            </Icon>
          </div>
        </header>

        <nav className="mt-4 grid grid-cols-4 border-b border-line" aria-label="Seções">
          {TABS.map((item) => {
            const on = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`border-b-2 px-1 py-3 text-xs font-medium tracking-wide uppercase leading-tight ${
                  on ? "border-gold text-gold" : "border-transparent text-muted"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <section className="mt-4 grid grid-cols-2 gap-4 border-b border-gold/40 pb-4">
          <div>
            <p className="kicker">{active ? "Ainda visível" : "Visível em"}</p>
            <p className="readout mt-1 text-2xl leading-none">
              {countdown == null ? "—" : countdown < 0 ? "passou" : formatCountdown(countdown)}
            </p>
          </div>
          <div className="text-right">
            <p className="kicker">Duração</p>
            <p className="readout mt-1 text-2xl leading-none">
              {pass ? formatDuration(pass.los - pass.aos) : "—"}
            </p>
          </div>
        </section>

        {!ready && <p className="kicker mt-6">Calculando o céu…</p>}
        {ready && !pass && (
          <p className="mt-6 text-sm text-muted">
            Nenhuma passagem com o céu escuro nos próximos 16 dias a partir daí. Tente outra cidade.
          </p>
        )}

        {tab === "radar" && (
          <div className="mt-4">
            {pass && <p className="mb-2 text-sm text-muted">{formatDay(pass.aos)}</p>}
            <SkyRadar pass={pass} live={live} onHelp={() => setSheet("help")} />
          </div>
        )}

        {tab === "detalhes" && pass && (
          <div className="mt-4 space-y-5">
            <p className="text-sm text-muted">{formatDay(pass.aos)}</p>
            <div className="rounded-2xl border border-line bg-surface px-3 py-4">
              <div className="grid grid-cols-3 gap-y-4">
                <Stat k="Hora inicial" v={formatClock(pass.aos)} />
                <Stat k="Duração" v={formatDuration(pass.los - pass.aos)} center />
                <Stat k="Hora final" v={formatClock(pass.los)} end />
                <Stat k="Elev. inicial" v="10.0°" />
                <Stat k="Elev. máxima" v={signedDeg(pass.maxEl, 1)} center />
                <Stat k="Elev. final" v="10.0°" end />
                <Stat k="Direção inicial" v={bearing(pass.aosAz)} />
                <Stat k="Magnitude" v={pass.brightest ? formatMag(pass.brightest.mag) : "—"} center />
                <Stat k="Direção final" v={bearing(pass.losAz)} end />
              </div>
            </div>
            {pass.brightest && pass.maxLitEl != null && pass.maxEl - pass.maxLitEl > 8 && (
              <p className="rounded-xl border border-line bg-bg-elev px-3 py-3 text-sm text-muted">
                O pico de {Math.round(pass.maxEl)}° cai na sombra da Terra. Ela acende por volta das{" "}
                <span className="text-gold">{formatClock(pass.brightest.t).slice(0, 5)}</span>, já a{" "}
                {Math.round(pass.brightest.el)}° — é aí que chega a magnitude {formatMag(pass.brightest.mag)}.
                No radar, o trecho tracejado ainda está escuro.
              </p>
            )}
            {pass.twilight && (
              <p className="text-sm text-muted">Crepúsculo: o céu ainda não está totalmente escuro.</p>
            )}
            <p className="text-sm text-fg">
              Olhe para {spokenDirection(pass.aosAz)}, um punho acima do horizonte. Ela cruza em linha reta, sem
              piscar.
            </p>
            <EarthView
              center={center}
              onCenter={setCenter}
              home={{ lat: place.lat, lon: place.lon }}
              sun={sun}
              track={track}
              pass={pass}
              iss={live ? { lat: live.lat, lon: live.lon } : null}
            />
            {live && now != null && <NowBlock live={live} now={now} skew={skew} />}
            {tle && (
              <TleBlock
                tle={tle}
                epoch={epoch}
                onCopy={async () => {
                  await navigator.clipboard.writeText(`${tle.name}\n${tle.line1}\n${tle.line2}`);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1400);
                }}
                copied={copied}
              />
            )}
            <PassList passes={passes} selected={pass.aos} now={now} onPick={(aos) => setSelectedAos(aos)} />
          </div>
        )}

        {tab === "aovivo" && (
          <div className="mt-4 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="aspect-video">
                <iframe
                  title="Vídeo ao vivo da NASA a partir da ISS"
                  src="https://www.youtube-nocookie.com/embed/1NnJYU17ulc?rel=0"
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </div>
            <p className="text-sm text-muted">
              Transmissão pública da NASA, de uma câmera externa. Em eclipse a imagem some; às vezes entra um
              trecho gravado.
            </p>
            {live && (
              <div className="rounded-2xl border border-line bg-surface px-4 py-4">
                <p className="kicker">{live.sunlit ? "Iluminada pelo Sol" : "Na sombra da Terra"}</p>
                <p className="readout mt-2 text-xl">
                  {signedDeg(live.lat, 2)} · {signedDeg(live.lon, 2)}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {Math.round(live.altKm)} km · {live.speedKms.toFixed(1)} km/s
                  {live.el > 0 ? ` · no seu céu, ${Math.round(live.el)}° de altura` : " · abaixo do seu horizonte"}
                </p>
              </div>
            )}
            <a
              className="inline-flex text-sm text-gold"
              href="https://www.youtube.com/watch?v=1NnJYU17ulc"
              target="_blank"
              rel="noreferrer"
            >
              Abrir a transmissão no YouTube
            </a>
          </div>
        )}

        {tab === "escuta" && (
          <div className="mt-4">
            <ListenPanel />
          </div>
        )}

        <footer className="mt-10 flex flex-col items-center gap-3 border-t border-line pt-6">
          <img src="/brand/marca.svg" alt="Marca de Gabriel Silveira Lima" width={220} height={220} className="w-40" />
          <img
            src="/brand/assinatura.svg"
            alt="Desenvolvido por Gabriel Silveira Lima"
            width={1520}
            height={440}
            className="w-full max-w-xs"
          />
        </footer>
      </div>

      <Sheet open={sheet === "passes"} title="Passagens" onClose={() => setSheet(null)}>
        <PassList
          passes={passes}
          selected={pass?.aos ?? null}
          now={now}
          onPick={(aos) => {
            setSelectedAos(aos);
            setSheet(null);
            setTab("detalhes");
          }}
        />
      </Sheet>

      <Sheet open={sheet === "place"} title="Onde você está" onClose={() => setSheet(null)}>
        <button
          type="button"
          onClick={useGps}
          className="mb-3 flex w-full items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-3 text-left"
        >
          <Crosshair className="size-4 text-gold" />
          <span>
            <span className="block text-sm text-fg">Usar minha localização</span>
            <span className="block text-sm text-muted">{geoNote ?? "O horizonte muda alguns quilômetros adiante."}</span>
          </span>
        </button>
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {PLACES.map((item) => (
            <li key={item.name}>
              <button
                type="button"
                onClick={() => choosePlace(item)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left hover:bg-surface-2"
              >
                <span className="text-fg">{item.name}</span>
                {place.name === item.name && <Check className="size-4 text-gold" />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === "about"} title="Sobre o Zênite" onClose={() => setSheet(null)}>
        <div className="space-y-4 text-sm text-muted">
          <img
            src="/brand/marca.svg"
            alt="Marca de Gabriel Silveira Lima"
            width={220}
            height={220}
            className="mx-auto w-40"
          />
          <img
            src="/brand/assinatura.svg"
            alt="Desenvolvido por Gabriel Silveira Lima"
            width={1520}
            height={440}
            className="w-full"
          />
          <p>
            A ISS dá uma volta na Terra a cada 92 minutos, a cerca de 420 km. Ela só aparece quando o seu céu
            está escuro e os painéis ainda pegam sol — uma estrela firme, que não pisca, atravessando o céu em
            poucos minutos.
          </p>
          <p>
            A posição sai do modelo SGP4 com os elementos orbitais publicados para o satélite 25544. Magnitude é
            uma estimativa: o brilho real depende do ângulo dos painéis.
          </p>
          <p>Uma passagem entra na lista acima de 10° de altura. O trecho tracejado do radar ainda está na sombra.</p>
          <button type="button" className="text-gold" onClick={() => setSheet("place")}>
            Trocar a cidade · {place.name}
          </button>
        </div>
      </Sheet>

      <Sheet open={sheet === "help"} title="Radar" onClose={() => setSheet(null)}>
        <div className="space-y-3 text-sm text-muted">
          <p>O centro é o zênite, bem acima da sua cabeça. A borda é o horizonte. N, L, S e O são os pontos cardeais.</p>
          <p>A linha dourada é a próxima passagem. A seta mostra o sentido. O ponto claro é onde ela está agora, se já subiu.</p>
          <p>Tracejado: a estação ainda está na sombra e não dá para ver, mesmo que a geometria passe alto.</p>
        </div>
      </Sheet>
    </div>
  );
}

function Icon({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid size-11 place-items-center text-gold">
      {children}
    </button>
  );
}

function Stat({ k, v, center, end }: { k: string; v: string; center?: boolean; end?: boolean }) {
  return (
    <div className={center ? "text-center" : end ? "text-right" : undefined}>
      <p className="kicker">{k}</p>
      <p className="readout mt-1 text-sm leading-snug sm:text-base">{v}</p>
    </div>
  );
}

function NowBlock({ live, now, skew }: { live: LiveFix; now: number; skew: number | null }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">Agora</h2>
      <div className="mt-3 grid grid-cols-3 gap-y-4">
        <Stat k="Latitude" v={signedDeg(live.lat, 4)} />
        <Stat k="Longitude" v={signedDeg(live.lon, 4)} center />
        <Stat k="Altitude" v={`${Math.round(live.altKm)} km`} end />
        <Stat k="Azimute" v={bearing(live.az)} />
        <Stat k="Elevação" v={signedDeg(live.el, 1)} center />
        <Stat k="Distância" v={`${Math.round(live.rangeKm)} km`} end />
        <Stat k="Velocidade" v={`${live.speedKms.toFixed(1)} km/s`} />
        <Stat k="Ascensão reta" v={formatRa(live.raHours)} center />
        <Stat k="Declinação" v={signedDeg(live.decDeg, 1)} end />
        <Stat k="Hora local" v={formatClock(now)} />
        <Stat k="Hora UTC" v={formatUtc(now)} center />
        <Stat k="Diferença NTP" v={skew == null ? "—" : `${skew.toFixed(2)} s`} end />
      </div>
    </section>
  );
}

function TleBlock({
  tle,
  epoch,
  onCopy,
  copied,
}: {
  tle: TlePayload;
  epoch: Date | null;
  onCopy: () => void;
  copied: boolean;
}) {
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Dados orbitais (TLE)</h2>
        <button type="button" onClick={onCopy} className="inline-flex items-center gap-1 text-sm text-gold" aria-label="Copiar TLE">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className="kicker mt-1">
        {tle.source === "live" ? "Atualizado" : "Cópia local"}
        {epoch ? ` · época ${formatDay(epoch.getTime(), "UTC")}` : ""}
      </p>
      <pre className="readout mt-3 overflow-x-auto text-xs leading-relaxed whitespace-pre">
        {`${tle.line1}\n${tle.line2}`}
      </pre>
    </section>
  );
}

function PassList({
  passes,
  selected,
  now,
  onPick,
}: {
  passes: Pass[];
  selected: number | null;
  now: number | null;
  onPick: (aos: number) => void;
}) {
  if (!passes.length) return <p className="text-sm text-muted">Calculando o céu…</p>;
  return (
    <ul className="space-y-2">
      {passes.map((item) => {
        const on = item.aos === selected;
        const gone = now != null && now > item.los;
        return (
          <li key={item.aos}>
            <button
              type="button"
              onClick={() => onPick(item.aos)}
              className={`w-full rounded-xl border px-3 py-3 text-left ${
                on ? "border-gold bg-surface" : "border-line bg-bg-elev"
              }`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-fg">{formatDay(item.aos)}</span>
                <span className="readout text-sm">{item.brightest ? formatMag(item.brightest.mag) : "—"}</span>
              </span>
              <span className="mt-1 block text-sm text-muted">
                {formatClock(item.aos).slice(0, 5)} · {formatDuration(item.los - item.aos)} · máx {Math.round(item.maxEl)}°
                {item.twilight ? " · crepúsculo" : ""}
                {gone ? " · passou" : ""}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-bg/80" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-3xl border border-line bg-bg-elev px-4 pt-4 pb-8 safe-pad">
          <div className="mb-3 flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold text-fg">{title}</Dialog.Title>
            <Dialog.Close className="grid size-11 place-items-center text-gold" aria-label="Fechar">
              <X className="size-5" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
