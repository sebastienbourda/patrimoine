// Foyer : titulaires des comptes et part de chacun selon la vue choisie.

import { HOUSEHOLD_VIEW, SHARED_OWNER, SHARED_OWNERSHIP_SHARE } from "../config.js";

/**
 * Part d'un bien comptée dans la vue choisie :
 * - vue « Foyer » : tout compte entièrement ;
 * - vue d'une personne : ses biens en entier, les biens communs pour moitié.
 */
export function createOwnerShare(viewer) {
  return (owner) => {
    if (viewer === HOUSEHOLD_VIEW || owner === viewer) return 1;
    if (owner === SHARED_OWNER) return SHARED_OWNERSHIP_SHARE;
    return 0;
  };
}

/** Titulaires possibles : chaque membre, plus « Commun ». */
export function listOwners(data) {
  return [...data.people, SHARED_OWNER];
}

/** Titulaire d'un compte-titres (le premier membre par défaut). */
export function accountOwner(data, accountName) {
  return data.accounts.find((account) => account.name === accountName)?.owner || data.people[0];
}
