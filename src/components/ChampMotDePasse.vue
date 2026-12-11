<!--
  Champ mot de passe avec bouton afficher / masquer (cahier E01).
  <ChampMotDePasse v-model="motDePasse" autocomplete="current-password" />
-->
<script setup>
import { ref } from 'vue'
import Icone from './Icone.vue'

const modele = defineModel({ type: String, default: '' })
defineProps({
  id: { type: String, default: undefined },
  autocomplete: { type: String, default: 'current-password' },
  placeholder: { type: String, default: '' },
  requis: { type: Boolean, default: true },
})
const visible = ref(false)
</script>

<template>
  <div class="champ-mdp">
    <input :id="id" v-model="modele" :type="visible ? 'text' : 'password'" :autocomplete="autocomplete"
           :placeholder="placeholder" :required="requis" />
    <button type="button" class="btn-icone" :title="visible ? 'Masquer' : 'Afficher'" @click="visible = !visible">
      <Icone :nom="visible ? 'oeilBarre' : 'oeil'" />
    </button>
  </div>
</template>

<style scoped>
.champ-mdp { position: relative; }
.champ-mdp input { width: 100%; padding-right: 3rem; }
.champ-mdp button { position: absolute; right: 0.25rem; top: 50%; transform: translateY(-50%); }
</style>
