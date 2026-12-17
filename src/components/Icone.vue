<!--
  Icône SVG simple : <Icone nom="tableau" /> (taille = taille du texte).
  ➜ Pour ajouter une icône : ajouter son tracé (24x24, trait) dans TRACES.
-->
<script setup>
defineProps({ nom: { type: String, required: true } })

const TRACES = {
  tableau: 'M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z',
  plus: 'M12 5v14M5 12h14',
  ticket: 'M4 4h16v5a3 3 0 000 6v5H4v-5a3 3 0 000-6zM9 4v16',
  atelier: 'M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2',
  caisse: 'M3 7h18v13H3zM3 11h18M7 15h3M16 3H8l-1 4h10z',
  retrait: 'M20 7l-8-4-8 4 8 4 8-4zM4 7v10l8 4 8-4V7M12 11v10',
  livraison: 'M1 6h13v10H1zM14 10h4l3 3v3h-7zM5.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  alerte: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  clients: 'M16 21v-2a4 4 0 00-8 0v2M12 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M2 21v-2a4 4 0 013-3.9',
  catalogue: 'M12 3l-4 4H4L2 13l5 2v6h10v-6l5-2-2-6h-4z',
  rapport: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  boutique: 'M3 9l2-6h14l2 6M3 9v12h18V9M3 9h18M9 21v-6h6v6',
  agence: 'M12 21s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  utilisateurs: 'M17 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M10 11a4 4 0 100-8 4 4 0 000 8zM21 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  plateforme: 'M2 5h20v10H2zM8 21h8M12 15v6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  fermer: 'M6 6l12 12M18 6L6 18',
  deconnexion: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  oeil: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  oeilBarre: 'M3 3l18 18M10.6 10.6a3 3 0 004.2 4.2M9.9 4.2A10.8 10.8 0 0112 4c7 0 11 8 11 8a19 19 0 01-3.2 4.2M6.6 6.6C3.4 8.6 1 12 1 12s4 8 11 8a10.6 10.6 0 005.4-1.5',
  modifier: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z',
  cle: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 11-7.8 7.8 5.5 5.5 0 017.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
  horloge: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
  argent: 'M2 6h20v12H2zM12 15a3 3 0 100-6 3 3 0 000 6zM6 12h.01M18 12h.01',
  coche: 'M20 6L9 17l-5-5',
  photo: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 100-8 4 4 0 000 8z',
  telecharger: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  imprimante: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M6 14h12v7H6z',
  pause: 'M10 4H6v16h4zM18 4h-4v16h4z',
  chantier: 'M2 20h20M5 20V8h14v12M9 12h6M9 16h6M12 4v4',
  calendrier: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01',
  cadeau: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8S10.5 3 8 3a2.5 2.5 0 000 5M12 8s1.5-5 4-5a2.5 2.5 0 010 5',
  message: 'M21 12a8 8 0 01-11.8 7L3 21l2-6A8 8 0 1121 12z',
}
</script>

<template>
  <svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="TRACES[nom] || TRACES.chantier" />
  </svg>
</template>

<style scoped>
.icone { width: 1.25em; height: 1.25em; flex-shrink: 0; }
</style>
