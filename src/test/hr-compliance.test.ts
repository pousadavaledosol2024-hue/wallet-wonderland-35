import { describe, expect, it } from 'vitest';
import { applyCompliance, compliancePending, emptyCompliance, readCompliance } from '@/lib/hr/compliance';

const now = '2026-10-23T02:00:00.000Z';

describe('HR legal banner attestations', () => {
  it('shows both pending items before any manager review', () => {
    expect(compliancePending(emptyCompliance(), '2026-10')).toEqual(['cct', 'review']);
  });
  it('hides the banner once CCT 5x2 is validated and the month point/payroll is reviewed', () => {
    let s = applyCompliance(emptyCompliance(), { item: 'cct', checked: true, reference: 'SINDHOTEL 2026' }, 'u1', now);
    s = applyCompliance(s, { item: 'review', checked: true, month: '2026-10' }, 'u1', now);
    expect(compliancePending(s, '2026-10')).toEqual([]);
    expect(s.cct?.reference).toBe('SINDHOTEL 2026');
  });
  it('keeps point/payroll review pending for other competências', () => {
    const s = applyCompliance(emptyCompliance(), { item: 'review', checked: true, month: '2026-10' }, 'u1', now);
    expect(compliancePending(s, '2026-11')).toEqual(['cct', 'review']);
  });
  it('restores the banner item when the manager unmarks it', () => {
    let s = applyCompliance(emptyCompliance(), { item: 'cct', checked: true }, 'u1', now);
    s = applyCompliance(s, { item: 'cct', checked: false }, 'u1', now);
    expect(compliancePending(s, '2026-10')).toContain('cct');
  });
  it('requires a competência to review point/payroll', () => {
    expect(() => applyCompliance(emptyCompliance(), { item: 'review', checked: true }, 'u1', now)).toThrow();
  });
  it('reads the saved settings entry and ignores malformed months', () => {
    const s = readCompliance([{ kind: 'settings', payload: { cct: { at: now, by: 'u1', reference: '' }, reviews: { '2026-10': { at: now, by: 'u1' }, bad: { at: now, by: 'u1' } } } }]);
    expect(Object.keys(s.reviews)).toEqual(['2026-10']);
    expect(compliancePending(s, '2026-10')).toEqual([]);
  });
});
