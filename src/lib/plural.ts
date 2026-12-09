/** "1 reserva" / "2 reservas": singular only for exactly one. Single shared helper; management.ts re-exports it so server files can use it without importing react-query. */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
