import type { Entry } from './types';

export type ComplianceMark = { at: string; by: string };
export type ComplianceSettings = { cct: (ComplianceMark & { reference: string }) | null; reviews: Record<string, ComplianceMark> };
export type ComplianceChange = { item: 'cct' | 'review'; checked: boolean; month?: string | undefined; reference?: string | undefined };

export const emptyCompliance = (): ComplianceSettings => ({ cct: null, reviews: {} });

export function readCompliance(entries: Pick<Entry, 'kind' | 'payload'>[]): ComplianceSettings {
  const raw = entries.find(e => e.kind === 'settings')?.payload as Partial<ComplianceSettings> | undefined;
  if (!raw || typeof raw !== 'object') return emptyCompliance();
  const cct = raw.cct && typeof raw.cct === 'object' && typeof raw.cct.at === 'string' ? { at: raw.cct.at, by: String(raw.cct.by ?? ''), reference: String(raw.cct.reference ?? '') } : null;
  const reviews: Record<string, ComplianceMark> = {};
  for (const [month, mark] of Object.entries(raw.reviews ?? {})) if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && mark && typeof mark.at === 'string') reviews[month] = { at: mark.at, by: String(mark.by ?? '') };
  return { cct, reviews };
}

/** Applies a manager's attestation. Point/payroll review is per competência, CCT validation is account-wide. */
export function applyCompliance(current: ComplianceSettings, change: ComplianceChange, userId: string, now: string): ComplianceSettings {
  if (change.item === 'cct') return { ...current, cct: change.checked ? { at: now, by: userId, reference: (change.reference ?? '').trim() } : null };
  if (!change.month) throw Error('Informe a competência conferida.');
  const reviews = { ...current.reviews };
  if (change.checked) reviews[change.month] = { at: now, by: userId }; else delete reviews[change.month];
  return { ...current, reviews };
}

/** Items still shown in the yellow legal banner for the selected competência. */
export function compliancePending(settings: ComplianceSettings, month: string): Array<'cct' | 'review'> {
  const pending: Array<'cct' | 'review'> = [];
  if (!settings.cct) pending.push('cct');
  if (!settings.reviews[month]) pending.push('review');
  return pending;
}
