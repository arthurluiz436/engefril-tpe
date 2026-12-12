-- =============================================================================
-- 0012 — Status automático da TPE pelo apontamento
-- =============================================================================
-- Regra pedida pelo Supervisor:
--  * o primeiro apontamento de uma TPE a tira de NÃO INICIADA e a coloca EM ANDAMENTO;
--  * cada projetista tem no máximo UMA TPE em andamento: ao começar outra, a que estava
--    em andamento passa para PAUSADA automaticamente;
--  * apontar numa TPE PAUSADA a retoma (EM ANDAMENTO) e pausa a outra;
--  * FINALIZADA nunca muda aqui: finalizar continua sendo decisão do Supervisor.
-- Lançamento retroativo (dia anterior ao último dia já apontado pelo projetista) não troca a
-- tarefa atual: a TPE nova só sai de NÃO INICIADA para PAUSADA (foi iniciada, mas não é a atual).
-- Aplicar depois da 0011 (SQL Editor do Supabase). Idempotente.
-- =============================================================================

create or replace function public.trg_apontamento_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status public.status_tpe; v_recente boolean;
begin
  if new.excluido_em is not null then return null; end if;
  select status into v_status from public.tpes where id = new.tpe_id;
  if v_status is null or v_status in ('FINALIZADA', 'EM ANDAMENTO') then return null; end if;
  -- é o trabalho mais recente do projetista? (nenhum apontamento dele em dia posterior)
  v_recente := not exists (select 1 from public.apontamentos a
                           where a.recurso_id = new.recurso_id and a.excluido_em is null and a.id <> new.id and a.dia > new.dia);
  begin
    if v_recente then
      update public.tpes t set status = 'PAUSADA'
       where t.status = 'EM ANDAMENTO' and t.id <> new.tpe_id
         and exists (select 1 from public.atribuicoes at where at.tpe_id = t.id and at.ativa and at.recurso_id = new.recurso_id);
      update public.tpes set status = 'EM ANDAMENTO' where id = new.tpe_id;
    elsif v_status = 'NÃO INICIADA' then
      update public.tpes set status = 'PAUSADA' where id = new.tpe_id;
    end if;
  exception when others then
    -- ex.: predecessora ainda não iniciada (lançamento do Supervisor): o apontamento vale, o status fica como está
    raise notice 'Status da TPE % não alterado: %', new.tpe_id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.trg_apontamento_status() from public, anon, authenticated;

drop trigger if exists status_tpe on public.apontamentos;
create trigger status_tpe after insert on public.apontamentos
  for each row execute function public.trg_apontamento_status();

-- ---------------------------------------------------------------- ajuste dos dados atuais
-- Só para projetistas com TPE ainda NÃO INICIADA que já tem apontamento (estado inconsistente):
-- entre essas TPEs e as que ele tem EM ANDAMENTO, a de apontamento mais recente fica EM ANDAMENTO
-- e as demais ficam PAUSADAS. TPEs PAUSADAS e FINALIZADAS não são tocadas; os demais projetistas também não.
with iniciadas_sem_status as (
  select t.id, at.recurso_id
  from public.tpes t join public.atribuicoes at on at.tpe_id = t.id and at.ativa
  where t.status = 'NÃO INICIADA' and public.predecessora_liberada(t.id)
    and exists (select 1 from public.apontamentos a where a.tpe_id = t.id and a.excluido_em is null)
), cand as (
  select t.id, at.recurso_id,
         (select max(a.dia) from public.apontamentos a where a.tpe_id = t.id and a.excluido_em is null) as ultimo,
         (select max(a.id) from public.apontamentos a where a.tpe_id = t.id and a.excluido_em is null) as ultimo_id
  from public.tpes t join public.atribuicoes at on at.tpe_id = t.id and at.ativa
  where at.recurso_id in (select recurso_id from iniciadas_sem_status)
    and (t.status = 'EM ANDAMENTO' or t.id in (select id from iniciadas_sem_status))
), ordem as (
  select c.*, case when row_number() over (partition by c.recurso_id order by c.ultimo desc nulls last, c.ultimo_id desc nulls last) = 1
                   then 'EM ANDAMENTO' else 'PAUSADA' end as novo
  from cand c
)
update public.tpes t set status = o.novo::public.status_tpe
from ordem o where o.id = t.id and t.status::text <> o.novo;
