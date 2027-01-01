import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Globe2, Map, LocateFixed, Expand, Shrink, Satellite } from "lucide-react";
import type { GroundPoint, Pass } from "@/lib/iss/predict";
import { loadEarth, paintEarth, type Scene, type Tex } from "./globe-draw";

type Props = {
  center: { lat: number; lon: number };
  onCenter: (c: { lat: number; lon: number }) => void;
  home: { lat: number; lon: number };
  sun: { lat: number; lon: number };
  track: GroundPoint[];
  pass: Pass | null;
  iss: { lat: number; lon: number } | null;
};

export function EarthView({ center, onCenter, home, sun, track, pass, iss }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number; lat: number; lon: number } | null>(null);
  const [tex, setTex] = useState<Tex | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"globe" | "map">("globe");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancel = false;
    loadEarth()
      .then((t) => {
        if (!cancel) setTex(t);
      })
      .catch(() => {
        if (!cancel) setFailed(true);
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !tex) return;
    const draw = () => {
      const scene: Scene = {
        mode,
        centerLat: center.lat,
        centerLon: center.lon,
        sunLat: sun.lat,
        sunLon: sun.lon,
        tracks: [
          { pts: track, width: 1.25, pass: false },
          {
            pts: (pass?.points ?? []).map((p) => ({ lat: p.lat, lon: p.lon, sunlit: p.sunlit })),
            width: 2.25,
            pass: true,
          },
        ],
        iss,
        observer: home,
      };
      baseRef.current = paintEarth(canvas, tex, scene, baseRef.current);
    };
    draw();
    const obs = new ResizeObserver(() => draw());
    obs.observe(canvas);
    return () => obs.disconnect();
  }, [tex, mode, center.lat, center.lon, sun.lat, sun.lon, track, pass, iss, home, expanded]);

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    drag.current = { x: e.clientX, y: e.clientY, lat: center.lat, lon: center.lon };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const scale = mode === "globe" ? 150 : 220;
    const cos = Math.max(0.35, Math.cos((d.lat * Math.PI) / 180));
    let lon = d.lon - (dx / scale) * (180 / Math.PI) / cos;
    let lat = d.lat + (dy / scale) * (180 / Math.PI);
    lat = Math.max(-62, Math.min(62, lat));
    lon = ((((lon + 180) % 360) + 360) % 360) - 180;
    onCenter({ lat, lon });
  }
  function onPointerUp() {
    drag.current = null;
  }

  return (
    <div className={expanded ? "fixed inset-0 z-40 flex flex-col bg-bg safe-pad" : "relative"}>
      <div className={expanded ? "relative min-h-0 flex-1" : "relative aspect-square"}>
        <canvas
          ref={canvasRef}
          className="h-full w-full touch-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label="Globo com a órbita da ISS. Arraste para girar."
        />
        {!tex && !failed && (
          <p className="kicker absolute inset-0 grid place-items-center">Carregando a Terra…</p>
        )}
        {failed && (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-muted">
            Não deu para carregar o mapa da Terra.
          </p>
        )}
        <div className="absolute top-2 left-2 flex flex-col gap-2">
          <IconButton
            label={mode === "globe" ? "Ver mapa" : "Ver globo"}
            onClick={() => {
              baseRef.current = null;
              setMode((m) => (m === "globe" ? "map" : "globe"));
            }}
          >
            {mode === "globe" ? <Map className="size-4" /> : <Globe2 className="size-4" />}
          </IconButton>
        </div>
        <div className="absolute top-2 right-2 flex flex-col gap-2">
          <IconButton label={expanded ? "Reduzir" : "Ampliar"} onClick={() => setExpanded((v) => !v)}>
            {expanded ? <Shrink className="size-4" /> : <Expand className="size-4" />}
          </IconButton>
          <IconButton
            label="Centralizar em você"
            onClick={() => {
              baseRef.current = null;
              onCenter({ lat: home.lat, lon: home.lon });
            }}
          >
            <LocateFixed className="size-4" />
          </IconButton>
          <IconButton
            label="Centralizar na estação"
            onClick={() => {
              if (!iss) return;
              baseRef.current = null;
              onCenter({ lat: iss.lat, lon: iss.lon });
            }}
          >
            <Satellite className="size-4" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-xl border border-line bg-bg-elev/80 text-gold"
    >
      {children}
    </button>
  );
}
