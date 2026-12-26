-- Accès associé : les plans détaillés, les documents de méthode et le recueil de corrigés de la magistrature s'ajoutent
-- aux ouvrages, fiches, QCM, vidéos et textes officiels. La règle sert aux contenus, aux fichiers et aux téléchargements.
create or replace function public.contenu_associe(p_type text, p_matiere text)
returns boolean
language sql
immutable
set search_path to ''
as $$
  select coalesce(p_type = 'video', false)
      or coalesce(p_matiere ~* '^\s*(ouvrage|fiches|qcm|texte officiel|plans|méthode|corrigé · recueil magistrature)', false);
$$;
