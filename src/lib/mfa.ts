import { supabase } from "@/integrations/supabase/client";

export type MfaStatus = {
  totpEnrolled: boolean;
  factorId: string | null;
  nextLevel: "aal1" | "aal2";
};
export type TotpFactor = {
  id: string;
  factor_type: string;
  status: string;
  friendly_name?: string | null;
};

/** Encontra o fator TOTP verificado (se houver) entre os fatores da conta. */
export function findTotpFactor(factors: TotpFactor[]): TotpFactor | undefined {
  return factors.find((f) => f.factor_type === "totp" && f.status === "verified");
}

/** Verdadeiro quando a sessão está em AAL1 mas a conta exige AAL2 (2FA pendente). */
export function needsMfaVerification(aal: { currentLevel: string; nextLevel: string }): boolean {
  return aal.nextLevel === "aal2" && aal.currentLevel === "aal1";
}

export async function getAal(): Promise<{ currentLevel: string; nextLevel: string }> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw Error(error.message);
  return { currentLevel: data?.currentLevel ?? "aal1", nextLevel: data?.nextLevel ?? "aal1" };
}

export async function getMfaStatus(): Promise<MfaStatus> {
  const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) throw Error(factorsError.message);
  const aal = await getAal();
  const totp = findTotpFactor(factorsData?.all ?? []);
  return {
    totpEnrolled: Boolean(totp),
    factorId: totp?.id ?? null,
    nextLevel: aal.nextLevel as "aal1" | "aal2",
  };
}

/** Inicia o cadastro TOTP; devolve o QR (data-URI ou SVG), o segredo e a URI para digitação manual. */
export async function enrollTotp(): Promise<{
  id: string;
  qrCode: string;
  secret: string;
  uri: string;
}> {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Autenticador — Pousada Vale do Sol",
  });
  if (error) throw Error(error.message);
  return { id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
}

/** Verifica um código TOTP (cria o desafio e confirma o código). */
export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
    factorId,
  });
  if (challengeError) throw Error(challengeError.message);
  const { error } = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.id, code });
  if (error) throw Error(error.message);
}

/** Remove o fator TOTP da conta (só após verificar o código atual — ver Segurança). */
export async function unenrollTotp(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw Error(error.message);
}
