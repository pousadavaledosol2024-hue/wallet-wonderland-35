import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Copy, MessageCircle, Plus, Save, Send, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { configOptions, defaultTemplates, tags, renderTemplate } from "@/lib/admin-config";
import { saveTemplate, deleteTemplate } from "@/lib/admin-config.functions";
import { displayGuestName, formatDate, managementOptions, todayISO, useManagementRealtime } from "@/lib/management";
import { maskPhone, whatsappLink } from "@/lib/guests";
import {
  WHATSAPP_MOMENT_TITLES,
  WHATSAPP_MOMENTS,
  isValidWhatsAppPhone,
  renderWhatsAppMessage,
  selectableWhatsAppStays,
  type WhatsAppMoment,
} from "@/lib/whatsapp";
import { getWhatsAppGuests, getWhatsAppOutbox, markWhatsAppSent, queueWhatsAppMessage } from "@/lib/whatsapp.functions";
import { ConfigShell, configHead } from "@/components/config-shell";
import { CrudActions } from "@/components/crud-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/whatsapp")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(configOptions),
      context.queryClient.ensureQueryData(managementOptions),
    ]),
  head: () =>
    configHead(
      "WhatsApp",
      "Templates personalizados de comunicação com hóspedes e pré-visualização dinâmica.",
    ),
  component: WhatsAppPage,
});

const OUTBOX_STATUS_LABEL: Record<string, string> = {
  preparado: "Preparado",
  enviado: "Enviado",
  falhou: "Falhou",
  simulado: "Simulado",
};

