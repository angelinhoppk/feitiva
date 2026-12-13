/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FUNCTIONS_URL: string
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_TURNSTILE_SITE_KEY?: string
  readonly VITE_WHATSAPP_CLINICA?: string
  readonly VITE_DEMO_ABERTA?: string
  /** 'true' liga o envio real do formulário (Edge Function, CPF, Turnstile). Sem ela, o formulário só simula. */
  readonly VITE_ENVIO_REAL?: string
}
