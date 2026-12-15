// Listes déroulantes des titulaires et des membres du foyer, présentes dans plusieurs formulaires.

import { listOwners } from "../core/household.js";
import { setSelectOptions } from "../utils/dom.js";

export function renderHouseholdOptions(data) {
  for (const select of document.querySelectorAll("[data-owner-options]")) {
    setSelectOptions(select, listOwners(data), { fallback: data.people[0] });
  }
  for (const select of document.querySelectorAll("[data-people-options]")) {
    setSelectOptions(select, data.people);
  }
}
