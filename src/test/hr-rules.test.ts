import { describe, expect, it } from 'vitest';
import { generateSchedule } from '@/lib/hr/schedule';
import { computePayroll, DAILY_MINUTES, INTERJOURNEY_MINUTES, vacationIssues, vacationPeriod } from '@/lib/hr/rules';
import type { DayShift, Employee, Punch } from '@/lib/hr/types';
import { parseISO } from 'date-fns';

const employee = (id: string, overrides: Partial<Employee> = {}): Employee => ({ id, account_id: 'a', auth_user_id: null, name: `Pessoa ${id.slice(0, 1)}`, email: '', cpf: '', birth_date: null, phone: '', address: '', job_title: 'Recepção', salary: 2200, hired_on: '2025-01-01', active: true, shift_start: '08:00', sunday_interval: 2, created_at: '', updated_at: '', ...overrides });
const team = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'].map(id => employee(id));

describe('HR 44h and 5x2 rules', () => {
  it('splits 44 weekly hours into five days of 8h48', () => { expect(DAILY_MINUTES).toBe(528); });
  it('uses an 11 hour interjourney threshold', () => { expect(INTERJOURNEY_MINUTES).toBe(660); });
  it('rejects weekend coverage that alternating Sunday rest makes impossible', async () => {
    expect((await generateSchedule(team, '2026-11', 1, 2)).shifts).toEqual([]);
  });
  it('generates at most five work days in each week and keeps daily coverage', async () => {
    const larger = [...team, employee('44444444-4444-4444-8444-444444444444')];
    const result = await generateSchedule(larger, '2026-11', 1, 2);
    expect(result.shifts.length).toBeGreaterThan(0);
    for (const e of larger) {
      const work = result.shifts.filter(s => s.employeeId === e.id && !s.off);
      expect(work.every(s => s.minutes === 528)).toBe(true);
      for (const week of [['2026-11-02', '2026-11-08'], ['2026-11-09', '2026-11-15'], ['2026-11-16', '2026-11-22'], ['2026-11-23', '2026-11-29']]) expect(work.filter(s => s.date >= week[0]! && s.date <= week[1]!).length).toBe(5);
    }
    const days = [...new Set(result.shifts.map(s => s.date))];
    for (const day of days) {
      const count = result.shifts.filter(s => s.date === day && !s.off).length;
      expect(count).toBeGreaterThanOrEqual([0, 6].includes(parseISO(day).getDay()) ? 2 : 1);
    }
  });
  it('gives each employee alternating Sunday rest when configured', async () => {
    const result = await generateSchedule(team, '2026-11', 1, 1);
    for (const e of team) {
      const sundays = result.shifts.filter(s => s.employeeId === e.id && parseISO(s.date).getDay() === 0);
      for (let i = 0; i < sundays.length - 1; i++) expect(sundays[i]?.off || sundays[i + 1]?.off).toBe(true);
    }
  });
  it('reports an impossible coverage instead of inventing a schedule', async () => {
    const result = await generateSchedule([team[0]!], '2026-11', 1, 1);
    expect(result.shifts).toEqual([]);
    expect(result.issues[0]).toContain('inviável');
  });
});

describe('HR vacation rules', () => {
  it('derives 12 month acquisition and following concession deadline', () => { expect(vacationPeriod('2025-01-10')).toEqual({ start: '2025-01-10', earned: '2026-01-10', deadline: '2027-01-09' }); });
  it('requires 30 days notice', () => { expect(vacationIssues('2025-01-10', '2026-11-10', 30, '2026-10-20').issues).toContain('Aviso exige antecedência mínima de 30 dias.'); });
  it('blocks a start within two days before weekly rest', () => { expect(vacationIssues('2025-01-10', '2026-12-04', 10, '2026-10-20').issues).toContain('Início vedado nos dois dias anteriores a feriado ou repouso semanal.'); });
  it('sets payment two days before vacation starts', () => { expect(vacationIssues('2025-01-10', '2026-12-01', 30, '2026-10-20').paymentDue).toBe('2026-11-29'); });
});

describe('HR preliminary payroll', () => {
  it('charges missing scheduled minutes and keeps tax fields reviewer-provided', () => {
    const shifts: DayShift[] = [{ employeeId: team[0]!.id, date: '2026-10-01', start: '08:00', end: '17:48', minutes: 528, off: false }];
    const punches = [['entrada', '2026-10-01T11:00:00Z', 1], ['saida', '2026-10-01T19:00:00Z', 2]].map(([kind, recorded_at, sequence]) => ({ id: String(sequence), account_id: 'a', employee_id: team[0]!.id, kind, recorded_at, sequence, latitude: 0, longitude: 0, accuracy: 1, actor_id: 'x', receipt_hash: '' })) as Punch[];
    const result = computePayroll(team[0]!, '2026-10', punches, shifts, [], { inss: 100 });
    expect(result.absenceMinutes).toBe(48);
    expect(result.absenceDeduction).toBe(8);
    expect(result.net).toBe(2092);
  });
});
