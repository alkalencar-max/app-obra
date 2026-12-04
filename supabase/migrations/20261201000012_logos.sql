-- Logos que saem no topo dos impressos/PDF: a da empresa (ex.: Alencar Martins Engenheiro Civil) e a do cliente de cada obra.
-- Guardadas como imagem reduzida (data URL) para não depender de bucket de arquivos.

alter table public.empresas add column if not exists logo text;
alter table public.obras add column if not exists logo_cliente text;
