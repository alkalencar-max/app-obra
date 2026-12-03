-- Assinatura que sai nos pedidos e mapas de cotação aprovados (e nos boletins): imagem + nome de quem assina.
-- Imagem guardada reduzida (data URL), como as logos. Só o administrador altera (regra empresas_update).

alter table public.empresas add column if not exists assinatura text;
alter table public.empresas add column if not exists assinatura_nome text;
