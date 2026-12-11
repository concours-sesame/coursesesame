-- Alertes de l'administration : pannes des envois automatiques des p_jours derniers jours.
-- La panne TikTok du 4 décembre 2026 (vidéos renommées, publications « Vidéo introuvable ») n'a été vue que
-- par un audit. Cette fonction la signale dès le premier échec, en tête de « À faire aujourd'hui ».
-- Signalés : publications TikTok et Facebook en erreur, manquées ou bloquées (heure dépassée sans envoi,
-- ce qui révèle aussi une tâche planifiée arrêtée), e-mails en erreur, tâches planifiées en échec.
-- Lecture seule, réservée à l'administrateur (même contrôle que les autres fonctions admin_).
create or replace function public.admin_alertes(p_jours integer default 7)
returns table(source text, ref bigint, quand timestamptz, titre text, erreur text)
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  depuis timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_jours, 7), 31)));
begin
  if not public.est_admin() then
    raise exception 'Accès réservé à l''administrateur' using errcode = '42501';
  end if;
  return query
  (
    select 'tiktok'::text, t.id, t.prevue_le, t.titre,
      case
        when t.statut in ('erreur', 'manquee') then coalesce(t.erreur, 'Échec sans message')
        when t.statut = 'a_valider' then 'Heure dépassée : la vidéo attend encore votre validation.'
        when t.statut = 'programmee' then 'Heure dépassée depuis plus d''une heure : la publication n''est pas partie.'
        else 'Envoi commencé, toujours sans réponse de TikTok.'
      end
    from public.tiktok_publications t
    where t.prevue_le >= depuis
      and (t.statut in ('erreur', 'manquee')
        or (t.statut in ('programmee', 'a_valider') and t.prevue_le < now() - interval '1 hour')
        or (t.statut in ('envoi', 'traitement') and t.prevue_le < now() - interval '7 hours'))
    union all
    select 'facebook'::text, f.id, f.prevue_le, f.titre,
      case
        when f.statut in ('erreur', 'manquee') then coalesce(left(f.erreur, 300), 'Échec sans message')
        when f.statut = 'programmee' then 'Heure dépassée depuis plus d''une heure : la publication n''est pas partie.'
        else 'Envoi commencé il y a plus d''une heure, sans réponse de Facebook.'
      end
    from public.facebook_publications f
    where f.prevue_le >= depuis
      and (f.statut in ('erreur', 'manquee')
        or (f.statut in ('programmee', 'en_cours') and f.prevue_le < now() - interval '1 hour'))
    union all
    select 'email'::text, e.id, e.cree_le, e.type, coalesce(left(e.erreur, 300), 'Échec sans message')
    from public.emails_envoyes e
    where e.statut = 'erreur' and e.cree_le >= depuis
    union all
    select 'tache'::text, null::bigint, max(d.start_time),
      coalesce(j.jobname, 'Tâche ' || d.jobid) || ' (' || count(*) || ' échec' || case when count(*) > 1 then 's' else '' end || ')',
      left((array_agg(d.return_message order by d.start_time desc))[1], 300)
    from cron.job_run_details d
    left join cron.job j on j.jobid = d.jobid
    where d.status = 'failed' and d.start_time >= depuis
    group by d.jobid, j.jobname
  )
  order by 3 desc
  limit 100;
end $function$;

revoke all on function public.admin_alertes(integer) from public, anon;
grant execute on function public.admin_alertes(integer) to authenticated;
