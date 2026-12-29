// Sélecteur d'année « ‹ 2026 › » : permet d'aller sur n'importe quelle année, même sans données.

import { currentYear } from "../utils/dates.js";
import { byId } from "../utils/dom.js";

const FIRST_YEAR = 1970;
/** On peut préparer l'année suivante (budget, revenus prévus…), pas au-delà. */
const YEARS_AHEAD = 1;

export class YearStepper {
  /**
   * @param containerId  élément qui contient les boutons [data-step] et le libellé [data-year]
   * @param onChange     appelé avec la nouvelle année quand l'utilisateur en change
   */
  constructor(containerId, { onChange } = {}) {
    this.container = byId(containerId);
    this.label = this.container.querySelector("[data-year]");
    this.previousButton = this.container.querySelector('[data-step="-1"]');
    this.nextButton = this.container.querySelector('[data-step="1"]');
    this.onChange = onChange;
    this.year = currentYear();

    this.container.addEventListener("click", (event) => {
      const button = event.target.closest("[data-step]");
      if (button) this.setYear(Number(this.year) + Number(button.dataset.step), { notify: true });
    });
    this.updateDisplay();
  }

  get lastYear() {
    return Number(currentYear()) + YEARS_AHEAD;
  }

  /** Change l'année affichée (bornée entre 1970 et l'an prochain). */
  setYear(year, { notify = false } = {}) {
    const clamped = Math.min(this.lastYear, Math.max(FIRST_YEAR, Number(year)));
    const changed = String(clamped) !== this.year;
    this.year = String(clamped);
    this.updateDisplay();
    if (changed && notify) this.onChange?.(this.year);
  }

  updateDisplay() {
    this.label.textContent = this.year;
    this.previousButton.disabled = Number(this.year) <= FIRST_YEAR;
    this.nextButton.disabled = Number(this.year) >= this.lastYear;
  }
}
