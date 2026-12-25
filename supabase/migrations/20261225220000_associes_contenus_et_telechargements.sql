-- Accès associé élargi : ouvrages, fiches, QCM, vidéos et textes officiels. Téléchargement de 20 pages par jour et de
-- 100 pages par semaine (du lundi au dimanche), tous documents confondus. Restent fermés la jurisprudence, les sujets
-- corrigés, les plans, les méthodes, le grand oral, les copies, les concours blancs, l'agent et l'administration.

create or replace function public.contenu_associe(p_type text, p_matiere text)
returns boolean language sql immutable set search_path to '' as $$
  select coalesce(p_type = 'video', false) or coalesce(p_matiere ~* '^\s*(ouvrage|fiches|qcm|texte officiel)', false);
$$;

create or replace function public.fichier_autorise(chemin text)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.est_admin() or (
    public.abonnement_actif()
    and exists (
      select 1 from public.contenus c
      where c.fichier = chemin and c.publie and public.contenu_ouvert(c.publie_le, c.avant_premiere)
        and (not public.est_ouvrage(c.matiere) or public.acces_ouvrages()
             or (public.acces_particulier('ouvrages') and not public.ouvrage_reserve_vip(c.titre, c.matiere)))
        and (c.type <> 'video' or c.video_ouverte or public.acces_videos())
        and (not c.vip or public.acces_vip())))
  or (
    public.acces_associe()
    and exists (
      select 1 from public.contenus c
      where c.fichier = chemin and c.publie and c.publie_le <= now() and public.contenu_associe(c.type, c.matiere)));
$$;

-- Fichier complet : les vidéos pour tous, les textes pour les abonnés. L'associé télécharge les textes page par page, dans sa limite
create or replace function public.fichier_direct_autorise(chemin text)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.est_admin() or (
    public.fichier_autorise(chemin)
    and exists (select 1 from public.contenus c where c.fichier = chemin
                and (c.type = 'video' or (public.est_texte_officiel(c.matiere) and public.abonnement_actif()))));
$$;

alter policy "contenus : lecture (abonnés en cours, admin)" on public.contenus using (
  (select public.est_admin())
  or (publie and public.contenu_ouvert(publie_le, avant_premiere) and (select public.abonnement_actif())
      and (type = any (array['pdf', 'video']) or not public.est_ouvrage(matiere) or (select public.acces_ouvrages())))
  or (publie and publie_le <= now() and public.contenu_associe(type, matiere) and (select public.acces_associe())));

-- Progression des QCM enregistrée aussi pour un associé
alter policy "qcm_progres : ajout (titulaire abonné)" on public.qcm_progres
  with check (user_id = (select auth.uid()) and ((select public.abonnement_actif()) or (select public.acces_associe())));
alter policy "qcm_progres : modification (titulaire abonné)" on public.qcm_progres
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and ((select public.abonnement_actif()) or (select public.acces_associe())));

-- La fonction des abonnés retrouve sa forme d'origine : l'associé a ses propres limites
create or replace function public.telechargement_limites_de(p_user uuid, out quota integer, out par_document integer)
returns record language sql stable security definer set search_path to '' as $$
  select case when e then 0 when v then 60 else 20 end, case when e then 0 when v then 15 else 5 end
  from (select
      exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null and a.vip
              and public.aujourdhui() between a.debut and a.fin) as v,
      exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null and a.moyen = 'Essai gratuit'
              and public.aujourdhui() between a.debut and a.fin)
        and not exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null
              and a.moyen is distinct from 'Essai gratuit' and public.aujourdhui() between a.debut and a.fin) as e) x;
$$;

-- Limites d'un associé et pages déjà prises aujourd'hui et depuis lundi (aucune ligne si le compte n'est pas associé)
create or replace function public.telechargement_associe(p_user uuid)
returns table (jour_max integer, semaine_max integer, jour integer, semaine integer)
language sql stable security definer set search_path to '' as $$
  select 20, 100,
    coalesce((select sum(t.nb) from public.telechargements t where t.user_id = p_user
              and (t.cree_le at time zone 'Africa/Abidjan')::date = public.aujourdhui()), 0)::integer,
    coalesce((select sum(t.nb) from public.telechargements t where t.user_id = p_user
              and (t.cree_le at time zone 'Africa/Abidjan')::date >= date_trunc('week', public.aujourdhui()::timestamp)::date), 0)::integer
  where exists (select 1 from public.associes a where a.user_id = p_user);
$$;
revoke execute on function public.telechargement_associe(uuid) from public, anon, authenticated;
grant execute on function public.telechargement_associe(uuid) to service_role;

do $maj$
declare
  r record;
  v_def text;
begin
  for r in select * from (values
    (1, 'public.reserver_telechargement(uuid,bigint,text,integer[])', E'  l record;\n', E'  l record;\n  s record;\n'),
    (2, 'public.reserver_telechargement(uuid,bigint,text,integer[])', $a$  if v_document + v_nb > l.par_document then$a$,
     $b$  -- Associé : 20 pages par jour et 100 par semaine, sans limite par document
  select * into s from public.telechargement_associe(p_user);
  if found then
    if s.jour + v_nb > s.jour_max then
      raise exception 'Au plus % pages par jour. Il vous reste % page(s) aujourd''hui.', s.jour_max, greatest(s.jour_max - s.jour, 0) using errcode = 'P0001';
    end if;
    if s.semaine + v_nb > s.semaine_max then
      raise exception 'Au plus % pages par semaine. Il vous reste % page(s) jusqu''à dimanche.', s.semaine_max, greatest(s.semaine_max - s.semaine, 0) using errcode = 'P0001';
    end if;
    insert into public.telechargements (user_id, contenu_id, titre, pages, nb)
      values (p_user, p_contenu, left(p_titre, 200), p_pages, v_nb) returning id into v_id;
    return v_id;
  end if;
  if v_document + v_nb > l.par_document then$b$),
    (3, 'public.mes_telechargements()', $a$    'quota', l.quota,$a$,
     $b$    'associe', (select to_jsonb(s) from public.telechargement_associe(auth.uid()) s),
    'quota', l.quota,$b$),
    (4, 'public.rechercher_textes(text)', $a$  if not (public.abonnement_actif() or public.est_admin()) then$a$,
     $b$  if not (public.abonnement_actif() or public.est_admin() or public.acces_associe()) then$b$),
    (5, 'public.rechercher_textes(text)', $a$or c.matiere ilike 'Jurisprudence%')$a$,
     $b$or (c.matiere ilike 'Jurisprudence%' and (public.abonnement_actif() or public.est_admin())))$b$)) as t(rang, fonction, avant, apres)
    order by rang
  loop
    v_def := pg_get_functiondef(r.fonction::regprocedure);
    if position(r.avant in v_def) = 0 then raise exception 'Passage introuvable dans %', r.fonction; end if;
    execute replace(v_def, r.avant, r.apres);
  end loop;
end $maj$;
