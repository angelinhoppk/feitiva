// Faixa discreta avisando que é demonstração, com atalhos para o site de agendamento e para zerar os dados.
(() => {
  const bar = document.createElement('div');
  bar.setAttribute('role', 'note');
  bar.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9999;display:flex;gap:10px;align-items:center;flex-wrap:nowrap;white-space:nowrap;justify-content:center;max-width:calc(100% - 24px);background:#1c2420;color:#eef3ef;font:500 12px/1.3 system-ui,sans-serif;padding:6px 14px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25)';
  const a = (txt, href) => `<a href="${href}" style="color:#f3c9a9;font-weight:700;text-decoration:underline">${txt}</a>`;
  bar.innerHTML = `<span>Demonstração · dados fictícios</span>${a('Testar pedido pelo site', '/site/')}<button type="button" style="all:unset;cursor:pointer;color:#cfe0d5;text-decoration:underline">Zerar dados</button>${a('Quero um assim', 'https://feitiva.com.br/#contato')}`;
  bar.querySelector('button').onclick = () => { window.DemoDB.reset(); location.href = '/'; };
  document.body.appendChild(bar);
})();
