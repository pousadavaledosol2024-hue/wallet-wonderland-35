type Actor = { id: string; email: string };
type EmployeeIdentity = { auth_user_id: string | null; email: string; salary: number };
const email = (value: string) => value.trim().toLowerCase();
export function isOwnEmployee(actor: Actor, employee: EmployeeIdentity) {
  return employee.auth_user_id === actor.id || Boolean(email(actor.email) && email(employee.email) === email(actor.email));
}
export function ownSalaryProblem(actor: Actor, employee: EmployeeIdentity, salary: number) {
  return isOwnEmployee(actor, employee) && Number(employee.salary) !== salary ? 'Outro administrador deve alterar o seu salário.' : null;
}
export function ownPayrollProblem(actor: Actor, employee: EmployeeIdentity) {
  return isOwnEmployee(actor, employee) ? 'Outro administrador deve apurar ou publicar a sua folha.' : null;
}
export function ownLinkProblem(actorId: string, currentId: string | null, newId: string) {
  return currentId !== newId && (currentId === actorId || newId === actorId) ? 'Outro administrador deve vincular ou alterar o seu próprio acesso de colaborador.' : null;
}