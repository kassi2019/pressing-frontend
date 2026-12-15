<!--
  Fenêtre modale réutilisable.
  <FenetreModale v-if="ouverte" titre="Nouvelle agence" @fermer="ouverte = false">
    ... contenu ...
    <template #actions> <button class="btn">Enregistrer</button> </template>
  </FenetreModale>
  Fermeture : bouton ✕, bouton Annuler ou touche Échap. Un clic à côté de la
  fenêtre ne la ferme PAS (évite de perdre une saisie en cours).
  En-tête et boutons restent visibles : seul le contenu défile.

  RÈGLE DE L'APPLICATION :
    - après une CRÉATION, la fenêtre reste ouverte et affiche la réussite :
      c'est l'utilisateur qui la ferme (prop « succes ») ;
    - après une MODIFICATION, la fenêtre se ferme automatiquement.
  <FenetreModale :succes="message" autre="Ajouter une autre agence" @nouveau="..." @fermer="...">
    succes : texte de réussite ; remplace le formulaire et ses boutons par
             « Fermer » (+ « Ajouter … » si la prop « autre » est donnée).
    slot « succes » : détails à afficher sous le message (ex. matricule).
-->
<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import Icone from './Icone.vue'

defineProps({
  titre: { type: String, required: true },
  large: { type: Boolean, default: false },
  /** Message de réussite après une création (vide = formulaire affiché) */
  succes: { type: String, default: '' },
  /** Libellé du bouton pour enchaîner une nouvelle création (émet « nouveau ») */
  autre: { type: String, default: '' },
})
const emit = defineEmits(['fermer', 'nouveau'])

const surTouche = (e) => { if (e.key === 'Escape') emit('fermer') }
onMounted(() => document.addEventListener('keydown', surTouche))
onBeforeUnmount(() => document.removeEventListener('keydown', surTouche))
</script>

<template>
  <div class="fond">
    <div class="fenetre" :class="{ large }" role="dialog" aria-modal="true" :aria-label="titre">
      <header>
        <h2>{{ titre }}</h2>
        <button class="btn-icone" type="button" title="Fermer" @click="emit('fermer')"><Icone nom="fermer" /></button>
      </header>
      <div v-if="succes" class="contenu reussite" role="status">
        <div class="coche" aria-hidden="true">✓</div>
        <p class="message">{{ succes }}</p>
        <slot name="succes" />
      </div>
      <div v-else class="contenu"><slot /></div>
      <footer v-if="succes">
        <button v-if="autre" class="btn secondaire" type="button" @click="emit('nouveau')">{{ autre }}</button>
        <button class="btn" type="button" @click="emit('fermer')">Fermer</button>
      </footer>
      <footer v-else-if="$slots.actions"><slot name="actions" /></footer>
    </div>
  </div>
</template>

<style scoped>
.fond {
  position: fixed; inset: 0; z-index: 50; background: rgb(15 23 42 / 0.45);
  display: flex; align-items: flex-start; justify-content: center; padding: 5vh 1rem;
}
.fenetre {
  background: var(--surface); border-radius: var(--rayon-l); width: 100%; max-width: 560px;
  box-shadow: 0 20px 50px rgb(0 0 0 / 0.25); display: flex; flex-direction: column;
  max-height: 90vh; max-height: 90dvh;
}
.fenetre.large { max-width: 820px; }
header { display: flex; align-items: center; justify-content: space-between; padding: 1rem 1.25rem; border-bottom: 1px solid var(--bordure); }
header h2 { margin: 0; font-size: 1.15rem; }
.contenu { padding: 1.25rem; overflow-y: auto; flex: 1 1 auto; min-height: 0; }
.reussite { text-align: center; padding-block: 2rem; }
.coche {
  width: 3.25rem; height: 3.25rem; margin: 0 auto 0.85rem; border-radius: 50%;
  display: grid; place-items: center; font-size: 1.6rem; font-weight: 700;
  background: var(--succes-clair); color: var(--succes);
}
.message { margin: 0 0 0.5rem; font-size: 1.05rem; font-weight: 600; }
footer { display: flex; justify-content: flex-end; gap: 0.75rem; padding: 1rem 1.25rem; border-top: 1px solid var(--bordure); flex-wrap: wrap; }
</style>
