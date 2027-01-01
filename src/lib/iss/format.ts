const ROSE = ["N", "NNE", "NE", "ENE", "L", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];

const SPOKEN: Record<string, string> = {
  N: "o norte",
  NNE: "o nornordeste",
  NE: "o nordeste",
  ENE: "o lés-nordeste",
  L: "o leste",
  ESE: "o lés-sudeste",
  SE: "o sudeste",
  SSE: "o sul-sudeste",
  S: "o sul",
  SSO: "o sul-sudoeste",
  SO: "o sudoeste",
  OSO: "o oés-sudoeste",
  O: "o oeste",
  ONO: "o oés-noroeste",
  NO: "o noroeste",
  NNO: "o nornoroeste",
};

export function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  } catch {
    return "America/Sao_Paulo";
  }
}

export function roseName(deg: number) {
  const d = (deg % 360 + 360) % 360;
  return ROSE[Math.round(d / 22.5) % 16];
}

export function spokenDirection(deg: number) {
  return SPOKEN[roseName(deg)] ?? "o horizonte";
}

export function bearing(deg: number, digits = 1) {
  const d = (deg % 360 + 360) % 360;
  return `${roseName(d)} (${d.toFixed(digits)}°)`;
}

export function signedDeg(value: number, digits: number) {
  const abs = Math.abs(value).toFixed(digits);
  if (value < 0) return `−${abs}°`;
  return `${abs}°`;
}

export function formatClock(ms: number, zone = timeZone()) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("hour")}:${get("minute")}:${get("second")}`;
}

export function formatUtc(ms: number) {
  return `${formatClock(ms, "UTC")}Z`;
}

export function formatDay(ms: number, zone = timeZone()) {
  const date = new Date(ms);
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: zone, weekday: "short" })
    .format(date)
    .replace(".", "");
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: zone, day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat("pt-BR", { timeZone: zone, month: "short" })
    .format(date)
    .replace(".", "");
  return `${wd}., ${day} de ${month}.`;
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${String(r).padStart(2, "0")}s`;
}

export function formatCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m ${sec}s`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}

export function formatRa(hours: number) {
  let h = ((hours % 24) + 24) % 24;
  let H = Math.floor(h);
  let mFloat = (h - H) * 60;
  let M = Math.floor(mFloat);
  let S = Math.round((mFloat - M) * 60);
  if (S === 60) {
    S = 0;
    M += 1;
  }
  if (M === 60) {
    M = 0;
    H = (H + 1) % 24;
  }
  return `${H}h ${String(M).padStart(2, "0")}m ${String(S).padStart(2, "0")}s`;
}

export function formatMag(mag: number) {
  const abs = Math.abs(mag).toFixed(1);
  return mag < 0 ? `−${abs}` : abs;
}
