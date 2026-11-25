import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DIRECT_PAYMENT_METHODS, PAYMENT_METHODS } from "@/lib/payment-methods";

export function PaymentMethodSelect({ id, value, onChange, channel = "", onChannelChange, directOnly = false, disabled = false, label = "Forma de pagamento" }: { id: string; value: string; onChange: (value: string) => void; channel?: string; onChannelChange?: (value: string) => void; directOnly?: boolean; disabled?: boolean; label?: string }) {
  return <div className="min-w-0 space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="h-auto min-h-10 w-full [&>span]:whitespace-normal [&>span]:text-left"><SelectValue /></SelectTrigger>
      <SelectContent>{value && !(directOnly ? DIRECT_PAYMENT_METHODS : PAYMENT_METHODS).some(method => method === value) && <SelectItem value={value}>{value}</SelectItem>}{(directOnly ? DIRECT_PAYMENT_METHODS : PAYMENT_METHODS).map(method => <SelectItem key={method} value={method}>{method}</SelectItem>)}</SelectContent>
    </Select>
    {value === "Repasse OTA / Parceiro Externo" && onChannelChange && <div className="space-y-1"><Label htmlFor={`${id}-channel`}>Canal / parceiro (opcional)</Label><Input id={`${id}-channel`} maxLength={80} placeholder="Vrbo, Expedia, Tripadvisor, Decolar" value={channel} disabled={disabled} onChange={event => onChannelChange(event.target.value)} /></div>}
  </div>;
}