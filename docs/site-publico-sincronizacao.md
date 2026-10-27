# Sincronização do Site público com o painel Gestão

O painel (admin.pousadavaledosol2024.com.br) é a única fonte de dados. Os dois projetos têm bancos separados; o site **não** deve copiar dados nem usar chaves privadas do painel. Toda leitura e gravação do site passa pelas rotas `/api` do painel (sem cache, `Cache-Control: no-store`). Contratos completos em `docs/public-site-api.md`.

## Já ligado no site (verificado no código do Site público)
- Configurações, galeria e suítes: `GET /api/configuracoes`, `/api/galeria`, `/api/acomodacoes`.
- Calendário: `GET /api/public/availability`.
- Pré-reservas: `POST /api/reservas`.

## Ainda gravado no banco próprio do site (precisa trocar)
| Função no site | Hoje | Trocar por |
|---|---|---|
| Pedido da lanchonete | RPC `submit_snack_order` + `menu_items` locais | `GET /api/cardapio` e `POST /api/cardapio` com `registrar: true` |
| Cadastro de empresa + colaboradores | RPC `submit_partner_registration` | `POST /api/empresas` |
| Ficha de colaborador por link | RPCs `partner_invite_info` / `submit_partner_employees` | `GET` e `POST /api/empresa/{token}` (token gerado em Empresas Parceiras no painel) |
| Comprovante PIX | não enviado | `POST /api/cotacao` → `upload_token`; `POST /api/uploads`; enviar `comprovante_url` em `/api/reservas` |
| Preço exibido | motor local `pricing.ts` | `POST /api/cotacao` (total oficial do painel) |
| Atualização do conteúdo | carregado uma vez ao abrir | recarregar a cada 60 s e ao voltar à aba |

## Texto para colar no chat do projeto "Site publico"

```
O painel Gestão (https://admin.pousadavaledosol2024.com.br) é a única fonte de dados. Ajuste o site para:
1. Lanchonete: carregar o cardápio de GET /api/cardapio e enviar pedidos com POST /api/cardapio { nome, quarto_id?, local?, itens:[{id, quantidade}], observacoes?, registrar:true }. Remover o uso de submit_snack_order/menu_items locais.
2. Empresas parceiras: o formulário /cadastro-empresa envia POST /api/empresas { razao_social, nome_fantasia, cnpj, inscricao_estadual, contato, email, telefone, endereco, colaboradores:[{nome, tipo_documento, documento, data_nascimento, nacionalidade, endereco, telefone, email}] }. O link por empresa usa GET/POST /api/empresa/{token} com o token gerado no painel. Remover as RPCs locais de parceiros.
3. Preço: mostrar o total retornado por POST /api/cotacao (o motor local pode ficar só como prévia enquanto a resposta chega).
4. Comprovante PIX: depois da cotação disponível, enviar o arquivo em POST /api/uploads (multipart: upload_token, file) e mandar a url recebida como comprovante_url no POST /api/reservas.
5. Conteúdo: recarregar configurações, galeria, suítes e calendário a cada 60 segundos e quando a aba voltar ao foco, sem cache.
6. Desativar /admin/local e as telas de administração locais; a gestão é feita só no painel.
Todas as chamadas por funções de servidor (como gestao.functions.ts). Leia os erros no campo "erro".
```
