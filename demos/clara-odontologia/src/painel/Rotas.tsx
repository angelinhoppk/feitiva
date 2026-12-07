import { Route, Routes } from 'react-router-dom'
import { Agenda } from './Agenda'
import { EmBreve, Layout } from './Layout'
import { Financeiro } from './Financeiro'
import { Ficha } from './Ficha'
import { Inicio } from './Inicio'
import { Login } from './Login'
import { Pacientes } from './Pacientes'
import { Relatorios } from './Relatorios'
import { RotaProtegida } from './RotaProtegida'

export default function Rotas() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route element={<RotaProtegida><Layout /></RotaProtegida>}>
        <Route index element={<Inicio />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="pacientes" element={<Pacientes />} />
        <Route path="pacientes/:id" element={<Ficha />} />
        <Route path="orcamentos" element={<EmBreve />} />
        <Route path="financeiro" element={<Financeiro />} />
        <Route path="relatorios" element={<Relatorios />} />
      </Route>
    </Routes>
  )
}
