alter table clara.dentes
  drop constraint dentes_numero_check,
  add constraint dentes_numero_check check (
    (numero / 10 between 1 and 4 and numero % 10 between 1 and 8)
    or (numero / 10 between 5 and 8 and numero % 10 between 1 and 5)
  );
