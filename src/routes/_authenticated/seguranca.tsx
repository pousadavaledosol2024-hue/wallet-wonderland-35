import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ShieldCheck, Plus, KeyRound, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { enrollTotp, getMfaStatus, unenrollTotp, verifyTotp, type MfaStatus } from "@/lib/mfa";
import { configOptions } from "@/lib/admin-config";
import { listMembers, inviteMember, changeRole, removeMember } from "@/lib/admin-config.functions";
import { supabase } from "@/integrations/supabase/client";
import { ConfigShell, configHead } from "@/components/config-shell";
import { CrudActions } from "@/components/crud-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
const membersOptions = queryOptions({ queryKey: ["members"], queryFn: () => listMembers() });
export const Route = createFileRoute("/_authenticated/seguranca")({ loader: async ({ context }) => { await Promise.all([context.queryClient.ensureQueryData(configOptions), context.queryClient.ensureQueryData(membersOptions)]); }, head: () => configHead("Segurança & Acesso", "Gestão segura de usuários, perfis de acesso e senha da conta."), component: SecurityPage });
function SecurityPage() {
  const { data: config } = useSuspenseQuery(configOptions); const { data: members } = useSuspenseQuery(membersOptions); const qc = useQueryClient();
  const invite = useServerFn(inviteMember), change = useServerFn(changeRole), remove = useServerFn(removeMember);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [email, setEmail] = useState(""), [role, setRole] = useState<"admin" | "recepcao">("recepcao");
  const [editingMember, setEditingMember] = useState<string | null>(null), [editRole, setEditRole] = useState<"admin" | "recepcao">("recepcao");
  const [current, setCurrent] = useState(""), [password, setPassword] = useState(""), [confirm, setConfirm] = useState("");
  async function passwordSubmit(e: React.FormEvent) { e.preventDefault(); if (password !== confirm) return void toast.error("As novas senhas não coincidem."); if (password.length < 12) return void toast.error("Use pelo menos 12 caracteres."); setBusy(true); try { const { error } = await supabase.auth.updateUser({ password, current_password: current }); if (error) throw Error(error.code === "weak_password" ? "Escolha uma senha forte e não utilizada em vazamentos." : "Não foi possível alterar. Verifique sua senha atual."); setCurrent(""); setPassword(""); setConfirm(""); toast.success("Senha alterada"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar"); } finally { setBusy(false); } }
  return <ConfigShell title="Segurança & Acesso"><section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="h-5 w-5" /> Usuários</h3>{config.role === "admin" && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Novo usuário</Button>}</div>{config.role === "admin" ? <div className="divide-y border-y">{members.map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="break-all font-medium">{member.email} {member.id === config.userId && <span className="text-sm text-muted-foreground">(você)</span>}</p><div className="mt-1 flex gap-2">{member.owner && <Badge variant="outline">Titular</Badge>}{!member.confirmed && <Badge variant="secondary">Convite pendente</Badge>}</div></div><CrudActions name={member.email} disabled={busy} editDisabled={member.owner} deleteDisabled={member.owner || member.id === config.userId} reason="O titular e seu próprio acesso não podem ser excluídos." onEdit={() => { setEditingMember(member.id); setEditRole(member.role === "admin" ? "admin" : "recepcao"); }} description="Remover o acesso deste usuário ao painel? Os dados e o histórico da pousada serão preservados." onDelete={async () => { setBusy(true); try { await remove({ data: { id: member.id } }); await qc.invalidateQueries({ queryKey: ["members"] }); toast.success("Acesso removido"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível remover"); throw e; } finally { setBusy(false); } }} /></div>)}</div> : <p className="text-sm text-muted-foreground">A gestão de usuários é exclusiva dos administradores.</p>}</section>
    <section className="space-y-4 border-t pt-6"><h3 className="flex items-center gap-2 text-lg font-semibold"><KeyRound className="h-5 w-5" /> Conta / Credenciais</h3><form onSubmit={passwordSubmit} className="max-w-md space-y-4"><div className="space-y-1"><Label htmlFor="current-password">Senha atual</Label><Input id="current-password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></div><div className="space-y-1"><Label htmlFor="new-password">Nova senha</Label><Input id="new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /></div><div className="space-y-1"><Label htmlFor="confirm-password">Confirme a nova senha</Label><Input id="confirm-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div><Button type="submit" disabled={busy}>Alterar senha</Button></form></section>
    <MfaSection />
    <Dialog open={Boolean(editingMember)} onOpenChange={o => { if (!o && !busy) setEditingMember(null); }}><DialogContent><DialogHeader><DialogTitle>Editar perfil de acesso</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (!editingMember) return; setBusy(true); try { await change({ data: { id: editingMember, role: editRole } }); await qc.invalidateQueries({ queryKey: ["members"] }); await qc.invalidateQueries({ queryKey: ["admin-config"] }); setEditingMember(null); toast.success("Perfil atualizado"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar"); } finally { setBusy(false); } }}><Label htmlFor="member-role">Perfil de acesso</Label><select id="member-role" className="h-10 w-full rounded-md border bg-background px-3" value={editRole} onChange={e => setEditRole(e.target.value === "admin" ? "admin" : "recepcao")}><option value="admin">Administrador</option><option value="recepcao">Recepção</option></select><Button type="submit" disabled={busy}>Salvar alterações</Button></form></DialogContent></Dialog>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Novo usuário</DialogTitle></DialogHeader><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await invite({ data: { email, role } }); await qc.invalidateQueries({ queryKey: ["members"] }); setEmail(""); setOpen(false); toast.success("Convite enviado por e-mail"); } catch(e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar"); } finally { setBusy(false); } }}><div className="space-y-1"><Label htmlFor="invite-email">E-mail</Label><Input id="invite-email" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></div><div className="space-y-1"><Label htmlFor="invite-role">Perfil de acesso</Label><select id="invite-role" value={role} onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "recepcao")} className="h-10 w-full rounded-md border bg-background px-3"><option value="recepcao">Recepção</option><option value="admin">Administrador</option></select></div><Button disabled={busy} type="submit">Enviar convite</Button></form></DialogContent></Dialog>
  </ConfigShell>;
}

type EnrollData = { id: string; qrCode: string; secret: string; uri: string };

/** Autenticação em dois fatores (TOTP) da própria conta. Cada usuário gerencia só o seu. */
function MfaSection() {
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [enroll, setEnroll] = useState<EnrollData | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMfaStatus()
      .then((s) => { if (!cancelled) setStatus(s); })
      .catch((e) => { if (!cancelled) setLoadError(e instanceof Error ? e.message : "Não foi possível carregar o status do segundo fator."); });
    return () => { cancelled = true; };
  }, []);

  async function refresh() {
    const s = await getMfaStatus();
    setStatus(s);
  }

  async function startEnroll() {
    setBusy(true);
    try {
      const data = await enrollTotp();
      setEnroll(data);
      setCode("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível iniciar a ativação. Verifique se o TOTP está habilitado em Authentication → MFA no Supabase.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnroll() {
    if (!enroll || code.length !== 6) return;
    setBusy(true);
    try {
      await verifyTotp(enroll.id, code);
      await refresh();
      setEnroll(null);
      setCode("");
      toast.success("Autenticação em dois fatores ativada.");
    } catch {
      toast.error("Código inválido. Confira o código do aplicativo autenticador e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDisable() {
    if (!status?.factorId || code.length !== 6) return;
    setBusy(true);
    try {
      await verifyTotp(status.factorId, code);
      await unenrollTotp(status.factorId);
      await refresh();
      setCode("");
      setDisabling(false);
      toast.success("Autenticação em dois fatores desativada.");
    } catch {
      toast.error("Código inválido. Confira o código do aplicativo autenticador e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 border-t pt-6">
      <h3 className="flex items-center gap-2 text-lg font-semibold"><Smartphone className="h-5 w-5" /> Autenticação em dois fatores</h3>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Com o segundo fator ativado, o login passa a pedir também um código de 6 dígitos do aplicativo autenticador
        (Google Authenticator, Microsoft Authenticator ou similar). Cada usuário ativa e desativa o seu próprio.
      </p>
      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {status === null && !loadError && <p className="text-sm text-muted-foreground">Carregando status…</p>}
      {status && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={status.totpEnrolled ? "default" : "secondary"}>
            {status.totpEnrolled ? "Ativada" : "Desativada"}
          </Badge>
          {!status.totpEnrolled && !enroll && (
            <Button onClick={() => void startEnroll()} disabled={busy}>{busy ? "Iniciando…" : "Ativar autenticação em dois fatores"}</Button>
          )}
          {status.totpEnrolled && !disabling && (
            <Button variant="outline" onClick={() => { setDisabling(true); setCode(""); }}>Desativar</Button>
          )}
        </div>
      )}
      {enroll && (
        <div className="max-w-md space-y-4 rounded-lg border p-4">
          <p className="text-sm font-medium">Escaneie o QR code com o aplicativo autenticador</p>
          {enroll.qrCode.startsWith("data:") ? (
            <img src={enroll.qrCode} alt="QR code do segundo fator" className="h-48 w-48 rounded-md border bg-white p-2" />
          ) : enroll.qrCode.startsWith("<svg") ? (
            <div className="h-48 w-48 rounded-md border bg-white p-2 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: enroll.qrCode }} />
          ) : (
            <p className="text-sm text-muted-foreground">Não foi possível exibir o QR code. Use a chave manual abaixo.</p>
          )}
          <div className="space-y-1">
            <Label htmlFor="mfa-secret">Chave manual (se não conseguir escanear)</Label>
            <Input id="mfa-secret" readOnly value={enroll.secret} onFocus={(e) => e.target.select()} />
            <p className="break-all text-xs text-muted-foreground">{enroll.uri}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mfa-enroll-code">Código de 6 dígitos do aplicativo</Label>
            <InputOTP id="mfa-enroll-code" maxLength={6} value={code} onChange={setCode} autoComplete="one-time-code">
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void confirmEnroll()} disabled={busy || code.length !== 6}>{busy ? "Verificando…" : "Confirmar ativação"}</Button>
            <Button variant="outline" disabled={busy} onClick={() => { setEnroll(null); setCode(""); }}>Cancelar</Button>
          </div>
        </div>
      )}
      {disabling && status?.totpEnrolled && (
        <div className="max-w-md space-y-4 rounded-lg border p-4">
          <p className="text-sm font-medium">Confirme a desativação com o código atual do aplicativo</p>
          <div className="space-y-2">
            <Label htmlFor="mfa-disable-code">Código de 6 dígitos do aplicativo</Label>
            <InputOTP id="mfa-disable-code" maxLength={6} value={code} onChange={setCode} autoComplete="one-time-code">
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" onClick={() => void confirmDisable()} disabled={busy || code.length !== 6}>{busy ? "Verificando…" : "Confirmar desativação"}</Button>
            <Button variant="outline" disabled={busy} onClick={() => { setDisabling(false); setCode(""); }}>Cancelar</Button>
          </div>
        </div>
      )}
    </section>
  );
}