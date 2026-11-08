import { createFileRoute } from '@tanstack/react-router';
import { ApiError, respond, preflight, readBody, snapshot, today, signUploadTicket } from '@/lib/public-api/http.server';
import { quoteSchema, siteQuote } from '@/lib/public-api/site-compat';
export const Route = createFileRoute('/api/cotacao')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  POST: ({ request }) => respond(request, async () => {
    const input = quoteSchema.parse(await readBody(request));
    if (input.checkin < today()) throw new ApiError(400, 'Informe datas atuais ou futuras.');
    const quote = siteQuote(input, await snapshot(input.checkin, input.checkout), today());
    if (!quote) throw new ApiError(404, 'Acomodação não encontrada.');
    const { room, disponivel, noites, total, itens, desconto_sem_cafe, total_sem_cafe, desconto_promocional, total_pix, total_sem_cafe_pix, capacidade_excedida, indisponivel_temporariamente, datas_ocupadas } = quote;
    const motivo = indisponivel_temporariamente ? 'Acomodação em manutenção hoje.' : datas_ocupadas ? 'Datas indisponíveis' : capacidade_excedida ? 'Capacidade da acomodação excedida.' : undefined;
    return { acomodacao_id: room.id, acomodacao_nome: room.name, disponivel, noites, total, itens, cafe_da_manha: quote.cafe_da_manha, total_selecionado: quote.total_selecionado, desconto_promocional, desconto_sem_cafe, total_sem_cafe, total_pix, total_sem_cafe_pix, ...(motivo ? { motivo } : {}), ...(disponivel && !motivo ? { upload_token: await signUploadTicket(room.id) } : {}) };
  }, 200, 'erro'),
} } });
