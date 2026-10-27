import { createFileRoute } from '@tanstack/react-router';
import { ApiError, respond, preflight, verifyUploadTicket } from '@/lib/public-api/http.server';
import { sniffUpload } from '@/lib/public-api/site-compat';
import { PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
const LIMIT = 8 * 1024 * 1024;
// Booking receipts are private: the returned URL is a reference accepted by /api/reservas, not a public download.
export const Route = createFileRoute('/api/uploads')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  POST: ({ request }) => respond(request, async () => {
    if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) throw new ApiError(415, 'Envie multipart/form-data com o campo file.');
    const length = Number(request.headers.get('content-length'));
    if (!length) throw new ApiError(411, 'Tamanho do envio não informado.');
    if (length > LIMIT + 64 * 1024) throw new ApiError(413, 'Arquivo maior que 8 MB.');
    const form = await request.formData();
    const ticket = form.get('upload_token') ?? request.headers.get('x-upload-token');
    if (typeof ticket !== 'string' || !ticket) throw new ApiError(401, 'Envie o upload_token recebido em /api/cotacao.');
    await verifyUploadTicket(ticket);
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) throw new ApiError(400, 'Envie o arquivo no campo file.');
    if (file.size > LIMIT) throw new ApiError(413, 'Arquivo maior que 8 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer()); const kind = sniffUpload(bytes);
    if (!kind) throw new ApiError(415, 'Envie imagem JPG, PNG, WebP ou PDF.');
    const name = `${crypto.randomUUID()}.${kind.ext}`;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.storage.from('booking-receipts').upload(`${PUBLIC_ACCOUNT}/${name}`, bytes, { contentType: kind.type, upsert: false });
    if (error) throw new ApiError(503, 'Não foi possível salvar o arquivo.');
    return { url: `${new URL(request.url).origin}/api/uploads/${name}` };
  }, 201, 'erro'),
} } });
