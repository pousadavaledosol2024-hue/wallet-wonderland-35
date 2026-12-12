import { z } from "zod";
import { queryOptions } from "@tanstack/react-query";
import { getAdminConfig } from "@/lib/admin-config.functions";
import { decimalNumber, percentageKeys } from "@/lib/pricing";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const siteFields = [
  { title: "Identidade", fields: [["name", "Nome da pousada"], ["slogan", "Slogan"], ["description", "Descrição completa", "textarea"], ["logo_url", "URL da logomarca", "url"], ["cover_url", "URL da foto de capa", "url"]] },
  { title: "Contato", fields: [["email", "E-mail", "email"], ["phone", "Telefone"], ["whatsapp", "WhatsApp com DDI"], ["whatsapp_webhook", "Webhook WhatsApp (opcional - CallMeBot, n8n)", "url"], ["pix_type", "Tipo da chave PIX"], ["pix_key", "Chave PIX"]] },
  { title: "Localização e horários", fields: [["address", "Endereço"], ["latitude", "Latitude", "number"], ["longitude", "Longitude", "number"], ["checkin_time", "Horário de check-in", "time"], ["checkout_time", "Horário de check-out", "time"]] },
  { title: "Redes sociais e OTAs", fields: [["instagram", "Instagram", "url"], ["facebook", "Facebook", "url"], ["airbnb", "Airbnb", "url"], ["booking", "Booking.com", "url"], ["triplar", "TripLar", "url"]] },
  { title: "Tarifas e políticas", fields: [["holidays", "Feriados (AAAA-MM-DD, um por linha)", "textarea"], ["weekend_percent", "Acréscimo de fim de semana (%)", "number"], ["holiday_percent", "Acréscimo de feriado (%)", "number"], ["extra_adult_discount_type", "Desconto por adulto extra: unidade", "select"], ["extra_adult_discount", "Desconto por adulto extra (% ou R$)", "number"], ["child_rate", "Diária criança (%)", "number"], ["pet_small", "Pet pequeno (%)", "number"], ["pet_medium", "Pet médio (%)", "number"], ["pet_large", "Pet grande (%)", "number"], ["desconto_pix", "Desconto PIX no valor final (%)", "number"], ["desconto_promocional_tipo", "Desconto promocional: unidade", "select"], ["desconto_promocional", "Desconto promocional do anfitrião (% ou R$)", "number"], ["desconto_sem_cafe_tipo", "Desconto sem café: % ou R$", "select"], ["desconto_sem_cafe_valor", "Desconto para Hospedagem Sem Café da Manhã (% ou R$)", "number"], ["cancellation", "Política de cancelamento", "textarea"]] },
  { title: "Cupom / Recibo (PDV)", fields: [["cnpj", "CNPJ"], ["state_registration", "Inscrição estadual (IE)"], ["receipt_width", "Largura do papel da impressora", "select"], ["receipt_footer", "Mensagem ao cliente no rodapé do cupom", "textarea"]] },
] as const;
export const selectOptions: Record<string, [string, string][]> = {
  extra_adult_discount_type: [["percentual", "%"], ["valor", "R$ por adulto adicional / diária"]],
  desconto_promocional_tipo: [["percentual", "%"], ["valor", "R$ por estadia"]],
  desconto_sem_cafe_tipo: [["percentual", "% — percentual da estadia"], ["valor", "R$ — valor por diária"]],
  receipt_width: [["80", "80 mm"], ["58", "58 mm"]],
};
const allowedKeys = new Set<string>(siteFields.flatMap((s) => s.fields.map((f) => f[0])));
export const imageUrlSchema = z.string().trim().max(2000).url().refine((value) => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } }, "Use uma URL HTTPS de imagem válida.");
export const galleryUrlsSchema = z.array(imageUrlSchema).max(100);
export function readGalleryUrls(settings: Record<string, string>): string[] {
  try { const parsed = galleryUrlsSchema.safeParse(JSON.parse(settings["gallery_urls"] || "[]")); return parsed.success ? parsed.data : []; } catch { return []; }
}
export const fieldHelp: Record<string, string> = {
  whatsapp_webhook: "Recebe notificação no seu WhatsApp a cada pré-reserva.",
  whatsapp: "Informe o DDI e o DDD, usando somente números.",
  child_rate: "Percentual sobre a diária base de um adulto. Padrão: 65%.",
  pet_small: "Por pet, sobre a diária de 1 hóspede humano. Padrão: 20,7%.",
  pet_medium: "Por pet, sobre a diária de 1 hóspede humano. Padrão: 27,6%.",
  pet_large: "Por pet, sobre a diária de 1 hóspede humano. Padrão: 34,5%.",
  extra_adult_discount: "Desconto somente sobre os adultos adicionais.",
  desconto_pix: "Aplicado sobre o total final quando o pagamento é por PIX (padrão 3%).",
  desconto_promocional: "Promoção opcional sobre o total da hospedagem; deixe 0 para não aplicar.",
  weekend_percent: "Acréscimo nas noites de sexta-feira e sábado.",
  holiday_percent: "Acréscimo nas datas cadastradas. Não acumula com o fim de semana: aplica-se o maior percentual.",
  holidays: "Uma data por linha, no formato AAAA-MM-DD.",
  desconto_sem_cafe_tipo: "Percentual sobre a estadia ou valor fixo em reais por diária.",
  desconto_sem_cafe_valor: "Aplicado quando o hóspede reserva sem café da manhã. Use 0 para não oferecer desconto.",
  cnpj: "Impresso no cabeçalho do cupom. Aceita com ou sem pontuação.",
  state_registration: "Impresso no cabeçalho do cupom. Ex.: 123.456.789.000 ou ISENTO.",
  receipt_width: "Padrão do botão Imprimir Cupom; pode ser trocado na hora da impressão.",
  receipt_footer: "Ex.: “Favor acompanhar o pedido no painel!” ou “Agradecemos a preferência! Deus é Fiel!”.",
};
export const decimalKeys = new Set([...percentageKeys, "desconto_sem_cafe_valor"]);
export const settingsSchema = z.record(z.string().max(12000)).superRefine((values, ctx) => {
  for (const [key, value] of Object.entries(values)) {
    if (!allowedKeys.has(key)) ctx.addIssue({ code: "custom", message: "Campo inválido" });
    if (!value) continue;
    if (["logo_url", "cover_url", "instagram", "facebook", "airbnb", "booking", "triplar", "whatsapp_webhook"].includes(key)) { try { const url = new URL(value); if (url.protocol !== "https:" || url.username || url.password) throw Error(); } catch { ctx.addIssue({ code: "custom", message: "Use um endereço HTTPS válido." }); } }
    if (percentageKeys.has(key) || ["latitude", "longitude"].includes(key)) { const n = decimalNumber(value); const fixed = (key === "extra_adult_discount" && values["extra_adult_discount_type"] === "valor") || (key === "desconto_promocional" && values["desconto_promocional_tipo"] === "valor"); if (!Number.isFinite(n) || (key === "latitude" ? Math.abs(n) > 90 : key === "longitude" ? Math.abs(n) > 180 : n < 0 || n > (fixed ? 100000 : 100))) ctx.addIssue({ code: "custom", path: [key], message: "Valor numérico fora do limite." }); }
    if (["extra_adult_discount_type", "desconto_promocional_tipo"].includes(key) && !["percentual", "valor"].includes(value)) ctx.addIssue({ code: "custom", message: "Escolha % ou R$." });
    if (key === "desconto_sem_cafe_tipo" && !["percentual", "valor"].includes(value)) ctx.addIssue({ code: "custom", message: "Escolha % ou R$ para o desconto sem café." });
    if (key === "receipt_width" && !["80", "58"].includes(value)) ctx.addIssue({ code: "custom", message: "Escolha papel de 80 mm ou 58 mm." });
    if (key === "cnpj" && !/^\d{14}$/.test(value.replace(/[.\-/\s]/g, ""))) ctx.addIssue({ code: "custom", message: "CNPJ deve ter 14 números." });
    if (key === "state_registration" && !/^(ISENTO|[\d.\-/\s]{2,20})$/i.test(value.trim())) ctx.addIssue({ code: "custom", message: "Inscrição estadual inválida. Use números ou ISENTO." });
    if (key === "receipt_footer" && value.length > 300) ctx.addIssue({ code: "custom", message: "A mensagem do cupom deve ter até 300 caracteres." });
    if (key === "desconto_sem_cafe_valor") { const n = decimalNumber(value); const max = values["desconto_sem_cafe_tipo"] === "valor" ? 100000 : 100; if (!Number.isFinite(n) || n < 0 || n > max) ctx.addIssue({ code: "custom", message: max === 100 ? "Desconto sem café deve ficar entre 0 e 100%." : "Desconto sem café inválido." }); }
    if (key === "email" && !z.string().email().safeParse(value).success) ctx.addIssue({ code: "custom", message: "E-mail inválido." });
    if (key === "whatsapp" && !/^\+?\d{10,15}$/.test(value)) ctx.addIssue({ code: "custom", message: "WhatsApp deve conter DDI e somente números." });
    if (key === "holidays" && value.split("\n").some((d) => d.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(d.trim()))) ctx.addIssue({ code: "custom", message: "Informe feriados no formato AAAA-MM-DD." });
  }
}).transform((values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, decimalKeys.has(key) && value.trim() ? String(decimalNumber(value)) : value])));
export const configOptions = queryOptions({ queryKey: ["admin-config"], queryFn: () => getAdminConfig(), staleTime: 0, refetchInterval: 15000 });
export function useConfigRefresh() {
  const qc = useQueryClient();
  useEffect(() => {
    const refresh = () => { void qc.invalidateQueries({ queryKey: configOptions.queryKey }); };
    const channel = supabase.channel(`tariffs-${crypto.randomUUID()}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "site_settings" }, refresh).subscribe();
    window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("focus", refresh); void supabase.removeChannel(channel); };
  }, [qc]);
}
export const tags = ["nome", "quarto", "checkin", "checkout", "valor", "chave_pix", "pix_copia_cola", "checkin_time", "checkout_time", "endereco", "whatsapp", "cardapio_url", "link_avaliacao", "voce_e_familia"];
export const defaultTemplates = [
  { title: "Boas-vindas + cardápio", message: "Olá, {nome}! Seja muito bem-vindo(a) à Pousada Vale do Sol! ☀️\n\nSua reserva está confirmada: {quarto}, de {checkin} a {checkout}.\n\nPara que sua hospedagem seja a mais confortável, agradável e tranquila possível, preparamos este guia rápido com informações importantes e algumas regras da nossa pousada:\n\n🕒 Horários de Check-in e Check-out\n\nCheck-in: a partir das {checkin_time}. Check-out: até as {checkout_time}.\n\n🍽️ Gastronomia e Cozinha\n\nNossa cozinha conta com um menu disponível para suas refeições. Horário de funcionamento: das 19h às 22h. Veja o cardápio aqui: {cardapio_url}\n\n📜 Regras de Convivência e Acomodações\n\nLei do Silêncio: para garantir o descanso de todos, solicitamos silêncio entre 22h e 8h.\n\nFumo: é estritamente proibido fumar no interior dos apartamentos.\n\nUso do Banheiro: pedimos a gentileza de não jogar objetos ou papel no vaso sanitário, para evitar entupimentos.\n\nUso Consciente de Energia: ao se ausentar do apartamento, lembre-se de desligar as lâmpadas e equipamentos elétricos, como o ar-condicionado.\n\n🐾 Pets e Responsabilidade\n\nPet Friendly: seu bichinho de estimação é muito bem-vindo por aqui! 🐶🐱\n\nDanos e Avarias: lembramos que quaisquer danos causados à pousada ou aos apartamentos — seja pelo hóspede ou pelo seu pet — deverão ser devidamente ressarcidos.\n\nDesejamos a você uma excelente estadia e ótimos momentos de descanso! 💙\n\nSe precisar de algo, nossa equipe está à disposição." },
  { title: "Confirmação de pagamento", message: "Olá, {nome}! Passando para confirmar que recebemos o seu pagamento de {valor}. ✅\n\nEstá tudo certo com a sua reserva na Pousada Vale do Sol, de {checkin} a {checkout}.\n\nObrigado pela confiança, e até breve!" },
  { title: "Confirmação com PIX", message: "Olá, {nome}! Sua reserva no {quarto}, de {checkin} a {checkout}, está confirmada. Valor: {valor}. Chave PIX: {chave_pix}. Até breve!" },
  { title: "Confirmação da reserva", message: "Olá, {nome}! Sua hospedagem está confirmada. 🌿\n\n{quarto}, de {checkin} a {checkout} — check-in a partir das {checkin_time} e check-out até as {checkout_time}.\n\nEm breve você recebe por aqui as instruções de chegada. Qualquer dúvida, chama a gente: (13) 99199-9253.\n\nObrigado por escolher a Pousada Vale do Sol!" },
  { title: "Instruções de chegada", message: "Olá, {nome}! Amanhã é o dia! 🌿\n\nAlgumas informações para a sua chegada:\n• Check-in a partir das {checkin_time}, na Rodovia Régis Bittencourt, km 464, sentido norte, Bairro Conchal, Pariquera-Açu/SP.\n• Check-out até as {checkout_time}.\n• Seu quarto é a {quarto}.\n\nSe precisar de qualquer coisa no caminho, chama aqui no WhatsApp: (13) 99199-9253.\n\nBoa viagem, e até amanhã!" },
  { title: "Check-in (boas-vindas)", message: "{nome}, seja bem-vindo(a) de verdade! 🌿\n\nSeu check-in está feito e a {quarto} já é sua até {checkout}.\n\nAproveite a pousada e a mata ao redor. Se precisar de qualquer coisa, é só chamar por aqui.\n\nBoa estadia!" },
  { title: "Verificação de satisfação", message: "Olá, {nome}! Tudo bem por aí? 🌿\n\nPassando para saber se está tudo certo com a sua estadia na {quarto}.\n\nSe estiver faltando alguma coisa ou tiver qualquer sugestão, me conta aqui que a gente resolve na hora.\n\nAproveite o resto do dia!" },
  { title: "Lembrete de check-out", message: "Bom dia, {nome}! ☀️\n\nHoje é o dia do check-out, até as {checkout_time}. É só deixar a chave na recepção.\n\nFoi um prazer receber você aqui na Pousada Vale do Sol!" },
  { title: "Agradecimento e avaliação", message: "{nome}, muito obrigado pela sua estadia! 🌿\n\nFoi um prazer receber {voce_e_familia} aqui na Pousada Vale do Sol.\n\nSe puder, deixa sua avaliação para a gente no Google — ela ajuda muito outros hóspedes a encontrarem a pousada: {link_avaliacao}\n\nVolte sempre! As portas estão abertas." },
  { title: "Aniversário", message: "Parabéns, {nome}! 🎉\n\nA equipe da Pousada Vale do Sol deseja um feliz aniversário, com muita saúde e bons momentos.\n\nQue tal comemorar aqui com a gente? A mata, o café da manhã e a tranquilidade do Vale do Sol estão te esperando.\n\nUm abraço!" },
  { title: "Oferta de retorno", message: "Olá, {nome}! Que tal voltar à Pousada Vale do Sol? Consulte nossas datas e condições para reserva direta: {whatsapp}." },
];
export function renderTemplate(message: string, values: Record<string, string>) { return message.replace(/\{([^{}]+)\}/g, (match, key: string) => values[key] || match); }