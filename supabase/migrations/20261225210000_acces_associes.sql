-- Accès associé : l'administrateur ouvre à un compte, sans abonnement et sans date de fin, la lecture de tous les
-- ouvrages publiés, y compris ceux réservés au VIP. Rien d'autre ne s'ouvre : ni fiches, ni QCM, ni vidéos, ni textes,
-- ni copies, ni agent, ni téléchargement, ni administration. abonnement_actif() reste faux pour ce compte.

create table if not exists public.associes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  cree_par uuid
);
alter table public.associes enable row level security;
revoke all on public.associes from public, anon, authenticated;
grant select on public.associes to authenticated;
drop policy if exists "associes : lecture (titulaire, admin)" on public.associes;
create policy "associes : lecture (titulaire, admin)" on public.associes for select to authenticated
  using (user_id = (select auth.uid()) or (select public.est_admin()));

-- L'appelant est un associé, sur son appareil en cours, et son compte n'est pas suspendu
create or replace function public.acces_associe()
returns boolean language sql stable security definer set search_path to '' as $$
  select public.appareil_autorise() and not public.suspendu()
    and exists (select 1 from public.associes a where a.user_id = auth.uid());
$$;
revoke execute on function public.acces_associe() from public, anon;
grant execute on function public.acces_associe() to authenticated;

-- Bouton de l'administration : ouvrir ou retirer l'accès associé
create or replace function public.admin_acces_associe(p_user uuid, p_ouvert boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'Réservé à l''administrateur' using errcode = '42501'; end if;
  if p_user is null or p_ouvert is null then raise exception 'Demande incomplète'; end if;
  if not exists (select 1 from public.profils where id = p_user) then raise exception 'Compte introuvable'; end if;
  if exists (select 1 from public.admins where user_id = p_user) then raise exception 'Ce compte est déjà administrateur'; end if;
  if p_ouvert then
    insert into public.associes (user_id, cree_par) values (p_user, auth.uid()) on conflict (user_id) do nothing;
  else
    delete from public.associes where user_id = p_user;
  end if;
  insert into public.journal_admin (auteur, action, cible, details)
    values (auth.uid(), case when p_ouvert then 'associe_ouvert' else 'associe_retire' end, p_user, '{}'::jsonb);
end $$;
revoke execute on function public.admin_acces_associe(uuid, boolean) from public, anon;
grant execute on function public.admin_acces_associe(uuid, boolean) to authenticated;

-- Lecture des fichiers : un associé ouvre tout ouvrage publié, au format PDF, une fois sa date de publication passée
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
      where c.fichier = chemin and c.publie and c.publie_le <= now() and c.type = 'pdf' and public.est_ouvrage(c.matiere)));
$$;

-- Liste des contenus : un associé ne voit que les ouvrages
alter policy "contenus : lecture (abonnés en cours, admin)" on public.contenus using (
  (select public.est_admin())
  or (publie and public.contenu_ouvert(publie_le, avant_premiere) and (select public.abonnement_actif())
      and (type = any (array['pdf', 'video']) or not public.est_ouvrage(matiere) or (select public.acces_ouvrages())))
  or (publie and publie_le <= now() and type = 'pdf' and public.est_ouvrage(matiere) and (select public.acces_associe())));

-- Téléchargement de pages : aucun pour un associé sans abonnement en cours
create or replace function public.telechargement_limites_de(p_user uuid, out quota integer, out par_document integer)
returns record language sql stable security definer set search_path to '' as $$
  select case when s or e then 0 when v then 60 else 20 end, case when s or e then 0 when v then 15 else 5 end
  from (select
      exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null and a.vip
              and public.aujourdhui() between a.debut and a.fin) as v,
      exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null and a.moyen = 'Essai gratuit'
              and public.aujourdhui() between a.debut and a.fin)
        and not exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null
              and a.moyen is distinct from 'Essai gratuit' and public.aujourdhui() between a.debut and a.fin) as e,
      exists (select 1 from public.associes x where x.user_id = p_user)
        and not exists (select 1 from public.abonnements a where a.user_id = p_user and a.supprime_le is null
              and public.aujourdhui() between a.debut and a.fin) as s) x;
$$;

-- Trois fonctions existantes tiennent compte des associés : l'essai gratuit leur est fermé, les relances
-- « Abonnez-vous » ne leur sont pas envoyées, et la sauvegarde hebdomadaire garde la table.
do $maj$
declare
  r record;
  v_def text;
begin
  for r in select * from (values
    ('public.essai_refus()', $a$  if public.suspendu() then return 'Compte suspendu.'; end if;$a$,
     $b$  if exists (select 1 from public.associes where user_id = v_uid) then return 'Compte associé.'; end if;
  if public.suspendu() then return 'Compte suspendu.'; end if;$b$),
    ('public.emails_file_relances()', $a$    and not exists (select 1 from public.admins x where x.user_id = p.id)$a$,
     $b$    and not exists (select 1 from public.admins x where x.user_id = p.id)
    and not exists (select 1 from public.associes s where s.user_id = p.id)$b$),
    ('sauvegardes.prendre()', $a$      'demandes_activation', ($a$,
     $b$      'associes', (select jsonb_agg(x) from public.associes x),
      'demandes_activation', ($b$)) as t(fonction, avant, apres)
  loop
    v_def := pg_get_functiondef(r.fonction::regprocedure);
    continue when v_def like '%public.associes%';
    if position(r.avant in v_def) = 0 then raise exception 'Passage introuvable dans %', r.fonction; end if;
    execute replace(v_def, r.avant, r.apres);
  end loop;
end $maj$;
