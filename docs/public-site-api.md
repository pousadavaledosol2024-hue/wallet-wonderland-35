# Pousada Vale do Sol — API do site público

## API compatível com o site (`/api`)

### Tarifas centralizadas

O controle em Hospedagem salva `base_rate_with_breakfast`, `base_rate_without_breakfast` e `breakfast_default` (`com`/`sem`) em `tarifas_config` por conta. Um gatilho espelha os valores em `site_settings`, na mesma transação, preservando o snapshot público e a revisão de tarifas. `pricing.ts` é o único cálculo usado por check-in, `/api/cotacao` e `/api/public/pricing` (não existe `simuladorEngine.ts` neste projeto). A modalidade seleciona a base antes dos reajustes, adultos adicionais, crianças, pets, datas e promoção; PIX é aplicado por último. Não se acumula o desconto legado sem café quando há base explícita sem café. Tarifas existentes foram preservadas; a base inicial sem café deriva do desconto antigo.

`POST /api/cotacao` aceita `cafe_da_manha` booleano opcional; devolve sempre `total`/`total_pix` com café e `total_sem_cafe`/`total_sem_cafe_pix` sem café para manter compatibilidade com o site existente. `itens` corresponde à modalidade pedida; `total_selecionado` e `cafe_da_manha` explicitam a escolha. Sem escolha, usa a modalidade padrão. `POST /api/reservas` preserva o total líquido recebido; só calcula a modalidade quando não há total informado. `/api/public/pricing` aceita `breakfast` booleano opcional, e a escolha é incluída no token assinado. `/api/configuracoes` expõe as duas bases e `breakfast_default`; `/api/acomodacoes` expõe `diaria_com_cafe` e `diaria_sem_cafe`, mantendo `diaria` com café para consumidores antigos.

O código do projeto separado Site publico foi inspecionado: o simulador já usa `/api/cotacao` e escolhe `total`/`total_pix` ou `total_sem_cafe`/`total_sem_cafe_pix`, sem necessidade de alterar o layout para as novas bases. Ele atualiza cotações calculadas por foco e a cada 60 segundos, não por assinatura Realtime pública. A modalidade inicial lá permanece fixa com café; para consumir `breakfast_default` e pedir `itens` específicos da modalidade, é necessário editar aquele projeto. Todas as respostas são `no-store`; o painel invalida cotações após atualização das tarifas por Realtime. As novas respostas só chegam ao site externo após publicação deste painel.

Base após publicar: `https://admin.pousadavaledosol2024.com.br/api`. JSON sem login; CORS para o domínio público, `www` e o novo admin (`GET, POST, OPTIONS`). Erros: `{ "erro": "..." }`.

- `GET /configuracoes` — nome, slogan, descricao, whatsapp, telefone, email, endereco, latitude, longitude, imagem_capa, chave_pix, horario_checkin, horario_checkout, desconto_sem_cafe_tipo (`percentual`|`valor`), desconto_sem_cafe_valor. A chave PIX é publicada de propósito; webhook e demais ajustes não.
- `GET /galeria` — `[{id, url, legenda, ordem}]`: fotos da galeria enviadas em Site & Galeria e, depois, as URLs externas. Ainda não há legendas no painel (`legenda` vazia).
- `GET /avaliacoes` — `[{id, autor, nota, data, texto, fonte, ordem}]`: avaliações do Google copiadas no painel em Avaliações; só as visíveis, ordenadas por `ordem` (depois `data` decrescente). Sem login e sem dados de hóspedes — só o autor público da avaliação.
- `GET /acomodacoes` — `[{id, nome, categoria, descricao, diaria, capacidade_adultos, capacidade_criancas, imagem, comodidades, reservavel}]`. A capacidade é compartilhada: adultos + crianças ≤ `capacidade_adultos`, com pelo menos 1 adulto. `reservavel` é sempre `true`: quem decide as datas é o calendário (consulte `/cotacao`).
- `POST /cotacao` — `{acomodacao_id e/ou acomodacao_nome, checkin, checkout, adultos, criancas_0_3, criancas_4_10, pets_pequenos, pets_medios, pets_grandes}` → `{acomodacao_id, acomodacao_nome, disponivel, noites, total, itens, desconto_sem_cafe, total_sem_cafe, motivo?, upload_token?}`. `upload_token` só vem quando a estadia está disponível e vale 30 minutos. Total com café; crianças 0–3 cortesia, 4–10 pelo percentual de criança; pets sobre a diária de 1 hóspede.
- `POST /uploads` — multipart, campos `upload_token` (obrigatório, de `/cotacao`; ou cabeçalho `X-Upload-Token`) e `file`, JPG/PNG/WebP/PDF até 8 MB (conteúdo verificado) → 201 `{url}`. A URL é uma **referência privada** para `comprovante_url`; não é link de download público. Só o administrador abre o arquivo pela ficha da reserva.
- `POST /reservas` — aceita o corpo exato enviado pelo site: datas `YYYY-MM-DD`, ISO completo ou `DD/MM/AAAA`; números como texto; `null` em campos opcionais (`comprovante_url`, `valor_*`); porte do pet `small|medium|large` ou `pequeno|medio|grande`; documento CPF (validado quando tem 11 dígitos) ou passaporte; campos extras são ignorados. Erros de validação respondem 400 `{erro}` nomeando o campo. A acomodação é encontrada pelo `acomodacao_id` ou, se o id não corresponder, pelo `acomodacao_nome` (sem diferenciar maiúsculas/acentos). Disponibilidade = ausência de bloqueio no calendário (reservas, pré-reservas, iCal e bloqueios manuais). A situação do quarto no mapa (limpeza, ocupado, manutenção) vale só para hoje: "Manutenção" recusa apenas estadias que começam hoje.
- `POST /reservas` (detalhes) — corpo do site (hospede, pets, cafe_da_manha, comprovante_url, aceite_termos=true etc.) → 201 `{id, status: "pendente"}`; 409 `{"erro": "Datas indisponíveis"}` se as datas estiverem ocupadas. O painel **preserva o líquido**: prioridade `valor_liquido_cobrado`, `valor_liquido`, `total`, `valor_total`; aceita número ou BRL decimal (ex.: `287.90`, `"287,90"`). Sem campo explícito, aceita em `observacoes` a linha `Valor líquido cobrado (vale este): R$ 287,90`. Montantes devem estar entre 0 e R$ 1.000.000; inválidos nos campos explícitos respondem 400. Só na ausência de total utiliza o cálculo compartilhado. Descontos não são reaplicados. A reserva continua pendente e com `paid_amount=0`: um total enviado não confirma pagamento, nem cria receita. Abrir, atualizar ou editar contatos não altera `total_amount`. Grava a pré-reserva, bloqueia o calendário e envia o aviso pelo Webhook WhatsApp configurado (CallMeBot via parâmetro `text`; outros recebem JSON). Sem domínio de e-mail configurado, nenhum e-mail é enviado. O contrato de cotação assinada em `/api/public/*` permanece inalterado.

