/* Connexion de l'espace abonnés à Supabase.
   L'adresse du projet et la clé publique ne sont pas secrètes : elles servent seulement à joindre la base.
   La sécurité repose sur les règles d'accès de la base (supabase/migrations) : sans abonnement en cours,
   aucun contenu exclusif n'est lisible. Ne jamais placer ici la clé secrète (service_role ou sb_secret). */
// Protection contre l'affichage de l'espace abonnés et de l'administration dans le cadre d'un autre site
// (« clickjacking ») : GitHub Pages ne permet pas d'envoyer l'en-tête qui l'interdit, la page se masque et se rouvre seule.
if (window.top !== window.self) {
  document.documentElement.style.display = "none";
  try { window.top.location = window.self.location.href; } catch (e) { /* cadre d'un autre site : la page reste masquée */ }
}
const ESPACE_CONFIG = {
  url: "https://iyftcjszvnaaakirlsdd.supabase.co",
  cle: "sb_publishable_LuJ-9onygOrGouPTupJnPA_VzfefNtJ"
};
