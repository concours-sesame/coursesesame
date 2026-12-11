-- Index des trois clés étrangères TikTok signalées par l'analyse de performance de Supabase.
-- Les huit index « jamais utilisés » sont conservés : sept couvrent une clé étrangère
-- et le dernier sert à la file des copies VIP à corriger, encore vide.
create index if not exists tiktok_compte_connecte_par_idx on public.tiktok_compte (connecte_par);
create index if not exists tiktok_etats_user_id_idx on public.tiktok_etats (user_id);
create index if not exists tiktok_publications_valide_par_idx on public.tiktok_publications (valide_par);
