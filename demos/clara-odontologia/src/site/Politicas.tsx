import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

const AVISO = 'Texto modelo — revise com um advogado antes de usar com dados reais.'

function Pagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main style={{ fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', maxWidth: 760, margin: '0 auto', padding: '48px 24px 96px', lineHeight: 1.7 }}>
      <Link to="/" style={{ fontSize: 14 }}>← Voltar ao site</Link>
      <h1 style={{ fontFamily: 'Fraunces, serif', fontWeight: 400, fontSize: 40 }}>{titulo}</h1>
      {children}
      <p style={{ marginTop: 32, color: '#52605D', fontSize: 14 }}>{AVISO}</p>
    </main>
  )
}

export function Privacidade() {
  return (
    <Pagina titulo="Política de Privacidade">
      <h2>Quais dados coletamos</h2>
      <p>Nome, CPF, e-mail e WhatsApp, informados por você no formulário de agendamento.</p>
      <h2>Para que usamos</h2>
      <p>Para agendar a sua avaliação e identificar você como paciente da Clara Odontologia. Não vendemos nem compartilhamos seus dados para outras finalidades.</p>
      <h2>Base legal</h2>
      <p>Seu consentimento (LGPD, art. 7º, I), dado ao marcar a caixa de concordância no formulário, e a execução de procedimentos preliminares a um contrato (art. 7º, V).</p>
      <h2>Por quanto tempo guardamos</h2>
      <p>Enquanto você for paciente da clínica e pelo prazo exigido por lei para prontuários. Pedidos de agendamento não concluídos são apagados após [PRAZO].</p>
      <h2>Seus direitos</h2>
      <p>Você pode pedir acesso, correção, exclusão, portabilidade e informações sobre o uso dos seus dados, e revogar o consentimento a qualquer momento.</p>
      <h2>Contato</h2>
      <p>Para exercer seus direitos, fale com a clínica pelo WhatsApp ou pelo e-mail [E-MAIL DO ENCARREGADO].</p>
    </Pagina>
  )
}

export function Cookies() {
  return (
    <Pagina titulo="Política de Cookies">
      <p>Cookies e tecnologias parecidas guardam pequenas informações no seu navegador. Você escolhe quais categorias aceitar no aviso de cookies e pode mudar a escolha a qualquer momento em "Preferências de cookies", no rodapé.</p>
      <h2>Necessários</h2>
      <p>Fazem o site funcionar, como lembrar a sua escolha de cookies e proteger o formulário contra robôs. Sempre ativos.</p>
      <h2>Estatística</h2>
      <p>Contam visitas de forma anônima. Só são carregados se você permitir.</p>
      <h2>Marketing</h2>
      <p>Ajudam a medir anúncios. Só são carregados se você permitir.</p>
    </Pagina>
  )
}
