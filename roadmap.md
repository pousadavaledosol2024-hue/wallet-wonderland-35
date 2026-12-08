# Roadmap

- [x] FNRH externa: "Conferir FNRH e reserva" lista as reservas e bloqueios de canal do período (quarto, nome, canal, código, datas, valor) e vincula à reserva existente sem exigir quarto livre nem duplicar; quarto, datas, canal e valor preservados; criação de pré-reserva em acomodação livre mantida. Vínculo a uma reserva Airbnb de teste conferido na tela e no banco.
- [x] Conveniência: 15 categorias padrão, "+ Nova Categoria" no cadastro e gestão/renomeação de categorias.
- [x] Estoque/PDV: cadastro com unidade, custo/venda, estoque atual/mínimo, código de barras ou interno e opção cardápio do hóspede ou só balcão.
- [x] Estoque: histórico com data/hora, tipo, quantidade, custo unitário/total e saldo anterior → atual; compras com fornecedor/nota e custo; baixa na venda e estorno no cancelamento; ajustes com motivo obrigatório. Fluxo completo conferido na tela (0 → 10 → 15 → 13 → 12 → venda → estorno). Movimentos antigos ficam sem saldo anterior/atual, pois não havia registro.
- [x] Clientes / FNRH: salvamento da ficha corrigido (só campos editáveis, vazios como nulos), confirmação visual, persistência após recarregar com nascimento preservado e detalhe técnico nos erros.
- [x] Hospedagem: "Trocar quarto" em qualquer reserva aberta (inclusive importada), mostrando quartos livres/ocupados nas datas; conferido com reserva Airbnb de teste.
- [x] Hospedagem: "Unificar reservas" duplicadas do mesmo quarto, preservando hóspede, FNRH, canal, valor e pagamentos; duplicado fica cancelado no histórico. Conferido na tela e no banco com dados de teste.
- [x] Hospedagem: alerta "Conflito de quarto (Overbooking)" no topo e na reserva, com atalhos; aviso de quartos ocupados na nova reserva de balcão. A duplicidade real (Pablo × Airbnb, 03–04/12) não foi alterada: cabe ao gestor confirmar se é a mesma estadia.

- [x] Alterar/cancelar pedidos do cardápio: hóspede só antes do preparo (com confirmação e aviso), cozinha/admin a qualquer momento com motivo; estoque devolvido, totais e conta do quarto recalculados, histórico visível. Fluxo hóspede/cozinha verificado no navegador; pedidos de teste removidos.
- [x] Connect GitHub API in the new workspace (requested 02/12 20:15 UTC); linked and verified with GET /user (HTTP 200).

- [x] Adicionar botão de copiar/enviar o cardápio em Hospedagem e Cardápio & Pedidos; cópia, alternativa WhatsApp, celular e cardápio publicado sem login verificados; 12 testes passaram. Botões novos ainda não publicados.
- [x] Connect GitHub API in the new workspace (requested 02/12 00:27 UTC); linked and verified with GET /user (HTTP 200).

- [x] Código de barras (EAN/GTIN) em produtos e estoque, busca automática da descrição (cadastros e base pública Open Food Facts) e código interno INT-0001 para itens sem código; exibido na ficha, estoque e PDV, com leitura rápida por Enter.

- [x] Autopreenchimento da ficha do hóspede por nome ou CPF em Hospedagem (balcão, check-in, acompanhantes), com lista de sugestões e empresas parceiras; CPF com pontuação, nome sem acento, lista e ficha manual conferidos.
- [x] Connect GitHub API in the new workspace (requested 01/12 22:14 UTC); test call accepted.

- [x] Corrigir link compartilhado FNRH: não restaurar recibo antigo, manter URL limpa e validar botão autenticado, nova aba e acesso anônimo com ficha vazia; 23 testes aprovados, sem alterar reservas.

- [x] Recuperação de senha: motivo real do erro, retorno /redefinir-senha, bloqueio de clique duplo e alternativa administrativa.
- [x] Mostrar e-mail pousadavaledosol2024@gmail.com e WhatsApp (13) 99199-9253 quando o envio falhar.
- [x] Login urgente: conferir backend usado pelo painel, mensagens reais de falha no login e tratamento de acesso sem permissão (sem alterar nota fiscal).
- [x] Publicar e conferir a tela de recuperação em admin.pousadavaledosol2024.com.br.

- [x] Calendário mensal opcional e diagnóstico iCal por quarto preservando grade e regras; feed Booking consultado sem datas do período, nenhum bloqueio real alterado.
- [x] NFS-e Mobile / Portal Nacional: emissor 57.263.029/0001-83 e serviço 09.01.01; descrições com/sem café/empresa, cópia e registro manual número/chave/status/observações com histórico; acesso por reserva, check-out, Caixa/Financeiro. CPF/PJ, salvamento/releitura, mobile e check-out com erro fiscal verificados; testes temporários removidos. API futura não conectada.
- [x] Origem Balcão/Site/OTA, localizador condicional, valor pós-check-in e repasses separados já implementados; regressões revalidadas sem alterar regras existentes.

- [x] Connect GitHub API again in the new workspace (requested 26/11 00:48 UTC); test call accepted.

