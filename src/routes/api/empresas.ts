import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ApiError, respond, preflight, readBody } from '@/lib/public-api/http.server';
import { PUBLIC_ACCOUNT, accountSettings, notifyOwner } from '@/lib/public-api/site.server';
import { isValidCnpj } from '@/lib/guests';

const t = (max: number) => z.string().trim().max(max).optional().default('');
const schema = z.object({
  razao_social: z.string().trim().min(2, 'Informe a razão social.').max(200),
  nome_fantasia: t(200), cnpj: z.string().refine(v => isValidCnpj(v), 'CNPJ inválido.'),
  inscricao_estadual: t(30), contato: t(120), email: z.union([z.literal(''), z.string().trim().email('E-mail inválido.')]).default(''),
  telefone: z.string().transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,13}$/, 'Telefone inválido: informe DDD e número.')),
  endereco: t(300),
});

/** Public self-registration of a partner company; it always starts inactive until the administrator approves it. */
export const Route = createFileRoute('/api/empresas')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  POST: ({ request }) => respond(request, async () => {
    const b = schema.parse(await readBody(request));
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const cnpj = b.cnpj.replace(/\D/g, '');
    const { data: existing } = await db.from('guests').select('id').eq('user_id', PUBLIC_ACCOUNT).eq('document', cnpj).maybeSingle();
    if (existing) throw new ApiError(409, 'Este CNPJ já está cadastrado. Fale com a pousada.');
    const { error } = await db.from('guests').insert({ user_id: PUBLIC_ACCOUNT, person_type: 'pj', partner_status: 'inativa', full_name: b.razao_social, trade_name: b.nome_fantasia || null, document: cnpj, document_type: 'outro', state_registration: b.inscricao_estadual || null, contact_name: b.contato || null, email: b.email || null, phone: b.telefone, address: b.endereco || null, nationality: 'Brasileira', notes: 'Cadastro pelo formulário público de empresas.' });
    if (error) throw new ApiError(503, 'Não foi possível salvar o cadastro.');
    const settings = await accountSettings().catch(() => ({} as Record<string, string>));
    await notifyOwner(settings, `Nova empresa parceira aguardando aprovação: ${b.razao_social} (CNPJ ${cnpj}). Ative em Empresas Parceiras.`, { empresa: b.razao_social, cnpj }).catch(() => undefined);
    return { status: 'inativa' };
  }, 201, 'erro'),
} } });
