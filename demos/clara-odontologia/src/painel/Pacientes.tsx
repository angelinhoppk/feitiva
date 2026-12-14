import { useEffect, useState, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { buscarPacientes, type Paciente } from './dadosPacientes'

export function Pacientes() {
  const [params] = useSearchParams()
  const [termo, setTermo] = useState(() => params.get('q') ?? '')
  const [lista, setLista] = useState<Paciente[] | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const [tentativa, repetir] = useState(0)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    setErro(false)
    setLista(null)
    let ignorar = false
    const t = setTimeout(() => {
      buscarPacientes(termo.trim()).then(
        l => { if (!ignorar) setLista(l) },
        () => { if (!ignorar) setErro(true) },
      )
    }, 300)
    return () => { ignorar = true; clearTimeout(t) }
  }, [termo, tentativa])

  return (
    <>
      <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Pacientes</h1>
      <div className="directory-bar"><label style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 10, padding: '0 14px', minHeight: 44, fontSize: 14, color: '#52605D', maxWidth: 420 }}>
        Buscar
        <input ref={campo} type="search" value={termo} onChange={e => setTermo(e.target.value)} placeholder="Nome, CPF ou telefone" style={{ font: 'inherit', border: 0, outline: 'none', flex: 1, color: '#1B1C1E' }} />
      </label>
      {termo && <button type="button" className="cl-light" onClick={()=>{setTermo('');campo.current?.focus()}}>Limpar busca</button>}
      <span role="status">{lista && !erro ? lista.length + (lista.length === 1 ? ' paciente' : ' pacientes') : ''}</span></div>
      {erro && <p role="alert">Não foi possível carregar. <button type="button" className="cl-light" onClick={()=>repetir(n=>n+1)}>Tentar de novo</button></p>}
      {!erro && !lista && <p style={{ color: '#52605D' }}>Carregando…</p>}
      {!erro && lista?.length === 0 && <p style={{ color: '#52605D' }}>Nenhum paciente encontrado.</p>}
      {!erro && lista && lista.length > 0 && (
        <section className="directory" aria-label="Fichas dos pacientes" style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, overflow: 'hidden' }}>
          {lista.map(p => (
            <Link key={p.id} to={`/painel/pacientes/${p.id}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '14px 20px', borderBottom: '1px solid #EDF1EF', textDecoration: 'none', color: '#1B1C1E' }}>
              <span aria-hidden="true" className="monogram">{p.nome.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('')}</span>
              <span style={{ fontWeight: 500 }}>{p.nome}</span>
              <span style={{ fontSize: 13, color: '#52605D' }}>{(p.telefone || 'Sem telefone').replace(/^(?:55)?(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3')}</span><b aria-hidden="true">↗</b>
            </Link>
          ))}
        </section>
      )}
    </>
  )
}

