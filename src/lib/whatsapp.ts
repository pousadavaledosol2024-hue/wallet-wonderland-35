import { displayGuestName, formatDate, isUnnamedChannelStay, money, stayHours, type Reservation } from "./management";
import { renderTemplate } from "./admin-config";
import { maskPhone } from "./guests";

/**
 * WhatsApp Etapa A (1 clique via wa.me): funções puras sobre os dados já
 * carregados por `managementOptions`. Nada aqui envia mensagem: o envio
 * abre o wa.me no navegador do operador e o registro vai para
 * `whatsapp_outbox` (ver `whatsapp.functions.ts`).
 *
 * Textos aprovados pelo usuário em 10/12/2026
 * (`~/workspace/gestao-whatsapp/templates-whatsapp.md`), convertidos para
 * as tags `{...}` do `renderTemplate`. Regra do café: quem contratou a
 * hospedagem sem café da manhã NUNCA recebe menção a café — por isso
 * boas-vindas, check-in e check-out têm duas versões, escolhidas por
 * `reservation.breakfast`. O texto de boas-vindas é o guia completo enviado
 * pelo usuário em 10/12/2026, com a confirmação da reserva no início e o
 * link do cardápio na seção de Gastronomia.
 */

/** Cardápio público da pousada (confirmado no plano de automação). */
export const WHATSAPP_MENU_URL = "https://admin.pousadavaledosol2024.com.br/cardapio";
/**
 * Avaliação no Google — ficha oficial da pousada no Google Maps
 * (verificada em 11/12/2026: nota 5,0, 20 avaliações). O link antigo
 * `search.google.com/local/writereview?placeid=3412039948983356` estava
 * quebrado (aquele número não é o Place ID do Google); a ficha é onde o
 * hóspede lê as avaliações e toca em "Avaliar".
 */
export const WHATSAPP_REVIEW_URL =
  "https://www.google.com/maps/place/POUSADA+VALE+DO+SOL+-+Rod.+R%C3%A9gis+Bittencourt,+SN+-+KM+464,+Pariquera-A%C3%A7u+-+SP,+11930-000/@-24.642213,-47.9130368,17z/data=!4m6!3m5!1s0x94dacf6f2730a1fb:0x3cb08d15c133914c!8m2!3d-24.642213!4d-47.9130368!16s%2Fg%2F11lm_g_x9r";

export const WHATSAPP_MOMENTS = [
  "boas_vindas",
  "pagamento",
  "instrucoes",
  "checkin",
  "satisfacao",
  "checkout",
  "agradecimento",
  "aniversario",
  "confirmacao",
] as const;
export type WhatsAppMoment = (typeof WHATSAPP_MOMENTS)[number];

export const WHATSAPP_MOMENT_TITLES: Record<WhatsAppMoment, string> = {
  boas_vindas: "Boas-vindas + cardápio",
  pagamento: "Confirmação de pagamento",
  instrucoes: "Instruções de chegada",
  checkin: "Check-in (boas-vindas)",
  satisfacao: "Verificação de satisfação",
  checkout: "Check-out",
  agradecimento: "Agradecimento e avaliação",
  aniversario: "Aniversário",
  confirmacao: "Confirmação da reserva",
};

/**
 * Textos dos 9 momentos. `{nome}` é o primeiro nome do hóspede;
 * `{checkin_time}`/`{checkout_time}` já vêm formatados como "14h"/"11h".
 * Boas-vindas, check-in e check-out têm variante sem café (sem nenhuma
 * menção a café).
 */
