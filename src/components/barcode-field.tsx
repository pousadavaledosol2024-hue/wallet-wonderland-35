import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Loader2, ScanBarcode } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lookupBarcodeOnline } from "@/lib/barcode.functions";
import { barcodeProblem, normalizeBarcode } from "@/lib/barcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Kind = "products" | "ingredients";
type Status =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "duplicate"; name: string }
  | { kind: "suggestion"; description: string; source: string; applied: boolean }
  | { kind: "none"; unavailable: boolean };

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (options: { formats: string[] }) => Detector;
const detectorCtor = () => (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;

/**
 * Barcode input for product/stock forms. Reading (scanner + Enter) or typing a valid EAN/GTIN looks up the
 * description: first in this account's products and stock items, then in public product databases.
 * The text found only fills the name when it is empty; otherwise staff choose to apply it, and can always edit.
 */
export function BarcodeField({ id, kind, value, onChange, excludeId, currentName, onUseDescription, internalCode }: {
  id: string; kind: Kind; value: string; onChange: (value: string) => void; excludeId?: string;
  currentName: string; onUseDescription: (description: string) => void; internalCode?: string | null;
}) {
  const online = useServerFn(lookupBarcodeOnline);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [camera, setCamera] = useState(false);
  const [canScan, setCanScan] = useState(false);
  const looked = useRef(normalizeBarcode(value));
  const nameRef = useRef(currentName);
  nameRef.current = currentName;
  const code = normalizeBarcode(value);
  const problem = barcodeProblem(code);

  useEffect(() => { setCanScan(Boolean(detectorCtor()) && Boolean(navigator.mediaDevices?.getUserMedia)); }, []);

  async function lookup(raw: string, force = false) {
    const target = normalizeBarcode(raw);
    if (!target || barcodeProblem(target) || (!force && looked.current === target)) return;
    looked.current = target;
    setStatus({ kind: "loading" });
    const [products, ingredients] = await Promise.all([
      supabase.from("products").select("id, name, active").eq("barcode", target).limit(5),
      supabase.from("ingredients").select("id, name").eq("barcode", target).limit(5),
    ]);
    if (looked.current !== target) return;
    const sameTable = (kind === "products" ? (products.data ?? []).filter((p) => p.active) : ingredients.data ?? []).find((r) => r.id !== excludeId);
    if (sameTable) return void setStatus({ kind: "duplicate", name: sameTable.name });
    const local = [...(products.data ?? []), ...(ingredients.data ?? [])].find((r) => r.id !== excludeId);
    let found: { description: string; source: string } | null = local ? { description: local.name, source: "cadastro do sistema" } : null;
    let unavailable = false;
    if (!found) {
      try {
        const result = await online({ data: { barcode: target } });
        if (result.found) found = { description: result.description, source: result.source };
        else unavailable = result.unavailable;
      } catch { unavailable = true; }
    }
    if (looked.current !== target) return;
    if (!found) return void setStatus({ kind: "none", unavailable });
    const apply = !nameRef.current.trim();
    if (apply) onUseDescription(found.description);
    setStatus({ kind: "suggestion", ...found, applied: apply });
  }

  // Scanners usually end with Enter; typed codes are looked up once they form a valid EAN/GTIN.
  useEffect(() => {
    if (!code || problem) { if (!code) setStatus({ kind: "idle" }); return; }
    const timer = setTimeout(() => { void lookup(code); }, 350);
    return () => clearTimeout(timer);
  }, [code, problem]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="space-y-1">
    <Label htmlFor={id}>Código de barras (EAN/GTIN)</Label>
    <div className="flex gap-2">
      <Input id={id} inputMode="numeric" autoComplete="off" maxLength={20} placeholder="Leia com o leitor ou digite" value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void lookup(value, true); } }} />
      <Button type="button" variant="outline" size="icon" title="Buscar descrição" aria-label="Buscar descrição pelo código de barras" disabled={!code || Boolean(problem) || status.kind === "loading"} onClick={() => void lookup(value, true)}>
        {status.kind === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanBarcode className="h-4 w-4" />}
      </Button>
      {canScan && <Button type="button" variant="outline" size="icon" title="Ler com a câmera" aria-label="Ler código de barras com a câmera" onClick={() => setCamera(true)}><Camera className="h-4 w-4" /></Button>}
    </div>
    {problem ? <p className="text-xs text-destructive">{problem}</p>
      : status.kind === "loading" ? <p className="text-xs text-muted-foreground">Buscando descrição…</p>
      : status.kind === "duplicate" ? <p className="text-xs text-destructive">Este código já está cadastrado em “{status.name}”.</p>
      : status.kind === "suggestion" ? <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{status.applied ? "Descrição preenchida" : "Encontrado"} ({status.source}): <span className="font-medium text-foreground">{status.description}</span>{status.applied && " — revise antes de salvar."}</span>
          {!status.applied && <Button type="button" size="sm" variant="secondary" className="h-7" onClick={() => { onUseDescription(status.description); setStatus({ ...status, applied: true }); }}>Usar esta descrição</Button>}
        </div>
      : status.kind === "none" ? <p className="text-xs text-muted-foreground">{status.unavailable ? "Não foi possível consultar a base pública agora." : "Descrição não encontrada."} Preencha o nome manualmente.</p>
      : <p className="text-xs text-muted-foreground">{internalCode ? <>Sem código de barras, use o código interno <span className="font-mono font-medium text-foreground">{internalCode}</span>.</> : "Opcional. Sem código de barras, o sistema gera um código interno (INT-0001…) ao salvar."}</p>}
    {camera && <CameraScanner onClose={() => setCamera(false)} onRead={(read) => { setCamera(false); onChange(read); void lookup(read, true); }} />}
  </div>;
}

function CameraScanner({ onClose, onRead }: { onClose: () => void; onRead: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const readRef = useRef(onRead);
  readRef.current = onRead;
  useEffect(() => {
    const Ctor = detectorCtor();
    if (!Ctor) return;
    let stream: MediaStream | null = null, stop = false, timer: ReturnType<typeof setTimeout> | undefined;
    const detector = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "itf"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stop || !video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            const hit = codes.map((c) => normalizeBarcode(c.rawValue)).find((c) => !barcodeProblem(c));
            if (hit) { stop = true; readRef.current(hit); return; }
          } catch { /* frame not ready */ }
          timer = setTimeout(() => void tick(), 250);
        };
        void tick();
      } catch { setError("Não foi possível abrir a câmera. Permita o acesso ou digite o código."); }
    })();
    return () => { stop = true; if (timer) clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent><DialogHeader><DialogTitle>Ler código de barras</DialogTitle></DialogHeader>
    {error ? <p className="text-sm text-destructive">{error}</p> : <><video ref={video} className="aspect-video w-full rounded-md bg-muted object-cover" muted playsInline /><p className="text-sm text-muted-foreground">Aponte a câmera para o código de barras.</p></>}
  </DialogContent></Dialog>;
}
