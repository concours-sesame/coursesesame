-- Administration, rubrique Pilotage : capacité de l'offre gratuite et suivi des sauvegardes hors de Supabase.

-- 1. Capacité : place occupée par le stockage et par la base, détail par dossier, fichiers les plus lourds,
--    et fichiers du dossier textes/ rattachés à aucun contenu (anciennes versions d'ouvrages, en général ;
--    les archives de sources « sources-… » sont comptées à part, car elles sont gardées volontairement).
--    Limites de l'offre gratuite de Supabase au 8 décembre 2026 : 1 Go de stockage, 500 Mo de base.
create or replace function public.admin_capacite()
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  r jsonb;
begin
  if not public.est_admin() then
    raise exception 'Accès réservé à l''administrateur' using errcode = '42501';
  end if;
  with o as (
    select bucket_id, name, coalesce((metadata->>'size')::bigint, 0) as taille, created_at
    from storage.objects
  ), orphelins as (
    select o.name, o.taille, o.created_at from o
    where o.bucket_id = 'exclusif' and o.name like 'textes/%'
      and not exists (select 1 from public.contenus c where c.fichier = o.name)
  )
  select jsonb_build_object(
    'stockage', (select coalesce(sum(taille), 0) from o),
    'stockage_limite', 1073741824,
    'base', pg_database_size(current_database()),
    'base_limite', 524288000,
    'fichiers', (select count(*) from o),
    'dossiers', (select coalesce(jsonb_agg(x order by x.octets desc), '[]'::jsonb) from (
        select bucket_id || '/' || split_part(name, '/', 1) as dossier, count(*) as n, sum(taille) as octets
        from o group by 1) x),
    'gros', (select coalesce(jsonb_agg(x order by x.octets desc), '[]'::jsonb) from (
        select bucket_id || '/' || name as nom, taille as octets from o order by taille desc limit 10) x),
    'sans_contenu', (select coalesce(jsonb_agg(x order by x.octets desc), '[]'::jsonb) from (
        select name as nom, taille as octets, created_at as cree_le from orphelins
        where name not like 'textes/sources-%' order by taille desc limit 40) x),
    'sources', (select jsonb_build_object('n', count(*), 'octets', coalesce(sum(taille), 0))
        from orphelins where name like 'textes/sources-%')
  ) into r;
  return r;
end $function$;

revoke all on function public.admin_capacite() from public, anon;
grant execute on function public.admin_capacite() to authenticated;

-- 2. Sauvegardes : la tâche planifiée « Sauvegarde hebdomadaire coursesesame » (Claude, hors du site) ajoute
--    une ligne à la fin de chaque sauvegarde réussie. L'administration affiche la dernière et alerte au-delà
--    de 9 jours. Écriture réservée au propriétaire de la base (connecteur SQL) ; lecture par l'administrateur.
create table if not exists public.sauvegardes (
  id bigint generated always as identity primary key,
  faite_le timestamptz not null default now(),
  comptes integer,
  contenus integer,
  drive boolean not null default false,
  note text
);
alter table public.sauvegardes enable row level security;
create policy sauvegardes_lecture_admin on public.sauvegardes for select to authenticated using ((select public.est_admin()));
revoke all on table public.sauvegardes from anon, authenticated;
grant select on table public.sauvegardes to authenticated;

-- Sauvegardes déjà faites à la main (dossier Drive « Sauvegardes coursesesame (privé) »)
insert into public.sauvegardes (faite_le, comptes, contenus, drive, note) values
  ('2026-10-16 12:00:00+00', null, null, true, 'Sauvegarde manuelle, saisie après coup (date seule, heure inconnue)'),
  ('2026-12-07 12:00:00+00', 16, 987, true, 'Sauvegarde manuelle, saisie après coup (date seule, heure inconnue)');