- [x] Connect GitHub API in the new workspace (requested 26/11 00:38 UTC); test call accepted.
- [x] Origem da reserva (Balcão / Site / OTA com canal e código) no pré-check-in e link FNRH externo; não forçar OTA em diretas. Formulário público conferido no celular.
- [x] FNRH: exigir/enviar numero_reserva_OTA só para OTA; diretas enviam sem código; 282 testes aprovados (envio real ao governo não feito).
- [x] Valor cobrado editável inclusive após check-in, recalculando saldo; reserva hospedada R$ 0 → R$ 145 (tarifa) → restaurada.
- [x] Campo editável "Número da reserva OTA" nos detalhes quando OTA, com reenvio FNRH.

- [x] Connect GitHub API in the new workspace (requested 26/11 00:18 UTC); test call accepted.

- [x] Separar bloqueios iCal de chegadas e ocupação de hóspedes; classificar eventos sem inventar reservas/café.
- [x] Adicionar limpeza confirmada pelo gestor, preservando reservas reais e impedindo reimportação dos bloqueios removidos.
- [x] Validar importação, disponibilidade, limpeza e telas autenticadas; 268 testes, sincronização real e calendário temporário (removido) verificados.

- [x] Connect and verify GitHub API in the new workspace requested on 25/11 at 15:17 UTC; authenticated connection check accepted.
- [x] Permitir edição do localizador OTA e extração das observações, com reenvio FNRH após salvar sem refazer check-in; reserva hospedada e importada verificadas, sem enviar fichas fictícias ao governo.
- [x] Adicionar pagamentos por repasse Booking, Airbnb e demais OTAs às reservas, check-out e Caixa; canal opcional Vrbo salvo e relido.
- [x] Permitir informar valor líquido OTA no check-out de reserva externa sem valor; R$287,90 Booking e R$300 Airbnb quitados sem nova cobrança, consumo de R$30 via Pix separado e duplicação/alteração de preço recusadas.
- [x] Separar repasses OTA do saldo físico e da divergência do turno; 263 testes, fechamento com rollback, relatórios autenticados e tela móvel verificados; registros temporários removidos.

- [x] Fix selected public-booking guest identity overwrite; public submissions use reservation snapshots instead of shared guest writes.
- [x] Validate identity isolation, authenticated reception edits and anonymous save/reload; 231 tests and rolled-back database regression passed. Mark only the corrected selected finding fixed.
- [x] Complete selected public order billing fix: delivery-only requests, explicit staff approval for the reviewed stay, legacy guard; anonymous and mismatched approval denied; mobile verified.
- [x] Complete selected self-salary/payroll fixes: row-locked service-only checks block self-pay and link/relink bypasses; other employees remain manageable and published payroll is unchanged. 243 tests and database/app flows passed; temporary records removed.

- [x] Criar link público FNRH para Booking, Airbnb e demais parceiros, com formulário completo e validações.
- [x] Integrar recebimento às reservas sem duplicar ocupação; vínculo iCal validado com reserva original e R$ 287,90 preservados, sem alterar cadastro de outra estadia.
- [x] Usar o envio FNRH existente; 228 testes aprovados, adulto/criança recebidos e relidos sem login, aviso ao vivo, telas móveis e check-in/ressincronização conferidos; localizador com datas divergentes e motivo Outros também validados. Dados temporários removidos, sem registros fictícios no governo.
- [x] Reconectar e testar GitHub API após a nova mudança de workspace informada em 24/11 às 19:29 UTC; consulta aceita.

- [x] Reabrir caixa fechado como gestor com motivo e fechamento anterior preservado.
- [x] Liberar correções auditadas de movimentações e nova apuração com totais atualizados.
- [x] Validar reabertura, correção e novo fechamento com sessão autenticada: lançamento 80 → 70, apurado 170, exclusão auditada e fechamento final 100; três fechamentos preservados, tela móvel conferida e dados temporários removidos.
- [x] Conectar GitHub API no workspace atual conforme novo pedido; chamada de teste aceita.

- [x] Preservar o líquido enviado pelo site e destacar descontos; 35 testes aprovados e reserva de R$ 287,90 recebida, aberta, editada e recarregada sem alteração do total; dados de teste removidos.
- [x] Conectar GitHub API no novo workspace, sem reutilizar referências anteriores.

- [x] Habilitar pagamento e check-in de pré-reservas do site em Hospedagem, preservando a reserva original.
- [x] Validar com sessão autenticada: sinal de 100, saldo de 170, quarto ocupado e bloqueio único preservado; 24 testes aprovados.

- [x] Adicionar tarifas com/sem café e modalidade padrão, persistir em tarifas_config e integrar ao cálculo único.
- [x] Testar modalidades no painel e nas APIs públicas: 66 testes, salvamento/releitura autenticados, totais 135/100 e modalidade padrão; tarifas originais 135/121,50 restauradas.

- [x] Adicionar controle centralizado de tarifas em Hospedagem e aplicar descontos/reajustes em % ou R$ no cálculo compartilhado.
- [x] Validar persistência e cálculo no painel e nas cotações públicas (sessão real; alterações temporárias restauradas; 53 testes).
- [x] Verificar conexão do código do site público: simulador já consulta /api/cotacao e seleciona os totais com/sem café; atualização por foco e a cada 60 segundos, sem assinatura Realtime pública.
- [ ] Disponibilizar as novas tarifas no site publicado — aguarda publicação do painel; alterar a modalidade inicial do outro projeto requer edição no projeto Site publico.

- [x] "Esqueci minha senha" na tela de login + página pública /reset-password
- [x] Mensagem amigável para e-mail já cadastrado no signup
- [x] Conectar GitHub API no novo workspace (pedido do usuário)
- [x] Backend acessível: sessão autenticada, leitura e salvamento de tarifas confirmados.
- [x] Publicar o projeto após as alterações
