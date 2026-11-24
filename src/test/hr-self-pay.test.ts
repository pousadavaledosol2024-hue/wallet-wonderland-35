import { describe, expect, it } from 'vitest';
import { isOwnEmployee, ownSalaryProblem, ownPayrollProblem, ownLinkProblem } from '@/lib/hr/self-pay';
const actor = { id: 'manager', email: 'manager@example.com' };
const self = { auth_user_id: 'manager', email: 'other@example.com', salary: 2200 };
const other = { auth_user_id: 'employee', email: 'employee@example.com', salary: 2200 };
describe('independent approval of administrator pay', () => {
  it('blocks raising the linked administrator salary from 2200 to 2500', () => expect(ownSalaryProblem(actor, self, 2500)).toBeTruthy());
  it('allows profile edits that keep the same salary of 2200', () => expect(ownSalaryProblem(actor, self, 2200)).toBeNull());
  it('allows an administrator to set another employee salary to 2500', () => expect(ownSalaryProblem(actor, other, 2500)).toBeNull());
  it('recognizes a self record by verified e-mail even before linking', () => expect(isOwnEmployee(actor, { ...other, auth_user_id: null, email: 'MANAGER@example.com' })).toBe(true));
  it('blocks preparing or publishing the linked administrator payroll', () => expect(ownPayrollProblem(actor, self)).toBeTruthy());
  it('allows another employee payroll', () => expect(ownPayrollProblem(actor, other)).toBeNull());
  it('blocks linking a previously unlinked employee to oneself', () => expect(ownLinkProblem('manager', null, 'manager')).toBeTruthy());
  it('blocks relinking ones own employee to bypass pay restrictions', () => expect(ownLinkProblem('manager', 'manager', 'another-user')).toBeTruthy());
  it('allows idempotent links and links between other employees', () => { expect(ownLinkProblem('manager', 'manager', 'manager')).toBeNull(); expect(ownLinkProblem('manager', null, 'employee')).toBeNull(); });
});