import { externalDescription, type ExternalProductFields } from "./barcode";

// Free public product databases (Open Food Facts family); no key is required.
const SOURCES = [
  { name: "Open Food Facts", host: "https://world.openfoodfacts.org" },
  { name: "Open Products Facts", host: "https://world.openproductsfacts.org" },
  { name: "Open Beauty Facts", host: "https://world.openbeautyfacts.org" },
] as const;
const FIELDS = "product_name,product_name_pt,generic_name_pt,generic_name,brands,quantity";

async function querySource(source: (typeof SOURCES)[number], code: string): Promise<string | null> {
  const response = await fetch(`${source.host}/api/v2/product/${code}?fields=${FIELDS}`, {
    headers: { "User-Agent": "PousadaValeDoSolAdmin/1.0 (pousadavaledosol2024@gmail.com)", Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const body = (await response.json()) as { status?: unknown; product?: ExternalProductFields };
  if (body.status !== 1 || !body.product) return null;
  return externalDescription(body.product);
}

export type OnlineLookup = { found: true; description: string; source: string } | { found: false; unavailable: boolean };

export async function lookupBarcodeOnlineServer(code: string): Promise<OnlineLookup> {
  let failures = 0;
  const [first, ...rest] = SOURCES;
  try { const hit = await querySource(first, code); if (hit) return { found: true, description: hit, source: first.name }; }
  catch (error) { failures++; console.warn("barcode lookup failed", first.name, error); }
  const results = await Promise.allSettled(rest.map(async (s) => ({ s, hit: await querySource(s, code) })));
  for (const r of results) {
    if (r.status === "rejected") { failures++; continue; }
    if (r.value.hit) return { found: true, description: r.value.hit, source: r.value.s.name };
  }
  return { found: false, unavailable: failures === SOURCES.length };
}
