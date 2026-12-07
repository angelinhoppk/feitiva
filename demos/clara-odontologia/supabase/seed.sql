-- Dados 100% fictícios da demo (definidos em migrations/0005_resetar_demo.sql), relativos ao dia de hoje em São Paulo.
-- Apaga e recria os dados de clara.* (mantém usuarios_painel e feriados). Rode antes de cada apresentação.
select clara.resetar_demo();
