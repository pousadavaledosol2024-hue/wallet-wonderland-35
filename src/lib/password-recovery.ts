// Browser-safe helpers for the password recovery flow (login screen and
// /redefinir-senha). Kept pure so the error mapping and redirect rules are tested.

export const PRODUCTION_ADMIN_ORIGIN = "https://admin.pousadavaledosol2024.com.br";
export const RESET_PASSWORD_PATH = "/redefinir-senha";
export const RESET_REQUEST_TIMEOUT_MS = 20_000;
export const RESEND_COOLDOWN_SECONDS = 60;
export const SUPPORT_CONTACT = "pousadavaledosol2024@gmail.com";
export const SUPPORT_WHATSAPP_DISPLAY = "(13) 99199-9253";
export const SUPPORT_WHATSAPP_URL =
  "https://wa.me/5513991999253?text=" +
  encodeURIComponent("Olá! Não consigo redefinir minha senha do painel da Pousada Vale do Sol.");

/** Hosts that are on the backend's allowed redirect list. */
function isAllowedRecoveryHost(hostname: string): boolean {
  return (
    hostname === "admin.pousadavaledosol2024.com.br" ||
    hostname === "pousada-vale-do-sol-admin.lovable.app" ||
    hostname.endsWith("--pousada-vale-do-sol-admin.lovable.app") ||
    hostname.endsWith("--31b6733d-f58a-413b-8cfa-def9a18cab99.lovable.app") ||
    hostname.endsWith("31b6733d-f58a-413b-8cfa-def9a18cab99-dev.lovable.app") ||
    (hostname.startsWith("31b6733d-f58a-413b-8cfa-def9a18cab99") &&
      hostname.endsWith(".lovableproject.com"))
  );
}

/**
 * Where the recovery e-mail link should land. Allowed hosts keep their own
 * origin (so preview links open in preview); anything else falls back to the
 * production admin domain, which is always authorized.
 */
export function resolveResetRedirect(origin: string | undefined): string {
  try {
    if (origin) {
      const url = new URL(origin);
      if (url.protocol === "https:" && isAllowedRecoveryHost(url.hostname)) {
        return `${url.origin}${RESET_PASSWORD_PATH}`;
      }
    }
  } catch {
    // fall through to production
  }
  return `${PRODUCTION_ADMIN_ORIGIN}${RESET_PASSWORD_PATH}`;
}

export type RecoveryErrorKind =
  | "rate_limit"
  | "email_service"
  | "invalid_email"
  | "not_registered"
  | "redirect"
  | "email_disabled"
  | "unavailable"
  | "network"
  | "timeout"
  | "unknown";

export interface RecoveryErrorInfo {
  kind: RecoveryErrorKind;
  title: string;
  text: string;
  /** Technical detail shown in small print, e.g. "over_email_send_rate_limit · HTTP 429". */
  technical: string;
  retryAfterSeconds?: number;
  /** Show the administrative alternative (backend user panel / support). */
  showAdminFallback: boolean;
}

export interface AuthLikeError {
  code?: string | undefined;
  status?: number | undefined;
  message?: string | undefined;
  name?: string | undefined;
}

function technicalDetail(error: AuthLikeError): string {
  const parts: string[] = [];
  if (error.code) parts.push(error.code);
  else if (error.name && error.name !== "Error") parts.push(error.name);
  if (error.status) parts.push(`HTTP ${error.status}`);
  if (error.message && error.message !== `HTTP ${error.status}` && error.message !== "{}") parts.push(error.message);
  return parts.join(" · ") || "sem detalhes";
}