const MOMENT_TEXTS: Record<WhatsAppMoment, string> = {
  boas_vindas:
    "Olá, {nome}! Seja muito bem-vindo(a) à Pousada Vale do Sol! ☀️\n\nSua reserva está confirmada: {quarto}, de {checkin} a {checkout}.\n\nPara que sua hospedagem seja a mais confortável, agradável e tranquila possível, preparamos este guia rápido com informações importantes e algumas regras da nossa pousada:\n\n🕒 Horários de Check-in e Check-out\n\nCheck-in: a partir das {checkin_time}. Check-out: até as {checkout_time}.\n\n☕ Café da manhã: aproveite esse momento para começar o dia com energia! ☀️\n\n🍽️ Gastronomia e Cozinha\n\nNossa cozinha conta com um menu disponível para suas refeições. Horário de funcionamento: das 19h às 22h. Veja o cardápio aqui: {cardapio_url}\n\n📜 Regras de Convivência e Acomodações\n\nLei do Silêncio: para garantir o descanso de todos, solicitamos silêncio entre 22h e 8h.\n\nFumo: é estritamente proibido fumar no interior dos apartamentos.\n\nUso do Banheiro: pedimos a gentileza de não jogar objetos ou papel no vaso sanitário, para evitar entupimentos.\n\nUso Consciente de Energia: ao se ausentar do apartamento, lembre-se de desligar as lâmpadas e equipamentos elétricos, como o ar-condicionado.\n\n🐾 Pets e Responsabilidade\n\nPet Friendly: seu bichinho de estimação é muito bem-vindo por aqui! 🐶🐱\n\nDanos e Avarias: lembramos que quaisquer danos causados à pousada ou aos apartamentos — seja pelo hóspede ou pelo seu pet — deverão ser devidamente ressarcidos.\n\nDesejamos a você uma excelente estadia e ótimos momentos de descanso! 💙\n\nSe precisar de algo, nossa equipe está à disposição.",
  pagamento:
    "Olá, {nome}! Passando para confirmar que recebemos o seu pagamento de {valor}. ✅\n\nEstá tudo certo com a sua reserva na Pousada Vale do Sol, de {checkin} a {checkout}.\n\nObrigado pela confiança, e até breve!",
  instrucoes:
    "Olá, {nome}! Amanhã é o dia! 🌿\n\nAlgumas informações para a sua chegada:\n• Check-in a partir das {checkin_time}, na Rodovia Régis Bittencourt, km 464, sentido norte, Bairro Conchal, Pariquera-Açu/SP.\n• Check-out até as {checkout_time}.\n• Seu quarto é a {quarto}.\n\nSe precisar de qualquer coisa no caminho, chama aqui no WhatsApp: (13) 99199-9253.\n\nBoa viagem, e até amanhã!",
  checkin:
    "{nome}, seja bem-vindo(a) de verdade! 🌿\n\nSeu check-in está feito e a {quarto} já é sua até {checkout}.\n\nAproveite a pousada, o café da manhã e a mata ao redor. Se precisar de qualquer coisa, é só chamar por aqui.\n\nBoa estadia!",
  satisfacao:
    "Olá, {nome}! Tudo bem por aí? 🌿\n\nPassando para saber se está tudo certo com a sua estadia na {quarto}.\n\nSe estiver faltando alguma coisa ou tiver qualquer sugestão, me conta aqui que a gente resolve na hora.\n\nAproveite o resto do dia!",
  checkout:
    "Bom dia, {nome}! ☀️\n\nHoje é o dia do check-out, até as {checkout_time}. É só deixar a chave na recepção.\n\nSe quiser tomar o café da manhã antes de ir, ele é servido pela manhã.\n\nFoi um prazer receber você aqui na Pousada Vale do Sol!",
  agradecimento:
    "{nome}, muito obrigado pela sua estadia! 🌿\n\nFoi um prazer receber você e sua família aqui na Pousada Vale do Sol.\n\nSe puder, deixa sua avaliação para a gente no Google — ela ajuda muito outros hóspedes a encontrarem a pousada: {link_avaliacao}\n\nVolte sempre! As portas estão abertas.",
  aniversario:
    "Parabéns, {nome}! 🎉\n\nA equipe da Pousada Vale do Sol deseja um feliz aniversário, com muita saúde e bons momentos.\n\nQue tal comemorar aqui com a gente? A mata, o café da manhã e a tranquilidade do Vale do Sol estão te esperando.\n\nUm abraço!",
  confirmacao:
    "Olá, {nome}! Sua hospedagem está confirmada. 🌿\n\n{quarto}, de {checkin} a {checkout} — check-in a partir das {checkin_time} e check-out até as {checkout_time}.\n\nEm breve você recebe por aqui as instruções de chegada. Qualquer dúvida, chama a gente: (13) 99199-9253.\n\nObrigado por escolher a Pousada Vale do Sol!",
};

