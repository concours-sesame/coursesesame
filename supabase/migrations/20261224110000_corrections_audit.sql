-- Corrections de l'audit du 24 décembre 2026, lancées sur la base le même jour en trois fois.
--   A. Pannes : annonce du jeudi, relance d'inactivité, réglage de l'essai gratuit, lettre d'information.
--   B. Abus : plafonds des compteurs de visites et de clics, effacement quotidien des adresses IP, limite des copies
--      VIP, ancienne identité gardée à chaque changement de profil.
--   C. Stockage et sauvegarde : liste des documents dormants, instantané du dimanche étendu aux autres tables.

-- A. Pannes

-- 1. safeupdate refuse un UPDATE sans WHERE demandé par l'API
create or replace function public.emails_annonce_faite()
returns void
language sql
security definer
set search_path to ''
as $function$
  update public.emails_reglages set derniere_annonce = now() where id;
$function$;

create or replace function public.admin_regler_essai(p_actif boolean, p_jours integer default null::integer, p_terminer boolean default false)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_n integer := 0;
begin
  if not public.est_admin() then
    raise exception 'Accès réservé à l''administrateur' using errcode = '42501';
  end if;
  if p_jours is not null and (p_jours < 1 or p_jours > 7) then
    raise exception 'La durée de l''essai va de 1 à 7 jours.';
  end if;
  update public.essai_reglages
     set actif = coalesce(p_actif, actif), jours = coalesce(p_jours, jours), maj_le = now()
   where id;
  if coalesce(p_terminer, false) then
    update public.abonnements
       set fin = public.aujourdhui() - 1,
           debut = least(debut, public.aujourdhui() - 1),
           note = left(concat_ws(' · ', note, 'Essai arrêté le ' || to_char(public.aujourdhui(), 'DD/MM/YYYY')), 300)
     where moyen = 'Essai gratuit' and supprime_le is null and fin >= public.aujourdhui();
    get diagnostics v_n = row_count;
  end if;
  insert into public.journal_admin (auteur, action, details)
  values (auth.uid(), case when (select actif from public.essai_reglages) then 'essai_ouvert' else 'essai_ferme' end,
          jsonb_build_object('jours', (select jours from public.essai_reglages), 'essais_arretes', v_n));
  return v_n;
end $function$;

-- 2. Relance d'inactivité : elle n'attend plus que l'annonce du jour, pas celle du jeudi suivant
do $maj$
declare
  v_def text := pg_get_functiondef('public.emails_file()'::regprocedure);
  v_avant text := 'if v_journee and not v_lundi and v_tous is null then';
  v_apres text := 'if v_journee and not v_lundi and v_contenus is null then';
begin
  if position(v_apres in v_def) = 0 then
    if (length(v_def) - length(replace(v_def, v_avant, ''))) / length(v_avant) <> 1 then
      raise exception 'emails_file : condition introuvable';
    end if;
    execute replace(v_def, v_avant, v_apres);
  end if;
end $maj$;

-- 3. Lettre d'information : un contact peut n'avoir demandé aucune fiche
alter table public.prospects drop constraint prospects_fiche_ou_test;
alter table public.prospects add constraint prospects_fiche_ou_test check (source in ('test', 'lettre') or fiche is not null);

-- 4. L'annonce de ce matin a bien été envoyée : sa date n'avait pas pu être enregistrée
update public.emails_reglages set derniere_annonce = '2026-12-24 09:45:05+00' where id and derniere_annonce < '2026-12-24 09:45:05+00';

-- B. Abus

