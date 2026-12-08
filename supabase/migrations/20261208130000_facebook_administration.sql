-- Onglet Facebook de l'administration : modifier, reprogrammer ou annuler une publication du plan.
-- L'administrateur ne lisait que la table facebook_publications (règle de lecture). Ces deux fonctions,
-- réservées à l'administrateur, ne touchent qu'une publication qui n'est pas encore partie (programmée,
-- en erreur ou manquée) et inscrivent chaque changement dans le journal.

create or replace function public.admin_facebook_modifier(p_id bigint, p_message text, p_prevue_le timestamptz)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  avant record;
begin
  if not public.est_admin() then
    raise exception 'Accès réservé à l''administrateur' using errcode = '42501';
  end if;
  select id, titre, statut, prevue_le into avant from public.facebook_publications where id = p_id for update;
  if not found then
    raise exception 'Publication introuvable';
  end if;
  if avant.statut not in ('programmee', 'erreur', 'manquee') then
    raise exception 'Cette publication est déjà partie ou annulée : elle ne peut plus être modifiée';
  end if;
  if p_message is null or length(btrim(p_message)) = 0 then
    raise exception 'Le texte de la publication est vide';
  end if;
  if length(p_message) > 5000 then
    raise exception 'Le texte dépasse 5 000 signes';
  end if;
  if p_prevue_le is null or p_prevue_le < now() + interval '5 minutes' then
    raise exception 'Choisissez une date et une heure à venir (au moins cinq minutes)';
  end if;
  begin
    update public.facebook_publications
      set message = p_message,
          prevue_le = p_prevue_le,
          statut = 'programmee',
          erreur = null
      where id = p_id;
  exception when unique_violation then
    raise exception 'Une autre publication Facebook est déjà prévue à cette heure exacte : choisissez une autre minute';
  end;
  insert into public.journal_admin (auteur, action, objet, details)
    values (auth.uid(), 'facebook_modifiee', p_id, jsonb_build_object('titre', avant.titre, 'avant', avant.prevue_le, 'apres', p_prevue_le, 'statut_avant', avant.statut));
end $function$;

create or replace function public.admin_facebook_annuler(p_id bigint)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  avant record;
begin
  if not public.est_admin() then
    raise exception 'Accès réservé à l''administrateur' using errcode = '42501';
  end if;
  select id, titre, statut, prevue_le into avant from public.facebook_publications where id = p_id for update;
  if not found then
    raise exception 'Publication introuvable';
  end if;
  if avant.statut not in ('programmee', 'erreur', 'manquee') then
    raise exception 'Cette publication est déjà partie ou annulée';
  end if;
  update public.facebook_publications set statut = 'annulee' where id = p_id;
  insert into public.journal_admin (auteur, action, objet, details)
    values (auth.uid(), 'facebook_annulee', p_id, jsonb_build_object('titre', avant.titre, 'avant', avant.prevue_le));
end $function$;

revoke all on function public.admin_facebook_modifier(bigint, text, timestamptz) from public, anon;
revoke all on function public.admin_facebook_annuler(bigint) from public, anon;
grant execute on function public.admin_facebook_modifier(bigint, text, timestamptz) to authenticated;
grant execute on function public.admin_facebook_annuler(bigint) to authenticated;
