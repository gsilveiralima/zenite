import { createServerFn } from "@tanstack/react-start";

import { FALLBACK_TLE } from "./fallback-tle";

export type TlePayload = {
  name: string;
  line1: string;
  line2: string;
  fetchedAt: number;
  serverNow: number;
  source: "live" | "fallback";
};

function clean(line: unknown) {
  return typeof line === "string" ? line.trim() : "";
}

export const fetchIssTle = createServerFn({ method: "GET" }).handler(async (): Promise<TlePayload> => {
  const serverNow = Date.now();
  try {
    const res = await fetch("https://api.wheretheiss.at/v1/satellites/25544/tles", {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { line1?: unknown; line2?: unknown; header?: unknown };
    const line1 = clean(data.line1);
    const line2 = clean(data.line2);
    if (!line1.startsWith("1 ") || !line2.startsWith("2 ")) throw new Error("tle");
    return {
      name: clean(data.header) || "ISS (ZARYA)",
      line1,
      line2,
      fetchedAt: Date.now(),
      serverNow: Date.now(),
      source: "live",
    };
  } catch {
    return { ...FALLBACK_TLE, fetchedAt: 0, serverNow, source: "fallback" };
  }
});
