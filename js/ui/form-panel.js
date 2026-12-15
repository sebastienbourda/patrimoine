// Formulaire repliable : fermé par défaut, ouvert par son bouton « + Ajouter »
// ou pour modifier un élément existant, refermé après l'enregistrement.

import { isTouchDevice } from "../core/vault.js";
import { byId, field, fillForm } from "../utils/dom.js";

export class FormPanel {
  /**
   * @param formId       identifiant du <form>
   * @param editLabel    texte du bouton d'envoi en mode modification
   * @param onOpen       appelé après l'ouverture (ajout ou modification)
   * @param onClose      appelé après la fermeture, une fois le formulaire vidé
   */
  constructor(formId, { editLabel = "Enregistrer", onOpen, onClose } = {}) {
    this.form = byId(formId);
    this.addButton = document.querySelector(`[data-opens="${formId}"]`);
    this.submitButton = this.form.querySelector("[data-submit-label]");
    this.createLabel = this.submitButton?.textContent;
    this.editLabel = editLabel;
    this.onOpen = onOpen;
    this.onClose = onClose;
    this.editingId = null;

    this.addButton?.addEventListener("click", () => this.openForCreate());
    this.form.querySelector("[data-cancel]")?.addEventListener("click", () => this.close());
  }

  get isEditing() {
    return this.editingId !== null;
  }

  field(name) {
    return field(this.form, name);
  }

  openForCreate() {
    this.close();
    this.show();
    this.onOpen?.();
    if (!isTouchDevice) this.focusFirstField();
  }

  openForEdit(id, values) {
    this.close();
    this.editingId = id;
    fillForm(this.form, values);
    this.form.classList.add("is-editing");
    if (this.submitButton) this.submitButton.textContent = this.editLabel;
    this.show();
    this.onOpen?.();
    this.form.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  close() {
    this.form.reset();
    this.editingId = null;
    this.form.classList.remove("is-open", "is-editing");
    this.addButton?.classList.remove("is-hidden");
    if (this.submitButton) this.submitButton.textContent = this.createLabel;
    this.onClose?.();
  }

  show() {
    this.form.classList.add("is-open");
    this.addButton?.classList.add("is-hidden");
  }

  focusFirstField() {
    const firstField = this.form.querySelector("input:not([type=hidden]):not([readonly])");
    setTimeout(() => firstField?.focus(), 0);
  }
}
