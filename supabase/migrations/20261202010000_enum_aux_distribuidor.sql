-- Arquivo isolado de propósito: o novo valor só pode ser usado após o commit.
alter type public.user_role add value if not exists 'aux_distribuidor';
