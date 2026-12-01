import { describe, expect, it } from "vitest";
import {
  describeRecoveryError,
  describeRecoveryLinkError,
  parseRecoveryLink,
  resolveResetRedirect,
} from "@/lib/password-recovery";

describe("resolveResetRedirect", () => {
  it("production domain lands on /redefinir-senha", () => {
    expect(resolveResetRedirect("https://admin.pousadavaledosol2024.com.br")).toBe(
      "https://admin.pousadavaledosol2024.com.br/redefinir-senha",
    );
  });
  it("preview keeps its own authorized origin", () => {
    expect(resolveResetRedirect("https://id-preview--31b6733d-f58a-413b-8cfa-def9a18cab99.lovable.app")).toBe(
      "https://id-preview--31b6733d-f58a-413b-8cfa-def9a18cab99.lovable.app/redefinir-senha",
    );
  });
  it("unauthorized origins fall back to production", () => {
    expect(resolveResetRedirect("http://localhost:8080")).toBe(
      "https://admin.pousadavaledosol2024.com.br/redefinir-senha",
    );
    expect(resolveResetRedirect("https://evil.example.com")).toBe(
      "https://admin.pousadavaledosol2024.com.br/redefinir-senha",
    );
  });
});

describe("describeRecoveryError", () => {
  it("email rate limit is reported as limite de envios with admin fallback", () => {
    const info = describeRecoveryError({ code: "over_email_send_rate_limit", status: 429, message: "email rate limit exceeded" });
    expect(info.kind).toBe("rate_limit");
    expect(info.showAdminFallback).toBe(true);
    expect(info.technical).toContain("HTTP 429");
  });
  it("per-request throttle exposes the wait in seconds", () => {
    const info = describeRecoveryError({
      code: "over_request_rate_limit",
      status: 429,
      message: "For security purposes, you can only request this after 37 seconds.",
    });
    expect(info.kind).toBe("rate_limit");
    expect(info.retryAfterSeconds).toBe(37);
  });
  it("SMTP failure is an email service error", () => {
    expect(describeRecoveryError({ code: "unexpected_failure", status: 500, message: "Error sending recovery email" }).kind).toBe(
      "email_service",
    );
  });
  it("invalid redirect, invalid email, unavailable backend and network are distinguished", () => {
    expect(describeRecoveryError({ status: 400, message: "redirect_to not allowed" }).kind).toBe("redirect");
    expect(describeRecoveryError({ code: "email_address_invalid", status: 400 }).kind).toBe("invalid_email");
    expect(describeRecoveryError({ status: 530, message: "" }).kind).toBe("unavailable");
    expect(describeRecoveryError({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" }).kind).toBe("network");
    expect(describeRecoveryError({ code: "user_not_found", status: 404 }).kind).toBe("not_registered");
    expect(describeRecoveryError({ code: "timeout" }).kind).toBe("timeout");
  });
});

describe("parseRecoveryLink", () => {
  it("recognizes a recovery hash", () => {
    expect(parseRecoveryLink("#access_token=x&type=recovery", "").isRecovery).toBe(true);
  });
  it("reports expired links", () => {
    const link = parseRecoveryLink("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid", "");
    expect(link.errorCode).toBe("otp_expired");
    expect(describeRecoveryLinkError("otp_expired")).toContain("expirou");
  });
  it("a plain visit is not a recovery link", () => {
    expect(parseRecoveryLink("", "").isRecovery).toBe(false);
  });
});

describe("support contacts", () => {
  it("uses the pousada e-mail and WhatsApp (13) 99199-9253", async () => {
    const m = await import("@/lib/password-recovery");
    expect(m.SUPPORT_CONTACT).toBe("pousadavaledosol2024@gmail.com");
    expect(m.SUPPORT_WHATSAPP_DISPLAY).toBe("(13) 99199-9253");
    expect(m.SUPPORT_WHATSAPP_URL.startsWith("https://wa.me/5513991999253")).toBe(true);
  });
});

describe("describeLoginError", () => {
  it("only rejected credentials say e-mail ou senha incorretos", async () => {
    const { describeLoginError } = await import("@/lib/password-recovery");
    expect(describeLoginError({ code: "invalid_credentials", status: 400, message: "Invalid login credentials" }).title).toBe(
      "E-mail ou senha incorretos",
    );
    const paused = describeLoginError({ name: "AuthRetryableFetchError", status: 530, message: "{}" });
    expect(paused.kind).toBe("unavailable");
    expect(paused.title).not.toContain("incorretos");
    expect(describeLoginError({ code: "email_not_confirmed", status: 400 }).kind).toBe("email_not_confirmed");
    expect(describeLoginError({ code: "over_request_rate_limit", status: 429 }).kind).toBe("rate_limit");
  });
});
