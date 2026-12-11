<!-- Page provisoire pour les écrans pas encore développés. -->
<script setup>
import { useRoute } from 'vue-router'
import Icone from '@/components/Icone.vue'

const route = useRoute()
</script>

<template>
  <div class="carte a-venir">
    <Icone nom="chantier" class="grande" />
    <h1>{{ route.meta.titre }}</h1>
    <p>Cet écran (<strong>{{ route.meta.ecran }}</strong> du cahier des charges) sera disponible dans une prochaine étape.</p>
  </div>
</template>

<style scoped>
.a-venir { text-align: center; padding: 3rem 1.5rem; color: var(--texte-doux); }
.a-venir h1 { color: var(--texte); margin: 1rem 0 0.5rem; font-size: 1.4rem; }
.a-venir .grande { width: 56px; height: 56px; color: var(--primaire); }
</style>
