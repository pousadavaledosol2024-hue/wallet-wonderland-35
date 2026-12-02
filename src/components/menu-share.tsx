import { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const menuUrl = "https://admin.pousadavaledosol2024.com.br/cardapio";
const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`Olá! Confira o cardápio da Pousada Vale do Sol: ${menuUrl}`)}`;

export function MenuShare() {
  const [copying, setCopying] = useState(false);
  const [fallback, setFallback] = useState(false);

  async function copy() {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(menuUrl);
      toast.success("Link do cardápio copiado. Pronto para enviar ao hóspede!");
    } catch {
      setFallback(true);
      toast.error("Seu navegador não permitiu copiar. Selecione o link ou envie pelo WhatsApp.");
    } finally {
      setCopying(false);
    }
  }

  return <>
    <Button type="button" variant="outline" disabled={copying} onClick={() => void copy()}>
      <Copy className="h-4 w-4 shrink-0" />Copiar Link do Cardápio
    </Button>
    <Button variant="outline" size="icon" asChild>
      <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label="Enviar Cardápio pelo WhatsApp" title="Enviar Cardápio pelo WhatsApp">
        <MessageCircle className="h-4 w-4" />
      </a>
    </Button>
    <Dialog open={fallback} onOpenChange={setFallback}>
      <DialogContent>
        <DialogHeader><DialogTitle>Link do Cardápio</DialogTitle></DialogHeader>
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="menu-share-url">Link público</Label>
          <Input id="menu-share-url" readOnly value={menuUrl} onFocus={event => event.currentTarget.select()} />
        </div>
        <Button variant="outline" asChild><a href={whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" />Enviar Cardápio pelo WhatsApp</a></Button>
      </DialogContent>
    </Dialog>
  </>;
}