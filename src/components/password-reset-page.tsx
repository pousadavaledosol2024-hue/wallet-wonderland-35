import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sun } from "lucide-react";
import {
  describeRecoveryLinkError,
  describeUpdatePasswordError,
  parseRecoveryLink,
} from "@/lib/password-recovery";

const LINK_VALIDATION_TIMEOUT_MS = 10_000;

export const passwordResetHead = () => ({
  meta: [
    { title: "Redefinir senha — Pousada Vale do Sol" },
    { name: "description", content: "Defina uma nova senha de acesso ao painel da Pousada Vale do Sol." },
    { property: "og:title", content: "Redefinir senha — Pousada Vale do Sol" },
    { property: "og:description", content: "Defina uma nova senha de acesso ao painel da Pousada Vale do Sol." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ],
});

export function PasswordResetPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const submitting = useRef(false);
  const [message, setMessage] = useState<{ type: "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    const link = parseRecoveryLink(window.location.hash, window.location.search);
    if (link.errorCode) {
      setLinkError(describeRecoveryLinkError(link.errorCode));
      return;
    }
    if (!link.isRecovery) {
      setLinkError("Abra esta página pelo link recebido no e-mail de redefinição. Se o link expirou, solicite um novo.");
      return;
    }
    let settled = false;
    const markReady = () => {
      settled = true;
      setReady(true);
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) markReady();
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) markReady();
    });
    const timer = setTimeout(() => {
      if (!settled) {
        setLinkError("Não foi possível validar o link (expirado, já usado ou aberto em outro navegador). Solicite um novo link.");
      }
    }, LINK_VALIDATION_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current || done) return;
    setMessage(null);
    if (password !== confirm) {
      setMessage({ type: "error", text: "As senhas não coincidem." });
      return;
    }
    submitting.current = true;
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setMessage({ type: "error", text: describeUpdatePasswordError(error) });
      } else {
        setDone(true);
        setMessage({ type: "info", text: "Senha redefinida com sucesso! Redirecionando…" });
        setTimeout(() => navigate({ to: "/visao-geral" }), 1500);
      }
    } catch (err) {
      setMessage({ type: "error", text: describeUpdatePasswordError(err as Error) });
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary">
            <Sun className="h-6 w-6 text-primary-foreground" />
          </div>
          <CardTitle className="text-xl">Redefinir senha</CardTitle>
          <CardDescription>Escolha uma nova senha para acessar o painel.</CardDescription>
        </CardHeader>
        <CardContent>
          {linkError ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-destructive" role="alert">
                {linkError}
              </p>
              <Button asChild className="w-full">
                <Link to="/auth" search={{ modo: "recuperar" }}>
                  Pedir novo link
                </Link>
              </Button>
            </div>
          ) : !ready ? (
            <p className="text-center text-sm text-muted-foreground">Validando o link…</p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-password">Nova senha</Label>
                <Input
                  id="new-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirmar nova senha</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              {message && (
                <p
                  role={message.type === "error" ? "alert" : "status"}
                  className={`text-sm ${message.type === "error" ? "text-destructive" : "text-success"}`}
                >
                  {message.text}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={loading || done}>
                {loading ? "Aguarde..." : "Salvar nova senha"}
              </Button>
            </form>
          )}
          <Link
            to="/auth"
            className="mt-4 block w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Lembrou a senha? Entrar
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
