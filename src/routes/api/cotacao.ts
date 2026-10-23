import { createFileRoute } from '@tanstack/react-router';
import { ApiError, respond, preflight, readBody, snapshot, today } from '@/lib/public-api/http.server';
import { quoteSchema, siteQuote } from '@/lib/public-api/site-compat';
export const Route = createFileRoute('/api/cotacao')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  POST: ({ request }) => respond(request, async () => {
    const input = quoteSchema.parse(await readBody(request));
    if (input.checkin < today()) throw new ApiError(400, 'Informe datas atuais ou futuras.');
    const quote = siteQuote(input, await snapshot(input.checkin, input.checkout));
    if (!quote) throw new ApiError(404, 'Acomodação não encontrada.');
    const { disponivel, noites, total, itens, desconto_sem_cafe, total_sem_cafe, capacidade_excedida, indisponivel_temporariamente } = quote;
    return { disponivel, noites, total, itens, desconto_sem_cafe, total_sem_cafe, ...(indisponivel_temporariamente ? { motivo: 'Acomodação temporariamente indisponível.' } : capacidade_excedida ? { motivo: 'Capacidade da acomodação excedida.' } : {}) };
  }, 200, 'erro'),
} } });
