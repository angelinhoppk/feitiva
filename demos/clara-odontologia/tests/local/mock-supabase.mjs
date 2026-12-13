// Supabase FALSO para testar o painel localmente, sem rede e sem a base real.
// Responde o mínimo do PostgREST usado pelo painel (GET com filtros eq/gte/lt/in, embed pacientes(...),
// .single(), PATCH/POST/upsert em memória) e as RPCs confirmar_pedido, remarcar_consulta e buscar_pacientes.
// Dados 100% sintéticos, relativos a hoje (America/Sao_Paulo). Nada é persistido.
// Uso: node tests/local/mock-supabase.mjs [porta] [pasta-dist]  → também serve o dist com fallback de SPA.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const porta = Number(process.argv[2] || 54399)
const dist = process.argv[3] ? path.resolve(process.argv[3]) : null

const hojeSP = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const somaDias = (iso, n) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10)
const ts = (dia, hora) => new Date(`${dia}T${hora}:00-03:00`).toISOString()
const hoje = hojeSP()

const nomes = ['Paciente Teste A', 'Paciente Teste B', 'Paciente Teste C', 'Paciente Teste D', 'Paciente Teste E', 'Paciente Teste F']
const pacientes = nomes.map((nome, i) => ({
  id: `pa${i + 1}`, nome, cpf: '00000000000', email: `teste${i + 1}@example.com`, telefone: `551190000000${i + 1}`,
  nascimento: `199${i}-0${i + 1}-1${i}`, responsavel: null, alergias: i === 0 ? 'sim' : 'nao', alergias_detalhe: i === 0 ? 'látex (fictício)' : null,
  origem: ['Indicação', 'Instagram', 'Site', 'Google'][i % 4],
}))
const consultas = [
  ['c1', 'pa1', hoje, '08:00', 'Limpeza', 'confirmado'],
  ['c2', 'pa2', hoje, '09:30', 'Avaliação', 'aguardando'],
  ['c3', 'pa3', hoje, '11:00', 'Clareamento', 'agendado'],
  ['c4', 'pa4', hoje, '14:00', 'Canal', 'atendimento'],
  ['c5', 'pa5', somaDias(hoje, 2), '10:00', 'Implante', 'agendado'],
  ['c6', 'pa6', somaDias(hoje, -20), '10:00', 'Limpeza', 'finalizado'],
  ['c7', 'pa2', somaDias(hoje, -10), '15:00', 'Avaliação', 'faltou'],
].map(([id, paciente_id, dia, hora, procedimento, status]) => ({ id, paciente_id, inicio: ts(dia, hora), fim: ts(dia, hora.replace(/:(\d\d)/, (m, mm) => ':' + String((+mm + 30) % 60).padStart(2, '0'))), procedimento, status, dente: null }))
const pedidos = [
  { id: 'pe1', paciente_id: 'pa3', dia: somaDias(hoje, 3), periodo: 'manha', tratamento: 'Implante', status: 'aberto', criado_em: ts(hoje, '07:00') },
  { id: 'pe2', paciente_id: 'pa5', dia: somaDias(hoje, 4), periodo: 'tarde', tratamento: 'Avaliação', status: 'aberto', criado_em: ts(hoje, '07:30') },
]
const pagamentos = [
  { id: 'g1', paciente_id: 'pa1', valor_centavos: 25000, forma: 'pix', pago_em: ts(hoje, '08:40') },
  { id: 'g2', paciente_id: 'pa6', valor_centavos: 50000, forma: 'cartao', pago_em: ts(somaDias(hoje, -20), '10:40') },
]
const orcamento_itens = [
  { id: 'o1', paciente_id: 'pa1', descricao: 'Restauração (fictícia)', dente: 36, valor_centavos: 30000, situacao: 'aprovado' },
  { id: 'o2', paciente_id: 'pa1', descricao: 'Limpeza (fictícia)', dente: null, valor_centavos: 20000, situacao: 'realizado' },
  { id: 'o3', paciente_id: 'pa4', descricao: 'Canal (fictício)', dente: 46, valor_centavos: 90000, situacao: 'pendente' },
]
const dentes = [{ paciente_id: 'pa1', numero: 36, estado: 'planejado', nota: 'Exemplo fictício' }]
const feriados = []
const tabelas = { pacientes, consultas, pedidos, pagamentos, orcamento_itens, dentes, feriados, consentimentos: [] }
const escritas = []