function WhatsAppPage() {
  const { data: config } = useSuspenseQuery(configOptions);
  const { data: management } = useSuspenseQuery(managementOptions);
  const connection = useManagementRealtime();
  const qc = useQueryClient();
  const save = useServerFn(saveTemplate),
    remove = useServerFn(deleteTemplate);
  const queue = useServerFn(queueWhatsAppMessage),
    markSent = useServerFn(markWhatsAppSent),
    loadOutbox = useServerFn(getWhatsAppOutbox),
    loadGuests = useServerFn(getWhatsAppGuests);

  // Editor de templates (existente).
  const [title, setTitle] = useState(""),
    [message, setMessage] = useState(""),
    [id, setId] = useState<string | undefined>(undefined),
    [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [values, setValues] = useState<Record<string, string>>({
    nome: "Maria",
    quarto: "Suíte 1",
    checkin: "20/10/2026",
    checkout: "23/10/2026",
    valor: "R$ 1.050,00",
    chave_pix: config.settings["pix_key"] ?? "",
    pix_copia_cola: "",
    checkin_time: config.settings["checkin_time"] ?? "",
    checkout_time: config.settings["checkout_time"] ?? "",
    endereco: config.settings["address"] ?? "",
    whatsapp: config.settings["whatsapp"] ?? "",
    voce_e_familia: "você e sua família",
  });
  const preview = renderTemplate(message, values);
  const admin = config.role === "admin";

  // Envio em 1 clique (Etapa A): tudo pré-preenchido a partir da reserva.
  const roomsById = new Map(management.rooms.map((r) => [r.id, r.name]));
  const stays = selectableWhatsAppStays(management.reservations, todayISO());
  const [stayId, setStayId] = useState("");
  const [moment, setMoment] = useState<WhatsAppMoment>("boas_vindas");
  const [sending, setSending] = useState(false);
  const [outbox, setOutbox] = useState<Awaited<ReturnType<typeof getWhatsAppOutbox>>>([]);
  const [guestInfo, setGuestInfo] = useState<Awaited<ReturnType<typeof getWhatsAppGuests>>>([]);
  const guestsById = new Map(guestInfo.map((g) => [g.id, g]));
  const selected = stays.find((s) => s.id === stayId);
  const stayPhone = selected
    ? (selected.guest_phone ?? (selected.guest_id ? guestsById.get(selected.guest_id)?.phone : null) ?? null)
    : null;
  const phoneValid = isValidWhatsAppPhone(stayPhone);
  const rendered = selected
    ? renderWhatsAppMessage(moment, selected, roomsById.get(selected.room_id) ?? "Suíte", config.settings)
    : null;
  // Aniversário é marketing: só vai para quem autorizou promoções.
  const birthdayBlocked =
    moment === "aniversario" &&
    (!selected?.guest_id || guestsById.get(selected.guest_id)?.marketing_opt_in !== true);

  useEffect(() => {
    void loadOutbox()
      .then(setOutbox)
      .catch(() => toast.error("Não foi possível carregar o histórico de envios."));
    void loadGuests()
      .then(setGuestInfo)
      .catch(() => toast.error("Não foi possível carregar os hóspedes."));
    // Carrega uma vez, ao abrir a aba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function persist() {
    if (!title.trim() || !message.trim()) return void toast.error("Preencha título e mensagem.");
    setBusy(true);
    try {
      await save({ data: { ...(id ? { id } : {}), title, message } });
      await qc.invalidateQueries({ queryKey: ["admin-config"] });
      setId(undefined);
      toast.success("Template salvo");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
    } finally {
      setBusy(false);
    }
  }

  async function sendToGuest() {
    if (!selected || !rendered || !stayPhone || !phoneValid || birthdayBlocked) return;
    setSending(true);
    try {
      const queued = await queue({
        data: {
          reservation_id: selected.id,
          moment,
          template_key: rendered.key,
          phone: stayPhone,
          message: rendered.text,
        },
      });
      window.open(whatsappLink(stayPhone, rendered.text), "_blank", "noopener,noreferrer");
      if (!queued.duplicate || queued.status === "preparado") {
        try {
          await markSent({ data: { id: queued.id } });
        } catch {
          toast.warning("WhatsApp aberto, mas não consegui registrar o envio.");
        }
      }
      setOutbox(await loadOutbox());
      toast.success(
        queued.duplicate
          ? "Mensagem já registrada — aberta novamente no WhatsApp"
          : "Mensagem aberta no WhatsApp",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar");
    } finally {
      setSending(false);
    }
  }

  return (
    <ConfigShell
      title="WhatsApp"
      action={
        admin && (
          <Button
            variant="outline"
            onClick={() => {
              setId(undefined);
              setTitle("");
              setMessage("");
            }}
          >
            <Plus className="h-4 w-4" /> Novo template
          </Button>
        )
      }
    >
      <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-5">
          <section>
            <h3 className="mb-3 font-semibold">Meus templates</h3>
            {!config.templates.length && <p className="text-sm text-muted-foreground">Nenhum template salvo.</p>}
            {config.templates.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-2 border-b py-2">
                <Button
                  variant="ghost"
                  className="h-auto min-w-0 flex-1 justify-start whitespace-normal text-left"
                  onClick={() => {
                    setId(t.id);
                    setTitle(t.title);
                    setMessage(t.message);
                  }}
                >
                  {t.title}
                </Button>
                {admin && (
                  <CrudActions
                    name={t.title}
                    disabled={busy}
                    onEdit={() => {
                      setId(t.id);
                      setTitle(t.title);
                      setMessage(t.message);
                    }}
                    onDelete={async () => {
                      setBusy(true);
                      try {
                        await remove({ data: { id: t.id } });
                        await qc.invalidateQueries({ queryKey: ["admin-config"] });
                        if (id === t.id) {
                          setId(undefined);
                        }
                        toast.success("Template excluído");
                      } catch (e) {
                        toast.error("Não foi possível excluir");
                        throw e;
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                )}
              </div>
            ))}
          </section>
          <section>
            <h3 className="mb-3 font-semibold">Modelos prontos</h3>
            {defaultTemplates.map((t) => (
              <Button
                key={t.title}
                variant="ghost"
                className="h-auto w-full justify-start whitespace-normal py-2 text-left text-sm"
                onClick={() => {
                  setId(undefined);
                  setTitle(t.title);
                  setMessage(t.message);
                }}
              >
                {t.title}
              </Button>
            ))}
          </section>
        </aside>
        <div className="space-y-6">
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <Send className="h-4 w-4" /> Enviar para hóspede
              </h3>
              <Badge variant="secondary">{connection}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Escolha a reserva e o momento — nome, quarto, datas e valor já vêm preenchidos da reserva.
              Nada para digitar: é só conferir e enviar.
            </p>
            <div className="space-y-1">
              <Label htmlFor="stay">Reserva (hóspede · quarto · datas)</Label>
              <select
                id="stay"
                value={stayId}
                onChange={(e) => setStayId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Selecione uma reserva…</option>
                {stays.map((s) => {
                  const p =
                    s.guest_phone ??
                    (s.guest_id ? guestsById.get(s.guest_id)?.phone : null) ??
                    null;
                  return (
                    <option key={s.id} value={s.id}>
                      {`${displayGuestName(s)} · ${roomsById.get(s.room_id) ?? "Suíte"} · ${formatDate(s.check_in)} → ${formatDate(s.check_out)} · ${isValidWhatsAppPhone(p) ? maskPhone(p) : "sem telefone"}`}
                    </option>
                  );
                })}
              </select>
              {!stays.length && (
                <p className="text-sm text-muted-foreground">Nenhuma reserva ativa ou futura.</p>
              )}
            </div>
            <div className="space-y-1">
              <Label>Mensagem</Label>
              <div className="flex flex-wrap gap-1">
                {WHATSAPP_MOMENTS.map((m) => (
                  <Button
                    key={m}
                    variant={moment === m ? "default" : "outline"}
                    size="sm"
                    onClick={() => setMoment(m)}
                  >
                    {WHATSAPP_MOMENT_TITLES[m]}
                  </Button>
                ))}
              </div>
              {selected && (moment === "checkin" || moment === "checkout") && (
                <p className="text-sm text-muted-foreground">
                  {selected.breakfast
                    ? "Versão com café da manhã (a reserva inclui café)."
                    : "Versão sem café da manhã (nenhuma menção a café)."}
                </p>
              )}
            </div>
            {rendered && (
              <div className="space-y-1">
                <Label>Pré-visualização com os dados da reserva</Label>
                <div className="min-h-32 whitespace-pre-wrap break-words border-l-4 border-success bg-success/5 p-4 text-sm">
                  {rendered.text}
                </div>
                <p className="text-sm text-muted-foreground">
                  Para: {stayPhone ? maskPhone(stayPhone) : "sem telefone"} ·{" "}
                  {rendered.title}
                </p>
              </div>
            )}
            {selected && !phoneValid && (
              <p className="text-sm text-destructive">
                Esta reserva não tem telefone válido no WhatsApp — confira o cadastro do hóspede.
              </p>
            )}
            {selected && birthdayBlocked && (
              <p className="text-sm text-destructive">
                Aniversário é mensagem de marketing: só pode ser enviada para hóspedes que autorizaram
                receber promoções.
              </p>
            )}
            <Button
              disabled={!selected || !rendered || !phoneValid || birthdayBlocked || sending}
              onClick={() => void sendToGuest()}
            >
              <MessageCircle className="h-4 w-4" /> Enviar pelo WhatsApp
            </Button>
          </section>

          <section className="space-y-4 border-t pt-6">
            <h3 className="text-lg font-semibold">Histórico de envios</h3>
            {!outbox.length && (
              <p className="text-sm text-muted-foreground">Nenhuma mensagem registrada ainda.</p>
            )}
            {outbox.map((row) => {
              const stay = management.reservations.find((r) => r.id === row.reservation_id);
              return (
                <div key={row.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm">
                  <span className="flex-1">
                    {WHATSAPP_MOMENT_TITLES[row.moment as WhatsAppMoment] ?? row.moment} ·{" "}
                    {stay ? displayGuestName(stay) : "Reserva removida"} · {maskPhone(row.phone)}
                  </span>
                  <span className="text-muted-foreground">
                    {new Date(row.created_at).toLocaleDateString("pt-BR")}
                  </span>
                  <Badge variant={row.status === "falhou" ? "destructive" : row.status === "enviado" ? "default" : "secondary"}>
                    {OUTBOX_STATUS_LABEL[row.status] ?? row.status}
                  </Badge>
                </div>
              );
            })}
          </section>

          <section className="space-y-4 border-t pt-6">
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <Pencil className="h-4 w-4" /> {id ? "Editar template" : "Criar template"}
            </h3>
            <div className="space-y-1">
              <Label htmlFor="template-title">Título</Label>
              <Input
                id="template-title"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="template-message">Mensagem</Label>
              <Textarea
                id="template-message"
                rows={6}
                maxLength={5000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {tags.map((tag) => (
                <Button
                  key={tag}
                  variant="outline"
                  size="sm"
                  className="h-7 font-mono text-xs"
                  onClick={() => setMessage((m) => m + `{${tag}}`)}
                >
                  {`{${tag}}`}
                </Button>
              ))}
            </div>
            {admin && (
              <Button disabled={busy} onClick={() => void persist()}>
                <Save className="h-4 w-4" /> Salvar template
              </Button>
            )}
          </section>
          <section className="space-y-4 border-t pt-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Pré-visualizar</h3>
              <Badge variant="secondary">Dados simulados</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {tags.map((tag) => (
                <div key={tag} className="space-y-1">
                  <Label htmlFor={`preview-${tag}`} className="text-xs">{`{${tag}}`}</Label>
                  <Input
                    id={`preview-${tag}`}
                    value={values[tag] ?? ""}
                    maxLength={2000}
                    onChange={(e) => setValues({ ...values, [tag]: e.target.value })}
                  />
                </div>
              ))}
            </div>
            <div className="min-h-32 whitespace-pre-wrap break-words border-l-4 border-success bg-success/5 p-4 text-sm">
              {preview || "—"}
            </div>
            <div className="space-y-1">
              <Label htmlFor="recipient">WhatsApp do destinatário (com DDI)</Label>
              <Input
                id="recipient"
                inputMode="tel"
                value={phone}
                maxLength={16}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="5511999999999"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={!message}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(preview)
                    .then(() => toast.success("Mensagem copiada"), () => toast.error("Não foi possível copiar"))
                }
              >
                <Copy className="h-4 w-4" /> Copiar
              </Button>
              <Button
                disabled={!message}
                onClick={() => {
                  if (!/^\+?\d{10,15}$/.test(phone))
                    return void toast.error("Informe o WhatsApp com DDI.");
                  window.open(
                    `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(preview)}`,
                    "_blank",
                    "noopener,noreferrer",
                  );
                }}
              >
                <MessageCircle className="h-4 w-4" /> Abrir no WhatsApp
              </Button>
            </div>
          </section>
        </div>
      </div>
    </ConfigShell>
  );
}