- `GET /cardapio` — `{whatsapp, categorias, quartos:[{id,nome}], itens:[{id,nome,descricao,categoria,preco}]}`. `POST /cardapio` `{nome, quarto_id?, local?, itens:[{id,quantidade}], observacoes?, registrar}` → resumo com total calculado no servidor; com `registrar: true` grava o pedido no painel (aparece em Lanchonete/PDV ao vivo) e responde `{id, numero, status: "pendente", token, acompanhar}`; `acompanhar` (`/cardapio/pedido/<token>` no painel) é a página do hóspede para acompanhar, alterar ou cancelar antes do preparo.
- `POST /empresas` — cadastro de empresa parceira com `colaboradores` (ficha FNRH obrigatória) → 201 `{status: "inativa"}`. A empresa começa inativa; CNPJ repetido → 409.
- `GET /empresa/{token}` → `{empresa}`; `POST /empresa/{token}` — ficha FNRH do colaborador vinculada à empresa ativa do link → 201.

Plano de migração do site público: `docs/site-publico-sincronizacao.md`.

Desconto sem café legado: usado somente quando não existe base explícita sem café. Nas novas tarifas, os dois totais são calculados independentemente.
CORS: origens do site e do painel; métodos GET, POST, OPTIONS; qualquer cabeçalho solicitado (sem credenciais).

Limites: sem verificação anti-robô; envios e reservas abusivas podem ocupar armazenamento e datas. Comprovantes não usados permanecem armazenados.

## Calendários dos canais (iCal)

- `GET /api/ical/<id-da-acomodação>.ics` — calendário público da acomodação com todas as reservas, pré-reservas e bloqueios importados (só datas, resumo "Indisponível", sem hóspedes). Para não devolver a um canal as reservas dele mesmo, use o link por canal `GET /api/public/ical/<token>` mostrado em Canais / iCal.
- Importação: links HTTPS de Airbnb, Booking.com, TripAdvisor, Vrbo/HomeAway, Expedia/Hotels.com, Decolar, Hostelworld, TripLar e Google Agenda, cadastrados por acomodação. Uma rotina agendada (a cada 5 minutos, até 3 canais por vez, do mais antigo para o mais recente) importa os eventos; eventos removidos no canal liberam as datas. Eventos que coincidem com reservas do painel não são gravados e aparecem como alerta de possível overbooking no cartão do canal. Falha ao baixar não libera bloqueios existentes.

## API anterior (`/api/public`)

Base após publicar: `https://admin.pousadavaledosol2024.com.br/api/public`.
As rotas não dependem do login administrativo. O site externo **ainda precisa ser adaptado e implantado**; criar estas rotas não altera o código do GitHub nem o MongoDB legado.


## Consultas

