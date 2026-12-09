import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageCircle, Sun } from "lucide-react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { getAal, getMfaStatus, needsMfaVerification, verifyTotp } from "@/lib/mfa";
import {
  RESEND_COOLDOWN_SECONDS,
  RESET_REQUEST_TIMEOUT_MS,
  SUPPORT_CONTACT,
  SUPPORT_WHATSAPP_DISPLAY,
  SUPPORT_WHATSAPP_URL,
  describeLoginError,
  describeRecoveryError,
  resolveResetRedirect,
  withTimeout,
  type LoginErrorInfo,
  type RecoveryErrorInfo,
} from "@/lib/password-recovery";

type AuthSearch = { modo?: "recuperar" };

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): AuthSearch =>
    search["modo"] === "recuperar" ? { modo: "recuperar" } : {},
  head: () => ({
    meta: [
      { title: "Entrar — Pousada Vale do Sol" },
      { name: "description", content: "Acesse o painel de gestão da Pousada Vale do Sol." },
      { property: "og:title", content: "Entrar — Pousada Vale do Sol" },
      { property: "og:description", content: "Acesse o painel de gestão da Pousada Vale do Sol." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "login" | "signup" | "forgot";

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [mode, setMode] = useState<Mode>(search.modo === "recuperar" ? "forgot" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "error" | "info"; text: string } | null>(null);
  const [recoveryError, setRecoveryError] = useState<RecoveryErrorInfo | LoginErrorInfo | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const inFlight = useRef(false);

  const cooldownLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  // Quem chega com sessão AAL1 (senha ok, 2FA pendente) vai direto ao passo do código.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled || !data.session) return;
      try {
        const aal = await getAal();
        if (!cancelled && needsMfaVerification(aal)) setMfaStep(true);
      } catch {
        // Sem 2FA configurado: segue o fluxo normal de login.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setMessage(null);
    setRecoveryError(null);
  }

  async function requestReset() {
    if (cooldownLeft > 0) return;
    const redirectTo = resolveResetRedirect(window.location.origin);
    try {
      const { error } = await withTimeout(
        supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo }),
        RESET_REQUEST_TIMEOUT_MS,
      );
      if (error) {
        const info = describeRecoveryError(error);
        console.warn("[recuperar-senha]", info.kind, info.technical);
        setRecoveryError(info);
        if (info.retryAfterSeconds) {
          setNow(Date.now());
          setCooldownUntil(Date.now() + info.retryAfterSeconds * 1000);
        }
      } else {
        setMessage({
          type: "info",
          text: `Pedido enviado. Se ${email.trim()} tiver acesso ao painel, chegará em instantes um link para redefinir a senha (válido por 1 hora). Confira também o spam e use sempre o e-mail mais recente.`,
        });
        setNow(Date.now());
        setCooldownUntil(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
      }
    } catch (err) {
      const info = describeRecoveryError(err as Error & { code?: string; status?: number });
      console.warn("[recuperar-senha]", info.kind, info.technical);
      setRecoveryError(info);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setMessage(null);
    setRecoveryError(null);

    try {
      if (mode === "forgot") {
        await requestReset();
      } else if (mode === "login") {
        const { error } = await withTimeout(
          supabase.auth.signInWithPassword({ email: email.trim(), password }),
          RESET_REQUEST_TIMEOUT_MS,
        );
        if (error) {
          const info = describeLoginError(error);
          console.warn("[login]", info.kind, info.technical);
          setRecoveryError(info);
        } else {
          // Senha ok: se a conta exige 2FA, pedir o código antes de entrar.
          const aal = await getAal();
          if (needsMfaVerification(aal)) {
            setMfaStep(true);
          } else {
            navigate({ to: "/visao-geral" });
          }
        }
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) {
          const alreadyRegistered =
            error.message.toLowerCase().includes("already registered") ||
            error.message.toLowerCase().includes("already been registered") ||
            error.status === 422;
          setMessage({
            type: "error",
            text: alreadyRegistered
              ? "Este e-mail já possui cadastro. Faça login para acessar."
              : "Não foi possível criar a conta. Verifique os dados e tente novamente.",
          });
        } else {
          setMessage({
            type: "info",
            text: "Conta criada! Confira seu e-mail para confirmar o cadastro.",
          });
        }
      }
    } catch (err) {
      const info = describeLoginError(err as Error & { code?: string; status?: number });
      console.warn("[auth]", info.kind, info.technical);
      setRecoveryError(info);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current || mfaCode.length !== 6) return;
    inFlight.current = true;
    setLoading(true);
    setRecoveryError(null);
    try {
      const status = await getMfaStatus();
      if (!status.factorId) throw Error("Nenhum segundo fator cadastrado para esta conta.");
      await verifyTotp(status.factorId, mfaCode);
      navigate({ to: "/visao-geral" });
    } catch (err) {
      const info = describeLoginError(err as Error & { code?: string; status?: number });
      console.warn("[login-mfa]", info.kind, info.technical);
      setRecoveryError(info);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  const submitLabel = loading
    ? mode === "forgot"
      ? "Enviando..."
      : "Aguarde..."
    : mode === "login"
      ? "Entrar"
      : mode === "signup"
        ? "Criar conta"
        : cooldownLeft > 0
          ? `Reenviar link em ${cooldownLeft}s`
          : message
            ? "Reenviar link de redefinição"
            : "Enviar link de redefinição";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary">
            <Sun className="h-6 w-6 text-primary-foreground" />
          </div>
          <CardTitle className="text-xl">Pousada Vale do Sol</CardTitle>
          <CardDescription>
            {mfaStep
              ? "Digite o código de 6 dígitos do aplicativo autenticador"
              : mode === "login"
                ? "Entre no painel de gestão"
                : mode === "signup"
                  ? "Crie sua conta de acesso"
                  : "Informe seu e-mail para receber o link de redefinição"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mfaStep ? (
            <form onSubmit={handleMfaSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="mfa-code">Código de verificação</Label>
                <InputOTP id="mfa-code" maxLength={6} value={mfaCode} onChange={setMfaCode} autoComplete="one-time-code">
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
              {recoveryError && (
                <div role="alert" className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  <p className="font-medium text-destructive">{recoveryError.title}</p>
                  <p className="text-foreground">{recoveryError.text}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    Detalhe técnico: {recoveryError.technical}
                  </p>
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading || mfaCode.length !== 6}>
                {loading ? "Verificando..." : "Verificar código"}
              </Button>
              <button
                type="button"
                onClick={async () => {
                  await supabase.auth.signOut();
                  setMfaStep(false);
                  setMfaCode("");
                  setRecoveryError(null);
                }}
                className="w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                Voltar ao login
              </button>
            </form>
          ) : (
          <>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@email.com"
              />
            </div>
            {mode !== "forgot" && (
              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            )}
            {message && (
              <p
                role={message.type === "error" ? "alert" : "status"}
                className={`text-sm ${message.type === "error" ? "text-destructive" : "text-success"}`}
              >
                {message.text}
              </p>
            )}
            {recoveryError && (
              <div role="alert" className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <p className="font-medium text-destructive">{recoveryError.title}</p>
                <p className="text-foreground">{recoveryError.text}</p>
                <p className="break-words text-xs text-muted-foreground">
                  Detalhe técnico: {recoveryError.technical}
                </p>
              </div>
            )}
            {recoveryError?.showAdminFallback && (
              <div className="space-y-2 rounded-md border bg-muted/50 p-3 text-sm">
                <p className="font-medium text-foreground">Alternativa sem e-mail</p>
                <p className="text-muted-foreground">
                  Peça ao gestor do painel para redefinir sua senha em Lovable Cloud → Usuários (localize seu e-mail e
                  envie a recuperação ou defina uma senha provisória). Ou fale com o suporte:
                </p>
                <p className="text-foreground">
                  E-mail:{" "}
                  <a className="font-medium text-primary underline underline-offset-4" href={`mailto:${SUPPORT_CONTACT}`}>
                    {SUPPORT_CONTACT}
                  </a>
                </p>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="h-4 w-4" />
                    WhatsApp {SUPPORT_WHATSAPP_DISPLAY}
                  </a>
                </Button>
              </div>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={loading || (mode === "forgot" && cooldownLeft > 0)}
            >
              {submitLabel}
            </Button>
          </form>
          {mode === "login" && (
            <button
              type="button"
              onClick={() => switchMode("forgot")}
              className="mt-3 w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Esqueci minha senha
            </button>
          )}
          <button
            type="button"
            onClick={() => switchMode(mode === "login" ? "signup" : "login")}
            className="mt-4 w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            {mode === "login"
              ? "Não tem conta? Cadastre-se"
              : mode === "signup"
                ? "Já tem conta? Entrar"
                : "Lembrou a senha? Entrar"}
          </button>
          </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
