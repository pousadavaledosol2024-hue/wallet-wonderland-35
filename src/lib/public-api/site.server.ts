import { ApiError } from './http.server';
import { galleryMediaName, notificationRequest } from './site-compat';
import { publicSiteReviews, type SiteReview } from '@/lib/site-reviews';

/** Single published account served by the public site APIs (same as the database RPCs). */
export const PUBLIC_ACCOUNT = 'e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2';
export const mediaUrl = (request: Request, path: string) => `${new URL(request.url).origin}/api/midia/${path.split('/').map(encodeURIComponent).join('/')}`;
async function admin() { const { supabaseAdmin } = await import('@/integrations/supabase/client.server'); return supabaseAdmin; }
export async function accountSettings() {
  const db = await admin();
  const { data, error } = await db.from('site_settings').select('settings').eq('user_id', PUBLIC_ACCOUNT).maybeSingle();
  if (error) throw new ApiError(503, 'Não foi possível consultar a pousada.');
  return (data?.settings ?? {}) as Record<string, string>;
}
export async function galleryFiles() {
  const db = await admin();
  const { data, error } = await db.storage.from('site-gallery').list(PUBLIC_ACCOUNT, { limit: 200, sortBy: { column: 'created_at', order: 'asc' } });
  if (error) throw new ApiError(503, 'Não foi possível consultar a galeria.');
  return (data ?? []).filter(f => f.id && galleryMediaName.test(f.name)).map(f => ({ id: f.id as string, name: f.name }));
}
export async function publicRooms() {
  const db = await admin();
  const { data, error } = await db.from('rooms').select('id,name,room_type,public_description,daily_rate,capacity,amenities,photo_paths,status').eq('user_id', PUBLIC_ACCOUNT).order('name');
  if (error) throw new ApiError(503, 'Não foi possível consultar as acomodações.');
  return data ?? [];
}
/** Avaliações visíveis da conta pública, na ordem de exibição do site. */
export async function publicSiteReviewsList() {
  const db = await admin();
  const { data, error } = await db.from('site_reviews').select('id,autor,nota,data,texto,fonte,ordem,visivel').eq('user_id', PUBLIC_ACCOUNT).eq('visivel', true).order('ordem', { ascending: true }).order('data', { ascending: false });
  if (error) throw new ApiError(503, 'Não foi possível consultar as avaliações.');
  return publicSiteReviews((data ?? []) as unknown as SiteReview[]);
}
export async function notifyOwner(settings: Record<string, string>, message: string, payload: Record<string, unknown>) {
  const webhook = settings['whatsapp_webhook']?.trim();
  if (!webhook) return 'not_configured';
  try {
    const request = notificationRequest(webhook, message, payload); if (!request) return 'invalid';
    const response = await fetch(request.url, { ...request.init, redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (!response.ok) console.error('WhatsApp webhook failed', response.status);
    return response.ok ? 'sent' : 'failed';
  } catch (e) { console.error('WhatsApp webhook failed', e instanceof Error ? e.message : e); return 'failed'; }
}
