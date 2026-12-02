import '../styles/tokens.css';
import '../styles/dashboard.css';
import { supabase } from '../lib/supabase';
import { h } from './lib/dom';
import { toAppError } from './lib/ctx';

const root = document.getElementById('login')!;
const params = new URLSearchParams(location.search);
void (async () => {
  const { data } = await supabase.auth.getSession();
  if (data.session) { location.replace('app/'); return; }
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true, autofocus: true }) as HTMLInputElement;
  const pass = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', required: true }) as HTMLInputElement;
  const err = h('div', { class: 'banner banner--error', role: 'alert', hidden: true });
  const submit = h('button', { type: 'submit', class: 'btn btn--primary btn--block' }, 'Entrar') as HTMLButtonElement;
  const fail = (t: string) => { err.hidden = false; err.replaceChildren(h('div', null, t)); email.setAttribute('aria-invalid', 'true'); pass.setAttribute('aria-invalid', 'true'); pass.value = ''; pass.focus(); };
  if (params.get('expirou')) { err.hidden = false; err.className = 'banner banner--warn'; err.replaceChildren(h('div', null, 'Sua sessão expirou. Entre de novo.')); }
  const form = h('form', { class: 'login__card', novalidate: true, on: { submit: async (e: Event) => {
    e.preventDefault(); err.hidden = true;
    if (!email.value.trim() || !pass.value) { fail('Digite o e-mail e a senha.'); return; }
    submit.disabled = true; submit.textContent = 'Entrando…';
    const { error } = await supabase.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
    submit.disabled = false; submit.textContent = 'Entrar';
    if (!error) { location.replace('app/'); return; }
    const k = toAppError(error).kind;
    fail(k === 'network' ? 'Não deu pra falar com o servidor. Confira a conexão e tente de novo.' : error.status === 429 ? 'Muitas tentativas. Aguarde um pouco e tente de novo.' : 'E-mail ou senha incorretos. Confira e tente de novo.');
  } } },
  h('h1', { class: 'login__t' }, 'Painel do estúdio'), h('p', { class: 'muted' }, 'Área da equipe do Rosé Nail Studio.'), err,
  h('div', { class: 'field' }, h('label', { for: 'email' }, 'E-mail'), email), h('div', { class: 'field' }, h('label', { for: 'password' }, 'Senha'), pass), submit,
  h('p', { class: 'muted small' }, 'Projeto conceito Feitiva · conteúdo de exemplo.'));
  root.replaceChildren(form);
})();
