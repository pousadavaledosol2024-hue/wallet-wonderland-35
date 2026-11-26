# Pré-check-in FNRH por link para parceiros externos

## Hospedagem

- **Copiar Link FNRH (Booking / Airbnb / Externos)** gera o link da conta. **Compartilhar FNRH** permite abrir o formulário ou enviar uma mensagem pronta no WhatsApp.
- O link não exige login. Ele permite enviar fichas novas, mas não consultar reservas ou cadastros existentes.
- Uma acomodação livre gera uma pré-reserva no mesmo cadastro operacional, sem inventar o valor cobrado pela OTA. O valor aparece como **a conferir**.
- Coincidências por período/nome/localizador e quartos ocupados entram em **FNRH de parceiros — conferir vínculo**. A equipe confere as fichas e confirma o vínculo ou escolhe outra acomodação livre. Nenhum segundo bloqueio é criado quando o vínculo usa a reserva existente.
- O localizador conhecido é reconhecido mesmo com datas ou suíte divergentes; a conferência destaca a diferença e mantém o período original ao confirmar. Nomes com e sem acentos também são reconhecidos.
- Quando a suíte não é informada, a recepção faz a atribuição. Datas, preço, pagamentos e identificadores iCal da reserva existente são preservados.

## Fichas e validações

- Booking.com, Airbnb, Tripadvisor, Expedia, Vrbo, Decolar e Outros; Outros exige o nome do parceiro.
- Localizador opcional, período, quantidade de hóspedes e café da manhã.
- Uma ficha por hóspede: titular adulto e acompanhantes adultos/crianças. Menores podem não possuir documento próprio e são vinculados ao responsável no envio oficial.
- CPF com dígitos verificadores ou passaporte, nascimento, nacionalidade, RG/órgão para adultos brasileiros, contato e endereço completo.
- Consulta CEP preenche endereço e resolve o código IBGE no servidor. Respostas atrasadas não apagam telefone, número e outros campos preenchidos enquanto a consulta estava em andamento.
- Motivo e transporte usam os domínios oficiais. A opção Outros guarda a descrição e exige uma categoria oficial correspondente; não envia um código inventado.
- Última procedência e próximo destino são guardados individualmente e exibidos à recepção. O contrato oficial v2.4.2 de `POST /hospedagem/registrar` **não define campos para estes dois destinos**, então eles não são enviados como parâmetros desconhecidos.

## Transmissão oficial

- Usa o mesmo serviço de check-in/reenvio, as mesmas credenciais protegidas e o adaptador oficial v2.4.2 das reservas diretas.
- A transmissão automática ocorre no check-in. Vincular fichas a uma reserva já hospedada também aciona o envio. O formulário público nunca transmite diretamente nem expõe credenciais.
- O hóspede escolhe a origem: Reserva Direta — Balcão, Reserva Direta — Site ou Parceiro Externo / OTA (canal e código só nesta última). Reservas diretas são enviadas como `MEIOHOSPEDAGEM` sem código.
- Para OTA: origem oficial `OTA`, localizador em `numero_reserva_ota`, motivo em código textual oficial e endereço com IBGE. Fichas individuais são lidas dos vínculos da reserva.
- O painel distingue **FNRH Preenchida** (recebimento local) de **Enviado com Sucesso** (recibo retornado pelo governo). Falhas permanecem na reserva com opção de reenvio após o check-in e não bloqueiam a entrada.
- O serviço não fabrica protocolo quando a resposta não contém recibo. Testes com dados fictícios não devem gerar registros no governo.

## Segurança e consistência

- Links por conta e comprovante de envio aleatório para releitura do próprio formulário; nenhum resultado de correspondência é devolvido ao hóspede.
- Recebimento/vínculo são transações com travas de quarto e disponibilidade compartilhada. Repetir o mesmo envio é idempotente.
- Fichas recebidas usam snapshots por reserva, sem alterar dados de outros hóspedes ou estadias. A confirmação pela equipe é necessária para modificar uma reserva que já existia.
- Notificações privadas por conta transportam somente um aviso, nunca os documentos ou endereços dos hóspedes.
- Ressincronizações iCal preservam check-ins e estadias finalizadas.

Manual: https://www.gov.br/turismo/pt-br/acesso-a-informacao/acoes-e-programas/programas-projetos-acoes-obras-e-atividades/ficha-nacional-de-registro-de-hospedes/modulo-meio-de-hospedagem/meios-de-hospedagem-com-pms/documentacao-api-v2-4-2.pdf/@@display-file/file