/** Variante sem nenhuma menção a café, para reservas sem café da manhã. */
const NO_BREAKFAST_VARIANTS: Partial<Record<WhatsAppMoment, string>> = {
  boas_vindas:
    "Olá, {nome}! Seja muito bem-vindo(a) à Pousada Vale do Sol! ☀️\n\nSua reserva está confirmada: {quarto}, de {checkin} a {checkout}.\n\nPara que sua hospedagem seja a mais confortável, agradável e tranquila possível, preparamos este guia rápido com informações importantes e algumas regras da nossa pousada:\n\n🕒 Horários de Check-in e Check-out\n\nCheck-in: a partir das {checkin_time}. Check-out: até as {checkout_time}.\n\n🍽️ Gastronomia e Cozinha\n\nNossa cozinha conta com um menu disponível para suas refeições. Horário de funcionamento: das 19h às 22h. Veja o cardápio aqui: {cardapio_url}\n\n📜 Regras de Convivência e Acomodações\n\nLei do Silêncio: para garantir o descanso de todos, solicitamos silêncio entre 22h e 8h.\n\nFumo: é estritamente proibido fumar no interior dos apartamentos.\n\nUso do Banheiro: pedimos a gentileza de não jogar objetos ou papel no vaso sanitário, para evitar entupimentos.\n\nUso Consciente de Energia: ao se ausentar do apartamento, lembre-se de desligar as lâmpadas e equipamentos elétricos, como o ar-condicionado.\n\n🐾 Pets e Responsabilidade\n\nPet Friendly: seu bichinho de estimação é muito bem-vindo por aqui! 🐶🐱\n\nDanos e Avarias: lembramos que quaisquer danos causados à pousada ou aos apartamentos — seja pelo hóspede ou pelo seu pet — deverão ser devidamente ressarcidos.\n\nDesejamos a você uma excelente estadia e ótimos momentos de descanso! 💙\n\nSe precisar de algo, nossa equipe está à disposição.",
  checkin:
    "{nome}, seja bem-vindo(a) de verdade! 🌿\n\nSeu check-in está feito e a {quarto} já é sua até {checkout}.\n\nAproveite a pousada e a mata ao redor. Se precisar de qualquer coisa, é só chamar por aqui.\n\nBoa estadia!",
  checkout:
    "Bom dia, {nome}! ☀️\n\nHoje é o dia do check-out, até as {checkout_time}. É só deixar a chave na recepção.\n\nFoi um prazer receber você aqui na Pousada Vale do Sol!",
};

/** "14:00" → "14h"; "14:30" → "14h30"; inválido → "" (o chamador aplica o padrão). */
export function formatHourForMessage(value: string | null | undefined): string {
  const t = (value ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})/.exec(t);
  if (!match) return "";
  const minutes = match[2] === "00" ? "" : match[2];
  return `${Number(match[1])}h${minutes}`;
}

/** Primeiro nome para o `{nome}`; estadia sem nome informado vira "hóspede" (não inventa nome). */
export function whatsappFirstName(r: Pick<Reservation, "guest_name" | "guest_id" | "import_feed_id" | "source" | "status">): string {
  if (isUnnamedChannelStay(r)) return "hóspede";
  return displayGuestName(r).trim().split(/\s+/)[0] ?? "hóspede";
}

