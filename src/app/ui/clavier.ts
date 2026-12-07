/**
 * Raccourcis clavier des écrans d'activité, écoutés sur tout le document (pas besoin de cliquer dans l'écran
 * d'abord). Une touche est laissée au navigateur quand on tape dans un champ, avec Ctrl, Alt ou Cmd, quand un
 * autre écouteur l'a déjà prise, ou quand l'écran est inerte (une fenêtre est ouverte au-dessus).
 */

/** Un champ de saisie a le focus : les lettres et les chiffres lui reviennent. */
export function saisieEnCours(cible: EventTarget | null): boolean {
  if (!(cible instanceof HTMLElement)) return false;
  return cible.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(cible.tagName);
}

/** La touche ne concerne pas l'écran `hote`. */
export function toucheIgnoree(e: KeyboardEvent, hote: HTMLElement): boolean {
  return e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || saisieEnCours(e.target) || hote.closest('[inert]') !== null;
}

/** Espace sur un bouton ou un lien l'active déjà : le raccourci ne doit pas s'y ajouter. */
export function espaceSurCommande(e: KeyboardEvent): boolean {
  const cible = e.target;
  return cible instanceof HTMLElement && cible.closest('button, a, [role="button"], [role="switch"]') !== null;
}
