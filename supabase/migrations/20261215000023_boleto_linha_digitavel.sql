-- Boleto a pagar: guarda a linha digitável (só os dígitos) para copiar no app do banco.
alter table public.lancamentos add column if not exists linha_digitavel text
  check (linha_digitavel is null or linha_digitavel ~ '^\d{47,48}$');
