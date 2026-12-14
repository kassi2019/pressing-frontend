/**
 * =============================================================================
 * BOÎTES DE DIALOGUE (SweetAlert2)
 * =============================================================================
 *     if (await confirmer('Suspendre ce pressing ?')) { ... }
 *     const motif = await demanderTexte('Motif de la suspension');
 *     await informer('Matricule créé', 'PSC-0006');
 * Cahier E07 : « confirmation avant changement irréversible ».
 * =============================================================================
 */
import Swal from 'sweetalert2'

const base = Swal.mixin({
  confirmButtonColor: '#0b5c8a',
  cancelButtonColor: '#6b7280',
  confirmButtonText: 'Confirmer',
  cancelButtonText: 'Annuler',
  reverseButtons: true,
  // Comme les fenêtres modales : un clic à côté ne ferme pas (ex. matricule affiché)
  allowOutsideClick: false,
})

export async function confirmer(titre, texte = '', { danger = false, bouton = 'Confirmer' } = {}) {
  const r = await base.fire({
    title: titre,
    text: texte,
    icon: danger ? 'warning' : 'question',
    showCancelButton: true,
    confirmButtonText: bouton,
    confirmButtonColor: danger ? '#c2410c' : '#0b5c8a',
  })
  return r.isConfirmed
}

/** Demande un texte obligatoire (ex. un motif). Renvoie null si annulé. */
export async function demanderTexte(titre, { placeholder = '', bouton = 'Valider' } = {}) {
  const r = await base.fire({
    title: titre,
    input: 'textarea',
    inputPlaceholder: placeholder,
    showCancelButton: true,
    confirmButtonText: bouton,
    inputValidator: (v) => (!v || !v.trim() ? 'Ce champ est obligatoire' : undefined),
  })
  return r.isConfirmed ? r.value.trim() : null
}

export function informer(titre, texte = '', icone = 'success') {
  return base.fire({ title: titre, html: texte, icon: icone, confirmButtonText: 'OK' })
}

/** Échappe un texte saisi par un utilisateur avant de l'insérer dans du HTML. */
export const echapper = (texte) =>
  String(texte ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
