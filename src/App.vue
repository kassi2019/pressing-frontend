<!--
  Composant racine : affiche la page courante.
  La page d'impression est recréée à chaque adresse (ticket → étiquettes).
  Les notifications (en haut à droite) sont gérées par notification-js :
  voir utils/notifications.js et le store « notifications ».
-->
<template>
  <router-view v-slot="{ Component, route }">
    <component :is="Component" :key="route.name === 'impression' ? route.fullPath : undefined" />
  </router-view>
</template>
