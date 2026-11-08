import { createFileRoute } from '@tanstack/react-router';
import { respond, preflight } from '@/lib/public-api/http.server';
import { accountSettings, galleryFiles, mediaUrl, PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { decimalNumber } from '@/lib/pricing';
export const Route = createFileRoute('/api/configuracoes')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request }) => respond(request, async () => {
    const s = await accountSettings();
    const cover = s['cover_url'] || (await galleryFiles()).filter(f => f.name.startsWith('capa-')).map(f => mediaUrl(request, `${PUBLIC_ACCOUNT}/${f.name}`)).at(-1) || '';
    const number = (key: string) => { const n = decimalNumber(s[key] ?? ''); return Number.isFinite(n) ? n : null; };
    const discount = number('desconto_sem_cafe_valor') ?? 0;
    // The PIX key is a payment identifier intentionally published for guests; webhooks and other settings stay private.
    return { base_rate_with_breakfast: number('base_rate_with_breakfast'), base_rate_without_breakfast: number('base_rate_without_breakfast'), breakfast_default: s['breakfast_default'] === 'sem' ? 'sem' : 'com', nome: s['name'] ?? '', slogan: s['slogan'] ?? '', descricao: s['description'] ?? '', whatsapp: s['whatsapp'] ?? '', telefone: s['phone'] ?? '', email: s['email'] ?? '', endereco: s['address'] ?? '', latitude: number('latitude'), longitude: number('longitude'), imagem_capa: cover, chave_pix: s['pix_key'] ?? '', horario_checkin: s['checkin_time'] ?? '', horario_checkout: s['checkout_time'] ?? '', desconto_sem_cafe_tipo: s['desconto_sem_cafe_tipo'] === 'valor' ? 'valor' : 'percentual', desconto_sem_cafe_valor: discount };
  }, 200, 'erro'),
} } });
