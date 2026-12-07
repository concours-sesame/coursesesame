-- Purge de l'historique des tâches planifiées (cron.job_run_details).
-- Les tâches facebook-publications et tiktok-publications tournent toutes les cinq minutes : l'historique grossit
-- d'environ 8 600 lignes par semaine (17 Mo au 7 décembre 2026, 300 Mo par an), dans une base limitée à 500 Mo
-- par l'offre gratuite. On garde 30 jours, ce qui suffit pour repérer une tâche en échec.
select cron.schedule(
  'purge-historique-taches',
  '23 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '30 days'$$
);
