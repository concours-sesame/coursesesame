-- Audit de sécurité du 29 novembre 2026 (quinze scénarios d'attaque).
-- 1. Copie corrigée du mois : le stockage n'accepte que des PDF et des photos (extensions .pdf, .jpg, .jpeg, .png),
--    comme le formulaire de l'espace. Avant, le seau « exclusif » acceptait aussi vidéos et sons dans copies/<abonné>/.
drop policy if exists "exclusif : copies VIP, dépôt" on storage.objects;
create policy "exclusif : copies VIP, dépôt" on storage.objects for insert to authenticated
  with check (bucket_id = 'exclusif' and name like 'copies/' || auth.uid()::text || '/%'
              and lower(name) ~ '\.(pdf|jpe?g|png)$'
              and ((select public.acces_vip()) or (select public.acces_particulier('copies'))));

-- 2. Droits inutiles : la table acces_particuliers ne s'écrit que par la fonction admin_acces_particulier.
--    Les règles d'accès (RLS) bloquaient déjà ces écritures ; les droits sont retirés par prudence.
revoke insert, update, delete, truncate on public.acces_particuliers from anon, authenticated;

-- 3. TRUNCATE n'est jamais utilisé par le site et échappe aux règles d'accès : retiré aux rôles publics sur toutes
--    les tables du schéma public (l'interface de la base ne le propose pas, ce retrait ferme la porte par principe).
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
