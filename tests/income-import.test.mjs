import assert from "node:assert/strict";
import { test } from "node:test";

import { findAmounts, findMonth, findPerson, parseIncomeText, parsePayslip } from "../js/core/income-import.js";

const PEOPLE = ["Sébastien", "Magalie"];

test("montants au format français et anglais", () => {
  assert.deepEqual(findAmounts("2 345,67 et 1 890,12 €").map((amount) => amount.value), [2345.67, 1890.12]);
  assert.deepEqual(findAmounts("2.345,67 2345.67 2345€").map((amount) => amount.value), [2345.67, 2345.67, 2345]);
  assert.deepEqual(findAmounts("2345 1890").map((amount) => amount.value), [2345, 1890]);
});

test("mois sous plusieurs formes", () => {
  assert.equal(findMonth("2026-11"), "2026-11");
  assert.equal(findMonth("Période du 01/11/2026 au 30/11/2026"), "2026-11");
  assert.equal(findMonth("Paie de Novembre 2026"), "2026-11");
  assert.equal(findMonth("déc. 2025"), "2025-12");
  assert.equal(findMonth("fevrier 2026"), "2026-02");
  assert.equal(findMonth("11/2026"), "2026-11");
  assert.equal(findMonth("bulletin_2026_11.pdf"), null);
});

test("personne : prénom exact ou début du prénom", () => {
  assert.equal(findPerson("M. DUPONT SEBASTIEN", PEOPLE), "Sébastien");
  assert.equal(findPerson("Mme MAGALIE X", PEOPLE), "Magalie");
  assert.equal(findPerson("aucun nom", PEOPLE), null);
  assert.equal(findPerson("SEBASTIEN DUPONT", ["Seb", "Magalie"]), "Seb");
});

test("bulletin : net imposable et net payé, cumuls ignorés", () => {
  const lines = [
    "LEROY MERLIN FRANCE",
    "M. DUPONT SEBASTIEN",
    "Date d'entrée 01/03/2019",
    "Période du 01/11/2026 au 30/11/2026",
    "Salaire de base 151,67 12,50 1 895,83",
    "Net à payer avant impôt sur le revenu 1 950,12",
    "Impôt sur le revenu prélevé à la source 2,50 % 50,30",
    "Cumul net imposable 22 345,00",
    "Net imposable 2 012,34 22 345,00",
    "NET PAYÉ EN EUROS 1 899,82",
  ];
  const result = parsePayslip(lines, { people: PEOPLE });
  assert.deepEqual(result, {
    month: "2026-11", person: "Sébastien", taxable: 2012.34, net: 1899.82, withholding: 50.3, warnings: [],
  });
});

test("bulletin : valeur sous le libellé, net à payer avant impôt en dernier recours", () => {
  const lines = ["MAGALIE", "Paie du mois de mars 2026", "Net imposable", "1 800,00", "Net à payer avant impôt", "1 750,00"];
  const result = parsePayslip(lines, { people: PEOPLE });
  assert.equal(result.month, "2026-03");
  assert.equal(result.taxable, 1800);
  assert.equal(result.net, 1750);
  assert.equal(result.warnings.length, 1);
});

test("bulletin : net imposable et son cumul sur la même ligne, libellés accentués", () => {
  const lines = [
    "Période du 01/11/2026 au 30/11/2026",
    "Net imposable 2 864,10 Cumul net imposable 23 197,10",
    "Cumul du net imposable 9 999,99 Net payé 2 731,41 €",
  ];
  const result = parsePayslip(lines, { people: PEOPLE });
  assert.equal(result.taxable, 2864.1);
  assert.equal(result.net, 2731.41);
});

test("bulletin : récapitulatif arrondi, net fiscal exact ailleurs, congés payés à côté", () => {
  // Disposition d'un bulletin réel (montants fictifs) : encadré des cumuls en euros ronds,
  // ligne des congés juste en dessous, montants exacts plus bas.
  const lines = [
    "Du 12-02-2025 au 28-02-2025",
    "BULLETIN DE PAIE",
    "DUPONT Sebastien",
    "Net à Payer 1235 Net à Payer 1235",
    "Net imposable 1290 Net imposable 1290",
    "Cumuls Mensuels Cumuls Annuels",
    "CP En cours 1.70 0.00 1.70",
    "1234,56 € NET A",
    "PAYER :",
    "NET A PAYER AU SALARIE (en euros) 1234,56",
    "Impôt sur le revenu prélevé à la source [taux personnalisé] 1289,90 0% 0,00",
    "NET A PAYER AVANT IMPOT SUR LE REVENU 1234,56",
    "Net fiscal 1289,90",
  ];
  const result = parsePayslip(lines, { people: PEOPLE });
  assert.deepEqual(result, {
    month: "2025-02", person: "Sébastien", taxable: 1289.9, net: 1234.56, withholding: 0, warnings: [],
  });
});

test("bulletin : encadrés voisins lus sur la même ligne", () => {
  // pdf.js réunit l'encadré des cumuls et celui des congés sur une ligne
  const lines = [
    "Du 01-09-2025 au 30-09-2025",
    "Net fiscal 1888,40",
    "NET A PAYER AVANT IMPOT SUR LE REVENU 1520,15",
    "NET A PAYER AU SALARIE (en euros) 1520,15",
    "Cumuls Mensuels Cumuls Annuels Congés Acquis Pris Solde NET A",
    "Net imposable 1888 Net imposable 14000 CP acquis 10.00 0.00 10.00 PAYER :",
    "Net à Payer 1520 Net à Payer 13000 CP En cours 10.00 0.00 10.00 Date de règlement 30-09-2025",
  ];
  const result = parsePayslip(lines, { people: PEOPLE });
  assert.deepEqual([result.month, result.taxable, result.net], ["2025-09", 1888.4, 1520.15]);
});

test("bulletin : seul le récapitulatif arrondi est disponible", () => {
  const lines = ["Paie de mars 2026", "Net imposable 1290", "CP En cours 1.70 0.00 1.70", "Net payé 1235"];
  const result = parsePayslip(lines, { people: PEOPLE });
  assert.equal(result.taxable, 1290);
  assert.equal(result.net, 1235);
});

test("bulletin illisible : tout est signalé", () => {
  const result = parsePayslip([""], { people: PEOPLE });
  assert.deepEqual(result.warnings, ["mois non trouvé", "net imposable non trouvé", "net versé non trouvé"]);
});

test("texte simple : format du message, avec ou sans mois", () => {
  const rows = parseIncomeText(`net imposable ------ net versé
novembre 2026 ------ 2 012,34€ ------ 1 899,82€
2 100€ ------ 1 950€`, { people: PEOPLE });
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].month, rows[0].taxable, rows[0].net], ["2026-11", 2012.34, 1899.82]);
  assert.deepEqual([rows[1].month, rows[1].taxable, rows[1].net], ["2026-12", 2100, 1950]);
});

test("texte simple : mois ; personne ; montants, et colonnes inversées", () => {
  const [row] = parseIncomeText("2026-10 ; Magalie ; 1 900,00 ; 1 700,00", { people: PEOPLE });
  assert.deepEqual([row.month, row.person, row.taxable, row.net], ["2026-10", "Magalie", 1900, 1700]);

  const [inverted] = parseIncomeText("net versé;net imposable\n1700;1900", { people: PEOPLE });
  assert.deepEqual([inverted.taxable, inverted.net, inverted.month], [1900, 1700, null]);
  assert.deepEqual(inverted.warnings, ["mois à compléter"]);
});
