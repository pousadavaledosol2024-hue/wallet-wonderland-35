type ChannelBlock = { id: string; import_feed_id: string | null; check_in: string; check_out: string; guest_id: string | null; company_id: string | null; total_amount: number; paid_amount: number; payment_method: string | null; ota_locator: string | null; precheckin_completed_at: string | null };
/** A channel block may be released in bulk only when nothing links it to a guest, payment or FNRH record. */
export const isRemovableChannelBlock = (b: ChannelBlock) => !b.guest_id && !b.company_id && Number(b.total_amount) === 0 && Number(b.paid_amount) === 0 && !b.payment_method && !b.ota_locator && !b.precheckin_completed_at;
/** Blocks of the selected feeds, optionally only those still occupying nights on or after `from`. */
export function selectChannelBlocks<T extends ChannelBlock>(blocks: T[], feeds: string[], from = ""): T[] {
  return blocks.filter((b) => b.import_feed_id !== null && feeds.includes(b.import_feed_id) && (!from || b.check_out > from) && isRemovableChannelBlock(b));
}
