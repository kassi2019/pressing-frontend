<!--
  =============================================================================
  E01 — CONNEXION (par matricule)
  =============================================================================
  Page en deux parties : logo de la marque à gauche, formulaire à droite
  (sur smartphone, la partie gauche est masquée et le logo passe au-dessus du formulaire). Style doux, coins arrondis
  et ombres légères.

  Matricule + mot de passe (afficher / masquer), message d'erreur explicite
  et neutre. Le matricule est donné par le gérant lors de la création du
  compte (ex. PSC-0002). « Mot de passe oublié » : le gérant le réinitialise
  depuis Paramètres › Utilisateurs.
  =============================================================================
-->
<script setup>
import { ref } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { messageErreur } from '@/api/http'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()

const matricule = ref('')
const motDePasse = ref('')
const erreur = ref(
  route.query.motif === 'essai'
    ? "La période d'essai de votre pressing est terminée. Contactez le support pour continuer à utiliser l'application."
    : route.query.expiree ? 'Votre session a expiré. Veuillez vous reconnecter.' : '',
)
const enCours = ref(false)
const aideOubli = ref(false)

async function seConnecter() {
  erreur.value = ''
  enCours.value = true
  try {
    await store.dispatch('auth/connexion', { matricule: matricule.value, motDePasse: motDePasse.value })
    const retour = typeof route.query.retour === 'string' && route.query.retour.startsWith('/') ? route.query.retour : '/'
    router.replace(retour)
  } catch (e) {
    erreur.value = messageErreur(e)
    motDePasse.value = ''
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <div class="ecran">
    <div class="cadre">
      <!-- Partie gauche : logo de la marque -->
      <section class="cote-image">
        <img src="/marque/logo.png" alt="PRESSING SMART CI — Propreté, Élégance, Confiance" width="640" height="503" />
        <div class="legende">
          <h2>Chaque vêtement, suivi de bout en bout</h2>
          <p>QR Code par commande et par vêtement, suivi de production par scan, caisse et tickets 80 mm.</p>
        </div>
      </section>
      <!-- Partie droite : formulaire -->
      <section class="cote-formulaire">
        <div class="marque">
          <img src="/marque/logo.png" alt="PRESSING SMART CI — Propreté, Élégance, Confiance" width="210" height="165" />
        </div>

        <form @submit.prevent="seConnecter">
          <h1>Bienvenue</h1>
          <p class="sous-titre">Connectez-vous avec votre matricule pour accéder à votre espace.</p>

          <div v-if="erreur" class="message-erreur" role="alert">{{ erreur }}</div>

          <div class="champ">
            <label for="matricule">Matricule</label>
            <input id="matricule" v-model="matricule" class="mono" autocomplete="username" placeholder="ex. PSC-0001"
                   autocapitalize="characters" required autofocus />
          </div>
          <div class="champ">
            <label for="mdp">Mot de passe</label>
            <ChampMotDePasse id="mdp" v-model="motDePasse" placeholder="Votre mot de passe" />
          </div>

          <button class="btn bloc bouton-connexion" type="submit" :disabled="enCours">
            {{ enCours ? 'Connexion…' : 'Se connecter' }}
          </button>

          <button type="button" class="lien-oubli" @click="aideOubli = !aideOubli">Mot de passe oublié ?</button>
          <p v-if="aideOubli" class="aide-oubli">
            Pour des raisons de sécurité, demandez à votre gérant de réinitialiser votre mot de passe
            (Paramètres › Utilisateurs). Vous devrez le changer à la connexion suivante.
          </p>
        </form>

        <p class="pied">© {{ new Date().getFullYear() }} PRESSING SMART CI</p>
      </section>

    </div>
  </div>
</template>

<style scoped>
.ecran {
  min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 2rem 1rem;
  background: radial-gradient(circle at 15% 20%, #eef6fb 0, transparent 45%),
              radial-gradient(circle at 85% 80%, #e7f7f4 0, transparent 45%), #f5f8fb;
}
.cadre {
  width: 100%; max-width: 1080px; min-height: 620px; display: grid; grid-template-columns: 1.05fr 1fr;
  background: #fff; border-radius: 28px; overflow: hidden;
  box-shadow: 0 30px 60px -20px rgb(11 92 138 / 0.25), 0 12px 24px -12px rgb(15 42 61 / 0.12);
}

/* --- Droite : formulaire --- */
.cote-formulaire { display: flex; flex-direction: column; padding: 2.5rem clamp(1.5rem, 4vw, 3.5rem); }
/* Logo à droite seulement sur petit écran (à gauche sinon) */
.marque { display: none; justify-content: center; }
.marque img { width: 210px; height: auto; }
form { margin: auto; padding: 2rem 0; width: 100%; max-width: 380px; }
h1 { margin: 0; font-size: 1.85rem; }
.sous-titre { color: var(--texte-doux); margin: 0.5rem 0 1.75rem; line-height: 1.5; }
.champ input, .champ :deep(input) {
  background: #f8fafc; border-color: #e5ebf1; border-radius: 12px; min-height: 50px;
  box-shadow: inset 0 1px 2px rgb(15 23 42 / 0.04); transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
}
.champ input:focus, .champ :deep(input:focus) {
  background: #fff; outline: none; border-color: var(--primaire); box-shadow: 0 0 0 4px rgb(11 92 138 / 0.12);
}
.message-erreur {
  background: #fff4ed; color: var(--danger); border: 1px solid #fed7aa; padding: 0.75rem 1rem;
  border-radius: 12px; margin-bottom: 1.25rem; font-weight: 500;
}
.bouton-connexion {
  min-height: 52px; border-radius: 12px; margin-top: 0.5rem; font-size: 1rem;
  background: linear-gradient(135deg, #0b5c8a, #14809a);
  box-shadow: 0 10px 20px -8px rgb(11 92 138 / 0.55); transition: transform 0.15s, box-shadow 0.15s;
}
.bouton-connexion:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 14px 24px -8px rgb(11 92 138 / 0.6); }
.lien-oubli { display: block; margin: 1rem auto 0; background: none; border: none; color: var(--primaire); font: inherit; font-weight: 500; cursor: pointer; min-height: 40px; }
.lien-oubli:hover { text-decoration: underline; }
.aide-oubli { font-size: 0.88rem; color: var(--texte-doux); background: #f5f8fb; padding: 0.85rem 1rem; border-radius: 12px; margin: 0.5rem 0 0; line-height: 1.5; }
.pied { font-size: 0.8rem; color: #94a3b8; margin: 0; text-align: center; }

/* --- Gauche : logo de la marque --- */
.cote-image {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2rem;
  padding: 2.5rem; background: radial-gradient(circle at 25% 15%, #e8f0ff 0, transparent 55%),
                               radial-gradient(circle at 80% 90%, #fff1e2 0, transparent 50%), #f6f9ff;
}
.cote-image img { width: 100%; max-width: 420px; height: auto; filter: drop-shadow(0 18px 28px rgb(0 56 136 / 0.14)); }
.legende {
  text-align: center; max-width: 400px; background: rgb(255 255 255 / 0.75); backdrop-filter: blur(6px);
  padding: 1.1rem 1.4rem; border-radius: 18px; box-shadow: 0 10px 30px -12px rgb(15 42 61 / 0.2);
}
.legende h2 { margin: 0 0 0.35rem; font-size: 1.1rem; color: #0f2a3d; }
.legende p { margin: 0; color: var(--texte-doux); font-size: 0.9rem; line-height: 1.5; }

/* --- Tablette / smartphone --- */
@media (max-width: 880px) {
  .cadre { grid-template-columns: 1fr; min-height: 0; max-width: 480px; }
  .cote-image { display: none; }
  .marque { display: flex; }
  form { max-width: none; }
}
</style>
