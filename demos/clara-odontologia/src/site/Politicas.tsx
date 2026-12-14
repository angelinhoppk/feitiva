import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTitulo } from '../painel/titulo'

// Textos da DEMONSTRAÇÃO: descrevem só o que este site faz de verdade. Sem prazo, contato ou garantia inventados.
// Uma clínica real precisa de textos próprios, com os dados, prazos e o contato dela, revisados juridicamente.
const AVISO = 'Esta página descreve a demonstração. Numa clínica real, a política é escrita com os dados, os prazos e o contato da própria clínica.'
const FEITIVA_PRIVACIDADE = 'https://feitiva.com.br/privacidade/'

function Pagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  useTitulo(titulo, 'Clara Odontologia (demonstração)')
  return (
    <main style={{ fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', maxWidth: 760, margin: '0 auto', padding: '48px 24px 96px', lineHeight: 1.7 }}>
      <Link to="/" style={{ fontSize: 14, display: 'inline-block', padding: '6px 0' }}>← Voltar ao site</Link>
      <h1 style={{ fontFamily: 'Fraunces, serif', fontWeight: 400, fontSize: 40, lineHeight: 1.15 }}>{titulo}</h1>
      {children}
      <p style={{ marginTop: 32, color: '#52605D', fontSize: 14 }}>{AVISO}</p>
    </main>
  )
}

export function Privacidade() {
  return (
    <Pagina titulo="Privacidade nesta demonstração">
      <p>A Clara Odontologia é uma clínica fictícia, criada pela Feitiva para demonstrar um site com agendamento e o painel da clínica.</p>
      <h2>Formulário de agendamento</h2>
      <p>O formulário é uma simulação. O que você digita não é enviado a nenhum servidor e não pedimos CPF. Os dados ficam só na tela e somem quando você recarrega ou fecha a página.</p>
      <h2>Painel da clínica</h2>
      <p>O painel de demonstração mostra pacientes fictícios guardados numa base de teste. Essa base é aberta: o que você alterar ali (status de consulta, anotações no odontograma, remarcações) fica gravado e pode ser visto e alterado por outras pessoas que abrirem a demonstração. Não digite dados reais no painel.</p>
      <h2>O que fica no seu navegador</h2>
      <p>Só a sua escolha no aviso de cookies, guardada no armazenamento local do navegador para o aviso não voltar a cada página.</p>
      <h2>Serviços de terceiros</h2>
      <p>As fontes vêm do Google Fonts e as fotos, do Unsplash. Ao carregar a página, o seu navegador se conecta a esses serviços, que recebem dados técnicos do acesso (como o endereço IP), conforme as políticas de cada um.</p>
      <h2>Dúvidas</h2>
      <p>A demonstração é mantida pela Feitiva. Veja a <a href={FEITIVA_PRIVACIDADE}>política de privacidade da Feitiva</a>, que traz as formas de contato.</p>
    </Pagina>
  )
}

export function Cookies() {
  return (
    <Pagina titulo="Cookies nesta demonstração">
      <p>Esta demonstração não usa cookies de estatística nem de marketing: nenhum script dessas categorias está instalado. O aviso de cookies existe para mostrar como ele funcionaria no site de uma clínica.</p>
      <h2>Necessários</h2>
      <p>Guardam a sua escolha no aviso de cookies, no armazenamento local do navegador. Sempre ativos.</p>
      <h2>Estatística e marketing</h2>
      <p>Não há nenhum nesta demonstração. Num site real, só seriam carregados se você permitisse, e você poderia mudar a escolha a qualquer momento em "Preferências de cookies", no rodapé.</p>
      <h2>Serviços de terceiros</h2>
      <p>Fontes do Google Fonts e fotos do Unsplash são carregadas de servidores desses serviços. Veja a <Link to="/privacidade">página de privacidade</Link>.</p>
    </Pagina>
  )
}