function parseRetrySeconds(message: string): number | undefined {
  const match = /after (\d+) seconds?/i.exec(message);
  if (!match?.[1]) return undefined;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

export function describeRecoveryError(error: AuthLikeError): RecoveryErrorInfo {
  const code = (error.code ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();
  const status = error.status ?? 0;
  const technical = technicalDetail(error);

  if (code === "timeout") {
    return {
      kind: "timeout",
      title: "O servidor demorou para responder",
      text: "A solicitação passou de 20 segundos sem resposta. Verifique sua internet e tente novamente; se persistir, o serviço pode estar temporariamente fora do ar.",
      technical,
      showAdminFallback: true,
    };
  }

  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    status === 429 ||
    message.includes("rate limit") ||
    message.includes("security purposes")
  ) {
    const retry = parseRetrySeconds(error.message ?? "");
    const emailCap = code === "over_email_send_rate_limit" || message.includes("email rate limit");
    return {
      kind: "rate_limit",
      title: "Limite de envios atingido",
      text: emailCap
        ? "O limite de e-mails de autenticação por hora foi atingido. Aguarde alguns minutos antes de pedir um novo link — o último link enviado continua válido."
        : `Por segurança, só é possível pedir um novo link ${retry ? `daqui a ${retry} segundos` : "após alguns instantes"}. Confira se o e-mail anterior já chegou (inclusive no spam).`,
      technical,
      retryAfterSeconds: retry ?? RESEND_COOLDOWN_SECONDS,
      showAdminFallback: emailCap,
    };
  }

  if (code === "email_address_invalid" || code === "validation_failed" || message.includes("invalid format") || message.includes("is invalid")) {
    return {
      kind: "invalid_email",
      title: "E-mail inválido",
      text: "Confira se o endereço foi digitado corretamente (ex.: nome@dominio.com.br), sem espaços.",
      technical,
      showAdminFallback: false,
    };
  }

  if (code === "user_not_found" || message.includes("user not found")) {
    return {
      kind: "not_registered",
      title: "E-mail não cadastrado",
      text: "Não há acesso ao painel com este e-mail. Confira o endereço ou peça ao gestor para criar seu acesso.",
      technical,
      showAdminFallback: true,
    };
  }

  if (message.includes("redirect")) {
    return {
      kind: "redirect",
      title: "Endereço de retorno não autorizado",
      text: "O link de redefinição aponta para um endereço que não está liberado no login. Acesse o painel por admin.pousadavaledosol2024.com.br e tente novamente.",
      technical,
      showAdminFallback: true,
    };
  }

  if (code === "email_provider_disabled" || message.includes("email logins are disabled") || message.includes("signups not allowed")) {
    return {
      kind: "email_disabled",
      title: "Login por e-mail desativado",
      text: "O acesso por e-mail e senha está desligado na configuração de autenticação, por isso o link não pode ser enviado.",
      technical,
      showAdminFallback: true,
    };
  }

  if (
    code === "email_address_not_authorized" ||
    message.includes("error sending") ||
    message.includes("smtp") ||
    message.includes("sending recovery email") ||
    code === "unexpected_failure" ||
    status === 500
  ) {
    return {
      kind: "email_service",
      title: "Falha no serviço de e-mail",
      text: "O pedido foi recebido, mas o serviço de e-mail não conseguiu enviar a mensagem agora. Tente novamente em alguns minutos ou use a alternativa abaixo.",
      technical,
      showAdminFallback: true,
    };
  }

  if (status === 502 || status === 503 || status === 504 || status === 530 || status === 520 || status === 522) {
    return {
      kind: "unavailable",
      title: "Serviço de login temporariamente indisponível",
      text: "O servidor de autenticação não respondeu corretamente (pode estar reiniciando ou pausado). Aguarde alguns minutos e tente de novo.",
      technical,
      showAdminFallback: true,
    };
  }

  if (
    error.name === "AuthRetryableFetchError" ||
    status === 0 ||
    message.includes("failed to fetch") ||
    message.includes("network") ||
    message.includes("load failed")
  ) {
    return {
      kind: "network",
      title: "Sem conexão com o servidor",
      text: "Não foi possível falar com o servidor de login. Verifique sua internet e tente novamente.",
      technical,
      showAdminFallback: true,
    };
  }

  return {
    kind: "unknown",
    title: "Não foi possível enviar o e-mail de redefinição",
    text: "O servidor recusou o pedido. Veja o detalhe técnico abaixo e, se o problema continuar, use a alternativa administrativa.",
    technical,
    showAdminFallback: true,
  };
}

export interface RecoveryLinkState {
  isRecovery: boolean;
  errorCode?: string;
  errorDescription?: string;
}

/** Reads the recovery link parameters (implicit hash or query string). */
export function parseRecoveryLink(hash: string, search: string): RecoveryLinkState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const query = new URLSearchParams(search.replace(/^\?/, ""));
  const errorCode = params.get("error_code") ?? query.get("error_code") ?? params.get("error") ?? query.get("error") ?? undefined;
  const errorDescription = params.get("error_description") ?? query.get("error_description") ?? undefined;
  const isRecovery = params.get("type") === "recovery" || query.get("type") === "recovery" || query.has("code");
  return {
    isRecovery,
    ...(errorCode ? { errorCode } : {}),
    ...(errorDescription ? { errorDescription: errorDescription.replace(/\+/g, " ") } : {}),
  };
}

