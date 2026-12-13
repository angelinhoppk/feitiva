-- Manter a linha e a nota ao retirar o planejamento.
alter table clara.dentes
  drop constraint dentes_estado_check,
  add constraint dentes_estado_check check (estado in ('existente','planejado','realizado','ausente','saudavel'));
