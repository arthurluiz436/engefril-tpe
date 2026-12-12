-- =============================================================================
-- 0011 — Jornada de 42 h semanais a partir de 16/12/2026 e perfil "Observador produção"
-- =============================================================================
-- 1) Jornada: nova vigência dos parâmetros em 16/12/2026.
--    seg–qui 07:00–16:30 (9h30 com 1 h de almoço = 8h30 de trabalho) e sexta 07:00–16:00 (8 h de trabalho)
--    → 4 × 8,5 + 8 = 42 h por semana (antes: 4 × 9 + 8 = 44 h).
--    Quem começa às 08:00 (início padrão ou horário flexível) vai até 17:30 seg–qui e 17:00 na sexta:
--    o fim da jornada continua sendo calculado como início + duração.
--    Os parâmetros são versionados: apontamentos até 15/12/2026 continuam com a regra antiga
--    (custos e horas extras já registrados não mudam). Os novos custos H/H de cada projetista são
--    cadastrados em Parâmetros com vigência a partir de 16/12/2026 (custos_hh também é versionado).
-- 2) Observador produção: igual ao Observador (só consulta), mas SEM acesso a valores:
--    não lê custos_hh, então custo H/H e todos os custos calculados chegam nulos ao site.
-- Aplicar depois da 0010 (SQL Editor do Supabase). Idempotente.
-- =============================================================================

-- ---------------------------------------------------------------- 1) jornada 42 h
insert into public.parametros (vigente_desde, inicio_antecipado, jornada_seg_qui, jornada_sex, almoco_inicio, almoco_fim,
                               adic_dia_util, adic_sabado, adic_dom_feriado, descontar_feriados_capacidade, os_interna_limite)
select date '2026-12-16', p.inicio_antecipado, interval '9 hours 30 minutes', interval '9 hours', p.almoco_inicio, p.almoco_fim,
       p.adic_dia_util, p.adic_sabado, p.adic_dom_feriado, p.descontar_feriados_capacidade, p.os_interna_limite
from public.parametros_vigentes(date '2026-12-15') p
on conflict (vigente_desde) do nothing;

-- ---------------------------------------------------------------- 2) Observador produção
alter type public.papel_t add value if not exists 'observador_producao';

-- os dois observadores: só leitura (compara como texto: o valor novo do enum ainda não pode ser usado nesta transação)
create or replace function public.is_observador() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel::text in ('observador', 'observador_producao') from public.profiles where user_id = auth.uid() and ativo), false)
$$;
-- só o Observador completo vê valores (custo H/H e custos calculados)
create or replace function public.observador_ve_custos() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel::text = 'observador' from public.profiles where user_id = auth.uid() and ativo), false)
$$;
revoke all on function public.is_observador(), public.observador_ve_custos() from public, anon;
grant execute on function public.is_observador(), public.observador_ve_custos() to authenticated;

-- custos_hh: Observador produção não lê → v_apontamentos/v_tpes devolvem custos nulos para ele
drop policy if exists observador_le on public.custos_hh;
create policy observador_le on public.custos_hh for select to authenticated using (public.observador_ve_custos());

-- nenhum observador tem projetista vinculado (não aponta horas)
create or replace function public.trg_observador_sem_recurso() returns trigger
language plpgsql as $$
begin
  if new.papel::text in ('observador', 'observador_producao') then new.recurso_id := null; end if;
  return new;
end $$;