-- 1. Compteurs de visites et de clics : plafonds par minute, par jour et sur la table entière
create or replace function public.enregistrer_visite(p_visiteur uuid, p_page text, p_provenance text default null::text, p_appareil text default null::text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_page text := left(coalesce(p_page, ''), 200);
begin
  if p_visiteur is null or v_page = '' then return; end if;
  if exists (select 1 from public.visites where visiteur = p_visiteur and page = v_page and quand > now() - interval '30 seconds') then return; end if;
  if (select count(*) from public.visites where quand > now() - interval '1 minute') >= 200
     or (select count(*) from public.visites where quand > now() - interval '1 day') >= 10000
     or (select reltuples from pg_catalog.pg_class where oid = 'public.visites'::regclass) > 600000 then return; end if;
  insert into public.visites (visiteur, user_id, page, provenance, appareil)
  values (p_visiteur, auth.uid(), v_page, nullif(left(p_provenance, 200), ''), left(p_appareil, 20));
  if random() < 0.002 then delete from public.visites where quand < now() - interval '180 days'; end if;
end $function$;

create or replace function public.enregistrer_clic(p_visiteur uuid, p_page text, p_action text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_action is null or p_action !~ '^[a-z][a-z0-9-]{1,39}$' or p_page is null or p_page !~ '^/' then return; end if;
  if (select count(*) from public.clics where visiteur = p_visiteur and quand > now() - interval '1 hour') >= 40 then return; end if;
  if (select count(*) from public.clics where quand > now() - interval '1 minute') >= 60
     or (select count(*) from public.clics where quand > now() - interval '1 day') >= 2000
     or (select reltuples from pg_catalog.pg_class where oid = 'public.clics'::regclass) > 200000 then return; end if;
  insert into public.clics (visiteur, page, action) values (p_visiteur, left(p_page, 200), p_action);
  if random() < 0.02 then delete from public.clics where quand < now() - interval '180 days'; end if;
end $function$;

-- 2. Adresses IP des formulaires : effacées au bout d'un jour, même sans nouvelle demande
select cron.schedule('effacement-adresses-ip', '41 * * * *', $tache$
with p as (update public.prospects set ip = null where ip is not null and cree_le < now() - interval '1 day' returning 1),
     i as (delete from public.journal_inscriptions where cree_le < now() - interval '1 day' returning 1),
     m as (delete from public.journal_mot_de_passe where cree_le < now() - interval '1 day' returning 1)
select (select count(*) from p), (select count(*) from i), (select count(*) from m)
$tache$);

-- 3. Copies VIP : 10 Mo par fichier, 16 fichiers et 50 Mo au plus sur 30 jours par abonné
create or replace function public.copie_vip_acceptee(p_metadata jsonb)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  -- Taille annoncée à l'envoi (contentLength), puis taille réelle une fois le fichier reçu (size)
  with envoi as (select coalesce(nullif(p_metadata ->> 'size', '')::bigint, nullif(p_metadata ->> 'contentLength', '')::bigint, 0) as octets),
       deja as (select count(*) as nb, coalesce(sum((o.metadata ->> 'size')::bigint), 0) as octets
                from storage.objects o
                where o.bucket_id = 'exclusif' and o.name like 'copies/%' and o.owner_id = (select auth.uid())::text
                  and o.created_at > now() - interval '30 days')
  select envoi.octets <= 10 * 1048576 + 65536 and deja.nb < 16 and deja.octets + envoi.octets <= 50 * 1048576 from envoi, deja;
$function$;
revoke execute on function public.copie_vip_acceptee(jsonb) from public, anon;
grant execute on function public.copie_vip_acceptee(jsonb) to authenticated;

alter policy "exclusif : copies VIP, dépôt" on storage.objects
with check (
  bucket_id = 'exclusif'
  and name like ('copies/' || (auth.uid())::text || '/%')
  and lower(name) ~ '\.(pdf|jpe?g|png)$'
  and ((select public.acces_vip()) or (select public.acces_particulier('copies')))
  and public.copie_vip_acceptee(metadata)
);

-- 4. Nom, prénom et téléphone : l'ancienne identité est gardée, pour rattacher un filigrane à son compte
create table public.profils_anciens (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  modifie_le timestamptz not null default now(),
  prenom text,
  nom text,
  telephone text
);
comment on table public.profils_anciens is 'Identité d''un compte avant chaque modification du nom, du prénom ou du téléphone (lecture réservée à l''administrateur)';
create index profils_anciens_user_id_idx on public.profils_anciens (user_id, modifie_le desc);
alter table public.profils_anciens enable row level security;
revoke all on table public.profils_anciens from public, anon, authenticated;
grant select on table public.profils_anciens to authenticated;
create policy "profils_anciens : lecture (admin)" on public.profils_anciens for select to authenticated using ((select public.est_admin()));

create or replace function public.garder_ancien_profil()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if (select count(*) from public.profils_anciens a where a.user_id = old.id and a.modifie_le > now() - interval '1 day') >= 10 then
    raise exception 'Trop de modifications de votre identité aujourd''hui. Réessayez demain.';
  end if;
  insert into public.profils_anciens (user_id, prenom, nom, telephone) values (old.id, old.prenom, old.nom, old.telephone);
  return null;
end $function$;
revoke execute on function public.garder_ancien_profil() from public, anon, authenticated;

create trigger profils_garder_ancien
after update of prenom, nom, telephone on public.profils
for each row when ((old.prenom, old.nom, old.telephone) is distinct from (new.prenom, new.nom, new.telephone))
execute function public.garder_ancien_profil();

-- C. Stockage et sauvegarde

-- Documents dont les morceaux de lecture peuvent être effacés sans gêner personne
create or replace function public.documents_dormants(p_jours integer default 14)
returns table (contenu_id bigint, fichier text)
language sql
stable security definer
set search_path to ''
as $function$
  -- 700 pages au plus : au-delà, la fonction « pages » ne peut pas refaire les morceaux dans son temps de calcul
  select d.contenu_id, d.fichier
  from public.documents_pages d
  join public.contenus c on c.id = d.contenu_id and c.fichier = d.fichier
  where d.nb <= 700
    and exists (select 1 from storage.objects o where o.bucket_id = 'exclusif' and o.name like 'pages/' || d.contenu_id::text || '/%')
    and not exists (
      select 1 from public.pages_lues l
      where l.contenu_id = d.contenu_id and l.lu_le > now() - make_interval(days => greatest(p_jours, 1))
        and not exists (select 1 from public.admins a where a.user_id = l.user_id))
  order by d.contenu_id;
$function$;
revoke execute on function public.documents_dormants(integer) from public, anon, authenticated;
grant execute on function public.documents_dormants(integer) to service_role;

-- Sauvegarde du dimanche : toutes les tables utiles à une remise en état
do $maj$
declare
  v_def text := pg_get_functiondef('sauvegardes.prendre()'::regprocedure);
  v_fin text := $t$    'copies_blanc', (select jsonb_agg(x) from public.copies_blanc x))$t$;
  v_ajout text := $t$    'copies_blanc', (select jsonb_agg(x) from public.copies_blanc x),
    -- Une fonction reçoit cent arguments au plus : les autres tables sont réunies à part
    'autres', jsonb_build_object(
      'profils_anciens', (select jsonb_agg(x) from public.profils_anciens x),
      'acces_particuliers', (select jsonb_agg(x) from public.acces_particuliers x),
      'demandes_activation', (select jsonb_agg(x) from public.demandes_activation x),
      'demandes_suppression', (select jsonb_agg(x) from public.demandes_suppression x),
      'paiements_archives', (select jsonb_agg(x) from public.paiements_archives x),
      'copies_vip', (select jsonb_agg(x) from public.copies_vip x),
      'cartes_articles', (select jsonb_agg(x) from public.cartes_articles x),
      'cartes_progres', (select jsonb_agg(x) from public.cartes_progres x),
      'lectures', (select jsonb_agg(x) from public.lectures x),
      'pages_lues', (select jsonb_agg(x) from public.pages_lues x),
      'telechargements', (select jsonb_agg(x) from public.telechargements x),
      'documents_pages', (select jsonb_agg(x) from public.documents_pages x),
      'calendrier_concours', (select jsonb_agg(x) from public.calendrier_concours x),
      'echeances', (select jsonb_agg(x) from public.echeances x),
      'echeances_rappels', (select jsonb_agg(x) from public.echeances_rappels x),
      'emails_alertes_depuis', (select jsonb_agg(x) from public.emails_alertes_depuis x),
      'emails_campagnes', (select jsonb_agg(x) from public.emails_campagnes x),
      'emails_envoyes', (select jsonb_agg(x) from public.emails_envoyes x),
      'essai_reglages', (select jsonb_agg(x) from public.essai_reglages x),
      'prospects', (select jsonb_agg(to_jsonb(x) - 'ip') from public.prospects x),
      'temoignages_admis', (select jsonb_agg(x) from public.temoignages_admis x),
      'facebook_publications', (select jsonb_agg(x) from public.facebook_publications x),
      'tiktok_publications', (select jsonb_agg(x) from public.tiktok_publications x),
      'push_envois', (select jsonb_agg(x) from public.push_envois x),
      'sauvegardes', (select jsonb_agg(x) from public.sauvegardes x),
      'journal_admin', (select jsonb_agg(x) from public.journal_admin x)))$t$;
begin
  if position('''autres''' in v_def) = 0 then
    if (length(v_def) - length(replace(v_def, v_fin, ''))) / length(v_fin) <> 1 then
      raise exception 'sauvegardes.prendre : dernier bloc introuvable';
    end if;
    execute replace(v_def, v_fin, v_ajout);
  end if;
end $maj$;
