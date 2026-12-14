import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { BannerCookies } from './site/BannerCookies'
import { Home, Landing } from './site/Home'
import { Vitrine } from './vitrine/Vitrine'
import { Cookies, Privacidade } from './site/Politicas'

const Painel = lazy(() => import('./painel/Rotas'))

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/landing" element={<Landing />} />
        <Route path="/planos" element={<Vitrine />} />
        <Route path="/privacidade" element={<Privacidade />} />
        <Route path="/cookies" element={<Cookies />} />
        <Route path="/painel/*" element={<Suspense fallback={<p role="status">Carregando painel…</p>}><Painel /></Suspense>} />
      </Routes>
      <BannerCookies />
    </>
  )
}
