export const orderMessages = {
  orcamento: 'Novo orçamento',
  confirmacao: 'Confirmação',
  pagamento: 'Lembrete de pagamento',
  producao: 'Atualização de produção',
  pronto: 'Encomenda pronta',
  entrega: 'Atualização de entrega',
  retirada: 'Lembrete de retirada',
  rastreio: 'Instruções de acompanhamento',
  cancelamento: 'Cancelamento',
};

export function brazilianWhatsApp(phone) {
  if (!/^[+\d().\s-]+$/.test(phone ?? '')) return null;
  const digits = phone.replace(/\D/g, '');
  if (/^55[1-9]\d{9,10}$/.test(digits)) return digits;
  return /^[1-9]\d{9,10}$/.test(digits) ? '55' + digits : null;
}

export function orderMessage(type, { code, date, quote }) {
  const messages = {
    orcamento: quote == null ? '' : `O orçamento da encomenda ${code} é de ${quote}. Podemos confirmar com você?`,
    confirmacao: `A encomenda ${code} foi confirmada para ${date}.`,
    pagamento: `Gostaríamos de combinar o pagamento da encomenda ${code}. Se você já pagou, fale com a gente para conferirmos.`,
    producao: `A encomenda ${code} está em produção.`,
    pronto: `A encomenda ${code} está pronta. Fale com a gente para combinar o recebimento.`,
    entrega: `Estamos organizando a entrega da encomenda ${code}, prevista para ${date}.`,
    retirada: `Lembramos que a retirada da encomenda ${code} está prevista para ${date}.`,
    rastreio: `Na página Acompanhar pedido da Maison Rosé, informe o código ${code} e a chave que você recebeu ao fazer o pedido.`,
    cancelamento: `A encomenda ${code} foi cancelada. Fale com a gente se tiver dúvidas.`,
  };
  return Object.hasOwn(messages, type) ? messages[type] : '';
}

export function whatsappLink(phone, message) {
  const recipient = brazilianWhatsApp(phone);
  return recipient && message ? `https://wa.me/${recipient}?${new URLSearchParams({ text: message })}` : null;
}