- `GET /rooms?check_in=2026-11-01&check_out=2026-11-03`: `{ rooms, currency: "BRL" }`. Projeção pública: identificador, nome, tipo, capacidade, diária, descrição pública, comodidades, camas, posição, disponibilidade. Não retorna notas, fotos privadas, URLs iCal nem conta proprietária. `available` vale para todo o intervalo solicitado; sem datas, o intervalo padrão é hoje até 366 dias depois (não é uma indicação de disponibilidade hoje).
- `GET /settings`: `{ settings, currency }`. Identidade, contatos comerciais, localização, redes e tarifas/políticas permitidas; nunca webhook, PIX, templates ou configurações arbitrárias. URLs de mídia não são publicadas nesta primeira API: arquivos existentes continuam privados e exigem uma estratégia explícita de publicação.
- `GET /availability?check_in=...&check_out=...`: `{ blocks: [{ room_id, check_in, check_out }], check_in, check_out }`. Check-out exclusivo; não expõe hóspedes, pagamentos, IDs de reservas ou origem.

As datas são `AAAA-MM-DD`. Máximo de 366 noites por consulta. Consulte novamente após cada envio e quando o usuário mudar datas/voltar à página. Respostas usam `no-store`; estas APIs são consultas HTTP, não uma assinatura Realtime ou sincronização bidirecional automática.

## Cotação e envio

```js
const base = 'https://admin.pousadavaledosol2024.com.br/api/public';
const response = await fetch(`${base}/pricing`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    room_id: quarto.id, check_in: entrada, check_out: saida,
    guests: { adults: 2, children: 0, petSmall: 0, petMedium: 0, petLarge: 0 }
  })
});
const quote = await response.json();
if (!response.ok) throw new Error(quote.error);
// Exiba quote.total e quote.days. O token não contém contatos e expira em 15 minutos.
const saved = await fetch(`${base}/reservations`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    quote_token: quote.quote_token,
    guest_name: nome, guest_phone: telefoneComDDIDDD, guest_email: email || '', notes: observacoes || ''
  })
});
const result = await saved.json();
if (!saved.ok) throw new Error(result.error);
// { accepted: true, status: 'pre_reserva' }
```

Cada criança informada é tarifada pelo percentual cadastrado; a API recebe contagens, não idades. O site não deve pressupor regras por idade não presentes neste contrato. Valores recalculados no servidor com as tarifas da conta e do quarto, incluindo pets e acréscimos. Nenhum total, status, pagamento ou conta enviado pelo visitante é aceito. A pré-reserva bloqueia as datas imediatamente e fica pendente de gestão no painel; não é confirmação de pagamento ou hospedagem. Não há expiração automática do bloqueio nem notificação WhatsApp neste pedido.

A cotação assinada autoriza somente sua estadia/preço. Reenvie **a mesma cotação** após falha de rede: o banco retorna sucesso sem duplicar a reserva. Não emita outra cotação para repetir um pedido já aceito. Uma nova cotação para datas já bloqueadas retorna conflito. Mudanças de tarifa entre cotação e envio exigem nova consulta. O bloqueio transacional do quarto e o gatilho existente impedem sobreposição, inclusive em solicitações simultâneas ou alterações administrativas.

## Segurança e erros

- Origens de navegador: domínio público raiz, `www` e novo admin. `OPTIONS` aceita apenas essas origens. Requisições sem Origin (servidor a servidor) são permitidas. CORS não autentica pessoas e não impede robôs.
- Envio exige JSON com limite de 16 KB, dados validados e token HMAC válido. A chave assinante e o acesso privilegiado nunca são enviados ao site. Nenhuma rota lista ou retorna contatos de hóspedes.
- 400 dados inválidos; 401 cotação inválida/expirada; 403 origem não permitida; 409 datas indisponíveis/tarifas alteradas; 413 pedido grande; 415 formato incorreto; 503 falha temporária.
- A API pública não verifica identidade do visitante nem implementa proteção anti-robô. Para exposição com tráfego alto, planeje proteção antiabuso adicional antes de divulgar o formulário.
- O banco permanece protegido: leituras públicas passam por função com projeção estrita e conta fixa; a função de gravação só é executável pelo serviço interno, depois da verificação da cotação. Não use chaves privadas no código do GitHub.
- A prévia local intercepta OPTIONS antes dos handlers; os handlers CORS foram testados diretamente, mas a pré-verificação cross-origin na hospedagem publicada precisa ser validada após publicação.

## Link de reserva da Empresa Parceira

O painel (Empresas Parceiras → "Copiar Link de Reserva com Desconto") gera `https://pousadavaledosol2024.com.br/?empresa=<token>`. O site deve ler `empresa` da URL, chamar `GET /api/empresa/<token>` para obter `{empresa}` (só empresas ativas; 404/403 caso contrário), guardar o token na sessão e preencher/travar a empresa no formulário de reserva, sem o cliente colar nada.