export function describeRecoveryLinkError(errorCode: string): string {
  const code = errorCode.toLowerCase();
  if (code === "otp_expired") {
    return "Este link de redefinição expirou ou já foi usado. Peça um novo link na tela de login — use sempre o e-mail mais recente.";
  }
  if (code === "access_denied") {
    return "O link de redefinição foi recusado (expirado, já usado ou aberto em outro navegador). Solicite um novo link.";
  }
  return "Este link de redefinição é inválido. Solicite um novo link na tela de login.";
}

export function describeUpdatePasswordError(error: AuthLikeError): string {
  const code = (error.code ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();
  if (code === "same_password" || message.includes("different from the old")) {
    return "A nova senha precisa ser diferente da senha atual.";
  }
  if (code === "weak_password" || message.includes("weak") || message.includes("pwned") || message.includes("at least")) {
    return "Senha fraca ou já exposta em vazamentos. Use pelo menos 8 caracteres misturando letras, números e símbolos.";
  }
  if (code === "session_not_found" || code === "session_expired" || message.includes("auth session missing")) {
    return "A sessão de recuperação expirou. Solicite um novo link de redefinição.";
  }
  return `Não foi possível redefinir a senha (${technicalDetail(error)}). Solicite um novo link e tente novamente.`;
}

/** Races a promise against a timeout that rejects with code "timeout". */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error("Tempo de resposta esgotado"), { code: "timeout" })), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export type LoginErrorKind = "invalid_credentials" | "email_not_confirmed" | "banned" | RecoveryErrorKind;

export interface LoginErrorInfo {
  kind: LoginErrorKind;
  title: string;
  text: string;
  technical: string;
  showAdminFallback: boolean;
}

/**
 * Sign-in failures: only a real credential rejection says "E-mail ou senha
 * incorretos"; server, network and rate-limit problems are reported as such.
 */
export function describeLoginError(error: AuthLikeError): LoginErrorInfo {
  const code = (error.code ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();
  const technical = technicalDetail(error);
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return {
      kind: "invalid_credentials",
      title: "E-mail ou senha incorretos",
      text: "O servidor recusou esta combinação de e-mail e senha. Confira se o teclado não está com Caps Lock ou use “Esqueci minha senha”.",
      technical,
      showAdminFallback: false,
    };
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return {
      kind: "email_not_confirmed",
      title: "E-mail ainda não confirmado",
      text: "Abra o e-mail de confirmação enviado no cadastro e clique no link antes de entrar. Se não o encontrar, peça ao gestor para confirmar seu acesso.",
      technical,
      showAdminFallback: true,
    };
  }
  if (code === "user_banned" || message.includes("banned")) {
    return {
      kind: "banned",
      title: "Acesso bloqueado",
      text: "Este usuário está temporariamente bloqueado. Fale com o gestor do painel.",
      technical,
      showAdminFallback: true,
    };
  }
  const info = describeRecoveryError(error);
  if (info.kind === "rate_limit") {
    return { ...info, title: "Muitas tentativas", text: "Foram feitas muitas tentativas de acesso em pouco tempo. Aguarde alguns minutos e tente novamente." };
  }
  if (info.kind === "unknown") {
    return { ...info, title: "Não foi possível entrar", text: "O servidor recusou o acesso por um motivo inesperado. Veja o detalhe técnico abaixo." };
  }
  return info;
}
