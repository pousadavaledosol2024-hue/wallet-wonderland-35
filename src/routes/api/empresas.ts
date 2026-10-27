import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ApiError, respond, preflight, readBody } from '@/lib/public-api/http.server';
import { PUBLIC_ACCOUNT, accountSettings, notifyOwner } from '@/lib/public-api/site.server';
import { isValidCnpj } from '@/lib/guests';
import { validCpf } from '@/lib/public-api/site-compat';

const t = (max: number) => z.string().trim().max(max).optional().default('');
const schema = z.object({
  razao_social: z.string().trim().min(2, 'Informe a razão social.').max(200),
  nome_fantasia: t(200), cnpj: z.string().refine(v => isValidCnpj(v), 'CNPJ inválido.'),
  inscricao_estadual: t(30), contato: t(120), email: z.union([z.literal(''), z.string().trim().email('E-mail inválido.')]).default(''),
  telefone: z.string().transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,13}$/, 'Telefone inválido: informe DDD e número.')),
  endereco: t(300),
  colaboradores: z.array(z.object({
    nome: z.string().trim().min(3, 'Colaborador: informe o nome completo.').max(200),
    tipo_documento: z.enum(['cpf', 'passaporte']).default('cpf'),
    documento: z.string().trim().min(3, 'Colaborador: informe o documento.').max(30),
    data_nascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Colaborador: informe a data de nascimento.'),
    nacionalidade: z.string().trim().min(2, 'Colaborador: informe a nacionalidade.').max(60),
    endereco: z.string().trim().min(5, 'Colaborador: informe o endereço completo.').max(300),
    telefone: z.string().transform(v => v.replace(/\D/g, '')).pipe(z.string().regex(/^\d{10,13}$/, 'Colaborador: telefone inválido, informe DDD e número.')),
    email: z.string().trim().email('Colaborador: e-mail inválido.'),
  }).refine(v => v.tipo_documento !== 'cpf' || validCpf(v.documento), { message: 'Colaborador: CPF inválido.' })).min(1, 'Cadastre pelo menos um colaborador.').max(100),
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
    const { data: created, error } = await db.from('guests').insert({ user_id: PUBLIC_ACCOUNT, person_type: 'pj', partner_status: 'inativa', full_name: b.razao_social, trade_name: b.nome_fantasia || null, document: cnpj, document_type: 'outro', state_registration: b.inscricao_estadual || null, contact_name: b.contato || null, email: b.email || null, phone: b.telefone, address: b.endereco || null, nationality: 'Brasileira', notes: 'Cadastro pelo formulário público de empresas.' }).select('id').single();
    if (error || !created) throw new ApiError(503, 'Não foi possível salvar o cadastro.');
    // Employees are saved as PF guests linked to the company. Existing guest records are never overwritten from this anonymous form.
    const seen = new Set<string>(); let skipped = 0;
    for (const c of b.colaboradores) {
      const doc = c.tipo_documento === 'cpf' ? c.documento.replace(/\D/g, '') : c.documento.toUpperCase().replace(/\s+/g, '');
      if (seen.has(doc)) continue; seen.add(doc);
      const { data: ex } = await db.from('guests').select('id').eq('user_id', PUBLIC_ACCOUNT).eq('document', doc).maybeSingle();
      if (ex) { skipped++; continue; }
      const { error: e } = await db.from('guests').insert({ user_id: PUBLIC_ACCOUNT, person_type: 'pf', full_name: c.nome, document: doc, document_type: c.tipo_documento, birth_date: c.data_nascimento, nationality: c.nacionalidade, address: c.endereco, phone: c.telefone, email: c.email, employer_id: created.id, notes: 'Colaborador cadastrado pela empresa no formulário público.' });
      if (e) throw new ApiError(503, 'Não foi possível salvar os colaboradores.');
    }
    const settings = await accountSettings().catch(() => ({} as Record<string, string>));
    await notifyOwner(settings, `Nova empresa parceira aguardando aprovação: ${b.razao_social} (CNPJ ${cnpj}). Ative em Empresas Parceiras.`, { empresa: b.razao_social, cnpj }).catch(() => undefined);
    return { status: 'inativa', colaboradores: seen.size - skipped, ja_cadastrados: skipped };
  }, 201, 'erro'),
} } });
