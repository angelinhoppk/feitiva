// Configuração PÚBLICA do site (sem segredos). Vazio = pedidos continuam pelo WhatsApp (comportamento atual).
// Só preencher com um Supabase de DESENVOLVIMENTO; produção exige rate-limit de borda antes (ver docs/fei-002/FEI-002-C.md).
export const SITE = { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', WHATSAPP: '' };