/** Valores das tags a partir da reserva, do quarto e das configurações (fonte única: o painel). */
export function buildWhatsAppValues(
  r: Reservation,
  roomName: string,
  settings: Record<string, string> | null | undefined,
): Record<string, string> {
  const hours = stayHours(settings);
  return {
    nome: whatsappFirstName(r),
    quarto: roomName,
    checkin: formatDate(r.check_in),
    checkout: formatDate(r.check_out),
    valor: money.format(r.total_amount),
    chave_pix: settings?.["pix_key"] ?? "",
    pix_copia_cola: "",
    checkin_time: formatHourForMessage(hours.checkin) || "14h",
    checkout_time: formatHourForMessage(hours.checkout) || "11h",
    endereco: settings?.["address"] ?? "",
    whatsapp: settings?.["whatsapp"] ?? "",
    cardapio_url: WHATSAPP_MENU_URL,
    link_avaliacao: WHATSAPP_REVIEW_URL,
  };
}

/** Texto do momento para a reserva, com a variante certa de café; `key` é o que vai para o outbox. */
export function whatsappMomentTemplate(
  moment: WhatsAppMoment,
  r: Pick<Reservation, "breakfast">,
): { key: string; title: string; text: string } {
  const withBreakfast = r.breakfast === true;
  if (!withBreakfast && NO_BREAKFAST_VARIANTS[moment]) {
    return {
      key: `${moment}_sem_cafe`,
      title: `${WHATSAPP_MOMENT_TITLES[moment]} (sem café)`,
      text: NO_BREAKFAST_VARIANTS[moment] as string,
    };
  }
  return {
    key: withBreakfast && (moment === "boas_vindas" || moment === "checkin" || moment === "checkout") ? `${moment}_com_cafe` : moment,
    title: WHATSAPP_MOMENT_TITLES[moment],
    text: MOMENT_TEXTS[moment],
  };
}

/** Mensagem final do momento, com todos os dados da reserva — nada para digitar. */
export function renderWhatsAppMessage(
  moment: WhatsAppMoment,
  r: Reservation,
  roomName: string,
  settings: Record<string, string> | null | undefined,
): { key: string; title: string; text: string } {
  const template = whatsappMomentTemplate(moment, r);
  return { ...template, text: renderTemplate(template.text, buildWhatsAppValues(r, roomName, settings)) };
}

/** Chave de idempotência do outbox: mesmo momento, mesma reserva, uma só linha ativa. */
export function whatsappOutboxKey(reservationId: string, moment: WhatsAppMoment): string {
  return `${reservationId}:${moment}`;
}

/** Telefone válido para wa.me: 10 a 15 dígitos após limpar a formatação. */
export function isValidWhatsAppPhone(phone: string | null | undefined): boolean {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export type WhatsAppStay = Pick<
  Reservation,
  "id" | "guest_name" | "guest_id" | "import_feed_id" | "source" | "status" | "check_in" | "check_out" | "guest_phone" | "breakfast"
>;

/**
 * Estadias que podem receber mensagem: pré-reserva/confirmada/hospedada com
 * saída hoje ou no futuro, mais finalizada com saída hoje (para o
 * agradecimento do dia do check-out). Bloqueio e cancelada nunca entram.
 */
export function selectableWhatsAppStays<T extends WhatsAppStay>(reservations: T[], today: string): T[] {
  return reservations
    .filter((r) => {
      if (r.status === "bloqueio" || r.status === "cancelada") return false;
      if (!["pre_reserva", "confirmada", "hospedado", "finalizada"].includes(r.status)) return false;
      return r.check_out >= today;
    })
    .sort((a, b) => a.check_in.localeCompare(b.check_in) || a.guest_name.localeCompare(b.guest_name));
}

/** Telefone mascarado para o histórico (LGPD); o link wa.me usa o número completo, nunca exibido. */
export const maskOutboxPhone = maskPhone;
