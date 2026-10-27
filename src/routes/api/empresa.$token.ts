import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ApiError, respond, preflight, readBody } from '@/lib/public-api/http.server';
import { PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { validCpf } from '@/lib/public-api/site-compat';

const t = (max: number) => z.string().trim().max(max).optional().default('');
const schema = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo.').max(200),
  tipo_documento: z.enum(['cpf', 'passaporte']).default('cpf'),
  documento: z.string().trim().min(3, 'Informe o documento.').max(30),
  data_nascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de nascimento.'),
  nacionalidade: z.string().trim().min(2).max(60).default('Brasileira'),
  endereco: z.string().trim().min(5, 'Informe o endereço completo.').max(300),
  telefone: z.string().transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,13}$/, 'Telefone inválido: informe DDD e número.')),
  email: z.union([z.literal(''), z.string().trim().email('E-mail inválido.')]).default(''),
  rg: t(30), orgao_emissor: t(30), aceita_promocoes: z.boolean().default(false),
}).refine(v => v.tipo_documento !== 'cpf' || validCpf(v.documento), { message: 'CPF inválido.', path: ['documento'] });

async function company(token: string) {
  if (!z.string().uuid().safeParse(token).success) throw new ApiError(404, 'Link inválido.');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data } = await db.from('guests').select('id, full_name, trade_name, partner_status').eq('user_id', PUBLIC_ACCOUNT).eq('person_type', 'pj').eq('signup_token', token).maybeSingle();
  if (!data) throw new ApiError(404, 'Link inválido.');
  if (data.partner_status !== 'ativa') throw new ApiError(403, 'Esta empresa ainda não está ativa. Fale com a pousada.');
  return { db, company: data };
}

/** Employee FNRH sign-up through a company's link. Only the company name is ever returned. */
export const Route = createFileRoute('/api/empresa/$token')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request, params }) => respond(request, async () => {
    const { company: c } = await company(params.token);
    return { empresa: c.trade_name || c.full_name };
  }, 200, 'erro'),
  POST: ({ request, params }) => respond(request, async () => {
    const b = schema.parse(await readBody(request));
    const { db, company: c } = await company(params.token);
    const doc = b.tipo_documento === 'cpf' ? b.documento.replace(/\D/g, '') : b.documento.toUpperCase().replace(/\s+/g, '');
    const fields = { full_name: b.nome, document_type: b.tipo_documento, birth_date: b.data_nascimento, nationality: b.nacionalidade, address: b.endereco, phone: b.telefone, email: b.email || null, rg: b.rg || null, rg_issuer: b.orgao_emissor || null, marketing_opt_in: b.aceita_promocoes, employer_id: c.id };
    const { data: existing } = await db.from('guests').select('id, person_type').eq('user_id', PUBLIC_ACCOUNT).eq('document', doc).maybeSingle();
    if (existing && existing.person_type !== 'pf') throw new ApiError(409, 'Documento inválido.');
    const { error } = existing
      ? await db.from('guests').update(fields).eq('id', existing.id)
      : await db.from('guests').insert({ ...fields, user_id: PUBLIC_ACCOUNT, document: doc, person_type: 'pf' });
    if (error) throw new ApiError(503, 'Não foi possível salvar a ficha.');
    return { status: 'ok' };
  }, 201, 'erro'),
} } });
