import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { configOptions } from "@/lib/admin-config";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  formatDocument, paymentLabel, readReceiptWidth, receiptNumber, receiptPageHeightMm, receiptWidths, ticketPassword,
  type ReceiptData, type ReceiptWidth,
} from "@/lib/receipt";

const brl = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

async function loadReceipt(orderId: string, settings: Record<string, string>): Promise<ReceiptData> {
  const { data: order, error } = await supabase.from("orders").select("*").eq("id", orderId).single();
  if (error || !order) throw Error("Venda não encontrada.");
  const [items, reservation, register] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", orderId).order("created_at"),
    order.reservation_id ? supabase.from("reservations").select("guest_name,guest_document,rooms(name)").eq("id", order.reservation_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    order.cash_register_id
      ? supabase.from("cash_registers").select("operator_name").eq("id", order.cash_register_id).maybeSingle()
      : supabase.from("cash_registers").select("operator_name").eq("status", "aberto").maybeSingle(),
  ]);
  if (items.error) throw Error("Não foi possível carregar os itens.");
  const res = reservation.data as { guest_name: string; guest_document: string | null; rooms: { name: string } | null } | null;
  const roomCharge = Boolean(order.reservation_id) && order.status === "aberta";
  const lines = (items.data ?? []).map((i) => ({ quantity: Number(i.quantity), unit: "UN", description: i.product_name, unitPrice: Number(i.unit_price), total: Number(i.total ?? 0) }));
  const gross = lines.reduce((s, i) => s + i.total, 0);
  return {
    business: {
      name: settings["name"] || "Pousada Vale do Sol", logo: settings["logo_url"] || "/logo.png", address: settings["address"] ?? "",
      cnpj: settings["cnpj"] ?? "", ie: settings["state_registration"] ?? "", phone: settings["phone"] ?? "", whatsapp: settings["whatsapp"] ?? "",
      footer: settings["receipt_footer"] ?? "",
    },
    number: order.number,
    issuedAt: order.closed_at ?? new Date().toISOString(),
    customer: {
      name: res?.guest_name ?? order.customer_name ?? "Consumidor",
      document: formatDocument(order.customer_document ?? res?.guest_document ?? ""),
      place: res?.rooms?.name ?? order.table_label ?? "",
    },
    cashier: register.data?.operator_name ?? "",
    items: lines,
    gross,
    discount: Number(order.discount),
    surcharge: Number(order.surcharge ?? 0),
    total: order.status === "fechada" ? Number(order.total) : Math.max(0, gross - Number(order.discount) + Number(order.surcharge ?? 0)),
    payment: paymentLabel(order.payment_method, roomCharge),
    received: order.amount_received == null ? null : Number(order.amount_received),
    change: Number(order.change_amount ?? 0),
  };
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`thermal-row ${strong ? "thermal-strong" : ""}`}><span>{label}</span><span>{value}</span></div>;
}

