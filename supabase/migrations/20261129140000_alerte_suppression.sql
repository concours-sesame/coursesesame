-- Alerte e-mail à chaque administrateur quand un abonné demande la suppression de son compte (« Mon compte »),
-- comme pour les demandes d'activation. Type d'e-mail « alerte_suppression », modèle alerteSuppression de la
-- fonction emails. Une alerte par demande (clé = numéro de la demande).
alter table public.emails_envoyes drop constraint emails_envoyes_type_check,
  add constraint emails_envoyes_type_check check (type = any (array['bienvenue', 'rappel_fin', 'nouveautes', 'inactif', 'essai', 'campagne',
    'hebdo', 'alerte_demande', 'alerte_compte', 'renouvellement', 'passage_vip', 'relance_inscrit', 'acces_offert', 'alerte_suppression']));

do $migration$
declare
  d text := pg_get_functiondef('public.emails_file'::regproc);
  n text;
begin
  if position('alerte_suppression' in d) > 0 then return; end if;
  if (select count(*) from regexp_matches(d, E'\nend \\$function\\$', 'g')) <> 1 then
    raise exception 'emails_file : fin de fonction introuvable, rien n''est changé';
  end if;
  n := replace(d, E'\nend $function$', E'
  -- Alerte : demande de suppression de compte envoyée depuis « Mon compte »
  return query
    select ''alerte_suppression''::text, s.id::text, ad.user_id, u.email::text, coalesce(pa.prenom, ''''),
           jsonb_build_object(''client'', p.prenom || '' '' || p.nom, ''telephone'', p.telephone, ''motif'', s.motif,
             ''demande_le'', (s.cree_le at time zone ''Africa/Abidjan'')::date, ''limite'', ((s.cree_le at time zone ''Africa/Abidjan'')::date + 30))
    from public.demandes_suppression s
    join public.profils p on p.id = s.user_id
    cross join public.admins ad
    join auth.users u on u.id = ad.user_id
    left join public.profils pa on pa.id = ad.user_id
    where s.statut = ''en_attente'' and s.cree_le > now() - interval ''2 days''
      and not exists (select 1 from public.emails_envoyes e where e.user_id = ad.user_id and e.type = ''alerte_suppression'' and e.cle = s.id::text
        and (e.statut <> ''erreur'' or e.tentatives >= 3));
end $function$');
  execute n;
end
$migration$;
