import { withCatalog } from './site';
import { escapeHtml } from '../lib/format';

const host = document.querySelector<HTMLElement>('[data-faq]')!;
/** policy text from the database; [BRACKET] placeholders are stripped, empty text is omitted */
const policy = (t?: string) => escapeHtml((t ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim());
const para = (t: string) => (t ? `<p>${t}</p>` : '');
withCatalog(host, (c) => {
  const s = c.studio, p = s.policies ?? {};
  const items: [string, string][] = [
    ['Como me preparo para o atendimento?', para(policy(p.prep))],
    ['E se eu me atrasar?', para(policy(p.lateness))],
    ['Posso cancelar?', `<p>Pelo link privado do agendamento, até ${s.cancel_window_h} h antes do horário. Depois disso, fale com o estúdio pelo WhatsApp.</p>${para(policy(p.cancel))}`],
    ['Posso remarcar?', `<p>Pelo mesmo link, até ${s.reschedule_window_h} h antes do horário.</p>${para(policy(p.reschedule))}`],
    ['Preciso pagar ou deixar um sinal para agendar?', `<p>Não. Nenhum pagamento é cobrado pelo site.</p>${para(policy(p.deposit))}`],
    ['Preciso criar conta?', '<p>Não. Você informa nome e WhatsApp e recebe um link privado para gerenciar o agendamento. Guarde esse link.</p>'],
    ['O que significa “a partir de”?', '<p>Em alongamentos, manutenção e nail art completa, o valor final depende do trabalho e é combinado no atendimento. A confirmação mostra “Valor a partir de”.</p>'],
    ['Agendamento “confirmado” ou “solicitação recebida”?', s.approval_mode === 'manual' ? '<p>O estúdio confirma cada pedido. Até lá o status é “Solicitação recebida”.</p>' : '<p>O horário é confirmado na hora. Se o estúdio passar a aprovar cada pedido, o status será “Solicitação recebida” até a confirmação.</p>'],
  ];
  host.innerHTML = items.filter(([, a]) => a).map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${escapeHtml(q)}</summary><div class="answer prose">${a}</div></details>`).join('');
});
