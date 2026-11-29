-- Suppression du compte à la demande de l'abonné (rubrique « Mon compte » de l'espace abonnés).
-- L'abonné envoie sa demande ; l'administrateur l'exécute depuis l'onglet Abonnés (au plus tard 30 jours après,
-- comme l'annonce la politique de confidentialité). La suppression efface le compte et tout ce qui s'y rattache
-- (profil, lectures, progression, connexions, e-mails envoyés, accès offert, notifications, copies du mois).
-- Pour la comptabilité, les paiements du compte sont d'abord recopiés dans paiements_archives, sans nom, sans
-- coordonnées et sans identifiant (dates, montant, moyen de paiement, mention VIP).

create table if not exists public.paiements_archives (
  id bigint generated always as identity primary key,
  debut date, fin date, montant integer, moyen text, vip boolean, paye_le timestamptz,
  archive_le timestamptz not null default now()
);
alter table public.paiements_archives enable row level security;
create policy "paiements_archives : lecture (admin)" on public.paiements_archives for select to authenticated
  using ((select public.est_admin()));
revoke insert, update, delete, truncate on public.paiements_archives from anon, authenticated;

create table if not exists public.demandes_suppression (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  cree_le timestamptz not null default now(),
  motif text check (motif is null or length(motif) <= 500),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'faite', 'annulee')),
  traitee_le timestamptz
);
create unique index if not exists demandes_suppression_une_en_attente on public.demandes_suppression (user_id) where statut = 'en_attente';
alter table public.demandes_suppression enable row level security;
create policy "demandes_suppression : lecture (titulaire, admin)" on public.demandes_suppression for select to authenticated
  using (user_id = (select auth.uid()) or (select public.est_admin()));
revoke insert, update, delete, truncate on public.demandes_suppression from anon, authenticated;

-- Demande de l'abonné (une seule en attente à la fois)
create or replace function public.demander_suppression_compte(p_motif text default null)
returns bigint language plpgsql security definer set search_path to '' as $$
declare v_id bigint;
begin
  if auth.uid() is null then raise exception 'Connexion requise' using errcode = '42501'; end if;
  if exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'Un compte administrateur ne se supprime pas ici.' using errcode = '42501';
  end if;
  select id into v_id from public.demandes_suppression where user_id = auth.uid() and statut = 'en_attente';
  if v_id is not null then return v_id; end if;
  insert into public.demandes_suppression (user_id, motif) values (auth.uid(), nullif(btrim(coalesce(p_motif, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- L'abonné change d'avis
create or replace function public.annuler_suppression_compte()
returns void language sql security definer set search_path to '' as $$
  update public.demandes_suppression set statut = 'annulee', traitee_le = now()
  where user_id = auth.uid() and statut = 'en_attente';
$$;

-- Exécution par l'administrateur (les fichiers des copies du mois sont effacés avant par l'administration,
-- par l'interface de stockage, l'effacement direct dans storage.objects étant refusé en SQL)
create or replace function public.admin_supprimer_compte_demande(p_user uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'Accès réservé à l''administrateur' using errcode = '42501'; end if;
  if exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'Un compte administrateur ne peut pas être supprimé ici' using errcode = '42501';
  end if;
  if not exists (select 1 from public.demandes_suppression where user_id = p_user and statut = 'en_attente') then
    raise exception 'Aucune demande de suppression en attente pour ce compte.';
  end if;
  insert into public.paiements_archives (debut, fin, montant, moyen, vip, paye_le)
  select debut, fin, montant, moyen, vip, cree_le from public.abonnements where user_id = p_user and supprime_le is null;
  -- Le profil, les abonnements, les demandes d'activation, les copies, les lectures et le reste suivent par cascade
  delete from auth.users where id = p_user;
  update public.demandes_suppression set statut = 'faite', traitee_le = now(), motif = null
  where user_id = p_user and statut = 'en_attente';
  insert into public.journal_admin (auteur, action, details)
  values (auth.uid(), 'compte_supprime_demande', jsonb_build_object('demande', 'suppression à la demande de l''abonné'));
end $$;

revoke execute on function public.demander_suppression_compte(text), public.annuler_suppression_compte(),
  public.admin_supprimer_compte_demande(uuid) from public, anon;
grant execute on function public.demander_suppression_compte(text), public.annuler_suppression_compte(),
  public.admin_supprimer_compte_demande(uuid) to authenticated;
