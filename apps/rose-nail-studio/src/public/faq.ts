import { withCatalog } from './site';
import { escapeHtml } from '../lib/format';

const host = document.querySelector<HTMLElement>('[data-faq]')!;
/** policy text from the database; text in [BRACKETS] is a placeholder the owner still has to approve */
const policy = (t?: string) => (t ? escapeHtml(t).replace(/\[([^\]]+)\]/g, '<span class="ph">[$1]</span>') : '<span class="ph">[A DEFINIR PELA DONA]</span>');
withCatalog(host, (c) => {
  const s = c.studio, p = s.policies ?? {};
  const items: [string, string][] = [
    ['Como me preparo para o atendimento?', policy(p.prep)],
    ['E se eu me atrasar?', policy(p.lateness)],
    ['Posso cancelar?', `<p>Pelo link privado do agendamento, até ${s.cancel_window_h} h antes do horário. Depois disso, fale com o estúdio pelo WhatsApp.</p><p>${policy(p.cancel)}</p>`],
    ['Posso remarcar?', `<p>Pelo mesmo link, até ${s.reschedule_window_h} h antes do horário.</p><p>${policy(p.reschedule)}</p>`],
    ['Preciso pagar ou deixar um sinal para agendar?', `<p>Não. Nenhum pagamento é cobrado pelo site.</p><p>${policy(p.deposit)}</p>`],
    ['Preciso criar conta?', '<p>Não. Você informa nome e WhatsApp e recebe um link privado para gerenciar o agendamento. Guarde esse link.</p>'],
    ['O que significa “a partir de”?', '<p>Em alongamentos, manutenção e nail art completa, o valor final depende do trabalho e é combinado no atendimento. A confirmação mostra “Valor a partir de”.</p>'],
    ['Agendamento “confirmado” ou “solicitação recebida”?', s.approval_mode === 'manual' ? '<p>O estúdio confirma cada pedido. Até lá o status é “Solicitação recebida”.</p>' : '<p>O horário é confirmado na hora. Se o estúdio passar a aprovar cada pedido, o status será “Solicitação recebida” até a confirmação.</p>'],
  ];
  host.innerHTML = items.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${escapeHtml(q)}</summary><div class="answer prose">${a.startsWith('<p>') ? a : `<p>${a}</p>`}</div></details>`).join('');
});
