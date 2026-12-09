/** "1 reserva" / "2 reservas": singular only for exactly one. Single shared helper; management.ts re-exports it so server files can use it without importing react-query. */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Nota de Hospedagem sobre bloqueios de canal: o verbo concorda com a quantidade. */
export function channelBlocksNote(n: number): string {
  return n === 1
    ? "1 bloqueio de calendário dos canais ocupa datas só no mapa de ocupação e não aparece aqui."
    : `${n} bloqueios de calendário dos canais ocupam datas só no mapa de ocupação e não aparecem aqui.`;
}