export function ThermalReceipt({ data, width }: { data: ReceiptData; width: ReceiptWidth }) {
  const b = data.business;
  const issued = new Date(data.issuedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const wide = width === "80";
  return (
    <div className="thermal-receipt" data-width={width}>
      <header className="thermal-center">
        {b.logo && <img src={b.logo} alt={b.name} className="thermal-logo" />}
        <p className="thermal-title">{b.name}</p>
        {b.address && <p>{b.address}</p>}
        {(b.cnpj || b.ie) && <p>{b.cnpj && `CNPJ: ${formatDocument(b.cnpj)}`}{b.cnpj && b.ie && " · "}{b.ie && `IE: ${b.ie}`}</p>}
        {(b.phone || b.whatsapp) && <p>{b.phone && `Tel: ${b.phone}`}{b.phone && b.whatsapp && " · "}{b.whatsapp && `WhatsApp: ${b.whatsapp}`}</p>}
      </header>
      <hr />
      <p className="thermal-center thermal-strong">CUPOM NÃO FISCAL · RECIBO</p>
      <Row label="Recibo Nº" value={receiptNumber(data.number)} />
      <Row label="Data/Hora" value={issued} />
      <hr />
      <p>Cliente: {data.customer.name}</p>
      {data.customer.document && <p>CPF/CNPJ: {data.customer.document}</p>}
      {data.customer.place && <p>Quarto/Local: {data.customer.place}</p>}
      <p>Atendente: {data.cashier || "—"}</p>
      <div className="thermal-password">SENHA: {ticketPassword(data.number)}</div>
      <hr />
      {wide ? (
        <table className="thermal-items">
          <thead><tr><th>QTD</th><th>UN</th><th>DESCRIÇÃO</th><th>VL.UNIT</th><th>TOTAL</th></tr></thead>
          <tbody>{data.items.map((i, k) => <tr key={k}><td>{qty.format(i.quantity)}</td><td>{i.unit}</td><td>{i.description}</td><td>{brl.format(i.unitPrice)}</td><td>{brl.format(i.total)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="thermal-items-compact">
          <div className="thermal-row thermal-strong"><span>QTD UN DESCRIÇÃO</span><span>VL.UNIT · TOTAL</span></div>
          {data.items.map((i, k) => <div key={k}><p>{qty.format(i.quantity)} {i.unit} {i.description}</p><div className="thermal-row"><span /><span>{brl.format(i.unitPrice)} · {brl.format(i.total)}</span></div></div>)}
        </div>
      )}
      <hr />
      <Row label="Total bruto" value={brl.format(data.gross)} />
      <Row label="Descontos" value={`- ${brl.format(data.discount)}`} />
      <Row label="Acréscimos" value={`+ ${brl.format(data.surcharge)}`} />
      <Row label="VALOR TOTAL R$" value={brl.format(data.total)} strong />
      <Row label="Forma de pagamento" value={data.payment} />
      {data.received != null && data.payment === "Dinheiro" && <Row label="Valor recebido R$" value={brl.format(data.received)} />}
      <Row label="Troco R$" value={brl.format(data.change)} />
      <hr />
      {b.footer && <p className="thermal-center thermal-footer">{b.footer}</p>}
      <p className="thermal-center thermal-small">Documento sem valor fiscal</p>
    </div>
  );
}

function printReceipt(preview: HTMLElement | null, width: ReceiptWidth) {
  document.getElementById("thermal-page-style")?.remove();
  const style = document.createElement("style");
  style.id = "thermal-page-style";
  style.textContent = `@page { size: ${width}mm ${receiptPageHeightMm(preview?.scrollHeight ?? 600)}mm; margin: 0; }`;
  document.head.appendChild(style);
  document.body.dataset["printing"] = "receipt";
  const cleanup = () => { style.remove(); delete document.body.dataset["printing"]; window.removeEventListener("afterprint", cleanup); };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

export function ReceiptDialog({ orderId, onClose, title = "Cupom / Recibo" }: { orderId: string | null; onClose: () => void; title?: string }) {
  const { data: config } = useQuery(configOptions);
  const [width, setWidth] = useState<ReceiptWidth>("80");
  const preview = useRef<HTMLDivElement>(null);
  const settings = config?.settings;
  const receipt = useQuery({
    queryKey: ["receipt", orderId],
    enabled: Boolean(orderId && settings),
    queryFn: () => loadReceipt(orderId!, settings ?? {}),
    staleTime: 0,
  });
  useEffect(() => { if (settings) setWidth(readReceiptWidth(settings["receipt_width"])); }, [settings]);
  return (
    <Dialog open={Boolean(orderId)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Escolha a largura do papel e imprima na impressora térmica conectada (USB, Bluetooth ou Wi-Fi).</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Papel:</span>
          {receiptWidths.map((w) => <Button key={w} type="button" size="sm" variant={width === w ? "default" : "outline"} onClick={() => setWidth(w)}>{w} mm</Button>)}
        </div>
        <div className="flex justify-center overflow-x-auto rounded-md border bg-muted p-3">
          {receipt.isError ? <p className="text-sm text-destructive">{receipt.error instanceof Error ? receipt.error.message : "Não foi possível carregar o cupom."}</p>
            : receipt.data ? <div ref={preview} className="shadow-sm"><ThermalReceipt data={receipt.data} width={width} /></div>
            : <p className="py-10 text-sm text-muted-foreground">Carregando cupom…</p>}
        </div>
        <Button className="w-full" disabled={!receipt.data} onClick={() => printReceipt(preview.current, width)}>
          <Printer className="mr-2 h-4 w-4" />Imprimir Cupom / Recibo
        </Button>
        <p className="text-xs text-muted-foreground">Na janela de impressão, selecione a impressora térmica, margens “Nenhuma” e escala 100%.</p>
        {receipt.data && typeof document !== "undefined" && createPortal(<div className="thermal-print-root"><ThermalReceipt data={receipt.data} width={width} /></div>, document.body)}
      </DialogContent>
    </Dialog>
  );
}
