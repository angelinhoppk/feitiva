import { SITE } from '../site-config.js';

const labels = new Map(Object.entries({
  solicitado: 'Solicitado',
  orcado: 'Orçado',
  confirmado: 'Confirmado',
  em_producao: 'Em produção',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
}));
const formatDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' });
const form = document.querySelector('#consulta');
const code = document.querySelector('#codigo');
const secret = document.querySelector('#chave');
const button = document.querySelector('#consultar');
const result = document.querySelector('#resultado');
const unavailable = 'O acompanhamento está indisponível no momento. Tente novamente mais tarde.';
let pending = false;

if (SITE.SUPABASE_URL && SITE.SUPABASE_ANON_KEY) {
  code.disabled = secret.disabled = button.disabled = false;
} else {
  result.textContent = unavailable;
}

form.addEventListener('input', ({ target }) => {
  target.removeAttribute('aria-invalid');
  result.textContent = '';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (pending || button.disabled) return;

  const orderCode = code.value.trim().toUpperCase();
  const token = secret.value.trim();
  const missing = [code, secret].filter((input) => !input.value.trim());
  if (missing.length) {
    missing.forEach((input) => input.setAttribute('aria-invalid', 'true'));
    result.textContent = 'Preencha o código do pedido e a chave de acompanhamento.';
    missing[0].focus();
    return;
  }

  pending = true;
  code.readOnly = secret.readOnly = true;
  button.setAttribute('aria-disabled', 'true');
  result.textContent = 'Consultando pedido…';
  try {
    const url = SITE.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/order_status_public';
    const response = await fetch(url, {
      method: 'POST',
      headers: { apikey: SITE.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: orderCode, token }),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error();
    const order = await response.json();
    if (order === null) {
      result.textContent = 'Código ou chave de acompanhamento inválidos. Confira os dados e tente novamente.';
      code.setAttribute('aria-invalid', 'true');
      secret.setAttribute('aria-invalid', 'true');
      return;
    }

    const status = labels.get(order.status);
    if (!status || typeof order.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(order.date)) throw new Error();
    const date = formatDate.format(new Date(order.date));
    const statusLine = document.createElement('p');
    statusLine.textContent = 'Status do pedido: ' + status;
    const dateLine = document.createElement('p');
    dateLine.textContent = 'Data prevista: ' + date;
    result.replaceChildren(statusLine, dateLine);
    secret.value = '';
  } catch {
    result.textContent = 'Não foi possível consultar o pedido. Tente novamente em instantes.';
  } finally {
    pending = false;
    code.readOnly = secret.readOnly = false;
    button.removeAttribute('aria-disabled');
  }
});
