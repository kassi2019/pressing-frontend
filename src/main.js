/**
 * =============================================================================
 * POINT D'ENTRÉE DU FRONTEND — PRESSING SMART CI
 * =============================================================================
 * Crée l'application Vue, branche le store (Vuex) et le routeur, puis
 * l'affiche dans <div id="app"> (index.html).
 * =============================================================================
 */
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import store from './store'
import './style.css'

createApp(App).use(store).use(router).mount('#app')