function filtrar(linhas, params) {
  return linhas.filter((l) => {
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
      const neg = v.startsWith('not.')
      const [op, ...resto] = (neg ? v.slice(4) : v).split('.')
      const alvo = resto.join('.')
      const val = l[k]
      let ok = true
      if (op === 'eq') ok = String(val) === alvo
      else if (op === 'gte') ok = String(val) >= alvo
      else if (op === 'lt') ok = String(val) < alvo
      else if (op === 'in') ok = alvo.replace(/[()]/g, '').split(',').includes(String(val))
      if (neg ? ok : !ok) return false
    }
    return true
  })
}
function embutir(linhas, select) {
  const m = (select || '').match(/pacientes\(([^)]*)\)/)
  if (!m) return linhas
  const cols = m[1].split(',').map((c) => c.trim())
  return linhas.map((l) => {
    const p = pacientes.find((x) => x.id === l.paciente_id)
    return { ...l, pacientes: p ? Object.fromEntries(cols.map((c) => [c, p[c]])) : null }
  })
}
function ordenar(linhas, order) {
  if (!order) return linhas
  const [col, dir] = order.split('.')
  return [...linhas].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (dir === 'desc' ? -1 : 1))
}

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': 'content-range' }
function json(res, corpo, status = 200) { res.writeHead(status, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(corpo)) }

const tipos = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' }
function servirDist(req, res) {
  const url = new URL(req.url, 'http://x')
  let arq = path.join(dist, decodeURIComponent(url.pathname))
  if (!arq.startsWith(dist) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) arq = path.join(dist, 'index.html')
  res.writeHead(200, { 'content-type': tipos[path.extname(arq)] || 'application/octet-stream', 'cache-control': 'no-store' })
  fs.createReadStream(arq).pipe(res)
}

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__escritas') return json(res, escritas)
  const rest = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/)
  if (!rest) {
    if (url.pathname.startsWith('/auth/')) return json(res, { session: null, user: null })
    if (dist) return servirDist(req, res)
    return json(res, { erro: 'rota desconhecida' }, 404)
  }
  let corpo = ''
  req.on('data', (c) => { corpo += c })
  req.on('end', () => { try { tratar() } catch (e) { console.error(e); json(res, { message: String(e) }, 500) } })
  function tratar() {
    const dados = corpo ? JSON.parse(corpo) : {}
    const [, ehRpc, nome] = rest
    if (ehRpc) {
      escritas.push({ rpc: nome, dados })
      if (nome === 'buscar_pacientes') {
        const t = String(dados.termo || '').toLowerCase()
        return json(res, pacientes.filter((p) => !t || p.nome.toLowerCase().includes(t) || p.telefone.includes(t)))
      }
      if (nome === 'confirmar_pedido') {
        const p = pedidos.find((x) => x.id === dados.p_pedido)
        if (!p) return json(res, { ok: false, motivo: 'nao_encontrado' })
        p.status = 'confirmado'
        const pac = pacientes.find((x) => x.id === p.paciente_id)
        consultas.push({ id: `c${consultas.length + 1}`, paciente_id: p.paciente_id, inicio: dados.p_inicio, fim: dados.p_fim, procedimento: p.tratamento, status: 'confirmado', dente: null })
        return json(res, { ok: true, telefone: pac.telefone, nome: pac.nome })
      }
      if (nome === 'remarcar_consulta') {
        const c = consultas.find((x) => x.id === dados.p_consulta)
        if (!c) return json(res, { ok: false, motivo: 'nao_encontrado' })
        Object.assign(c, { inicio: dados.p_inicio, fim: dados.p_fim })
        return json(res, { ok: true, consulta_id: c.id })
      }
      return json(res, { ok: false, motivo: 'invalido' })
    }
    const linhas = tabelas[nome]
    if (!linhas) return json(res, { message: 'tabela desconhecida' }, 404)
    const params = [...url.searchParams]
    if (req.method === 'GET' || req.method === 'HEAD') {
      let r = ordenar(embutir(filtrar(linhas, params), url.searchParams.get('select')), url.searchParams.get('order'))
      if ((req.headers.accept || '').includes('vnd.pgrst.object')) return r[0] ? json(res, r[0]) : json(res, { message: 'não encontrado' }, 406)
      return json(res, r)
    }
    escritas.push({ metodo: req.method, tabela: nome, filtros: params, dados })
    if (req.method === 'PATCH') { filtrar(linhas, params).forEach((l) => Object.assign(l, dados)); return json(res, [], 200) }
    if (req.method === 'POST') {
      const novos = Array.isArray(dados) ? dados : [dados]
      for (const n of novos) {
        const i = nome === 'dentes' ? linhas.findIndex((l) => l.paciente_id === n.paciente_id && l.numero === n.numero) : -1
        if (i >= 0) linhas[i] = { ...linhas[i], ...n }; else linhas.push(n)
      }
      return json(res, [], 201)
    }
    return json(res, [], 200)
  }
}).listen(porta, '127.0.0.1', () => console.log(`mock-supabase em http://127.0.0.1:${porta}${dist ? ' (servindo ' + dist + ')' : ''}`))
