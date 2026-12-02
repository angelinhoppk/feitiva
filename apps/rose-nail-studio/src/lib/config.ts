export const config = {
  url: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  dataMode: (import.meta.env.VITE_DATA_MODE as string | undefined) ?? 'demo',
  liveUrl: import.meta.env.VITE_LIVE_SUPABASE_URL as string | undefined,
};

// Demo/real isolation: demo mode must never point at the live project.
if (config.dataMode === 'demo' && config.liveUrl && config.url === config.liveUrl) {
  throw new Error('VITE_DATA_MODE=demo não pode usar a URL do projeto de produção.');
}
