import type { Driver, FinanceTransaction, Penalty, Race, RaceResultEntry, Season, Team } from './types';

export interface PrizeTier {
  position: number;
  amount: number;
}

export interface TeamSponsorRule {
  id: string;
  name: string;
  upfrontPayment: number;
  seasonGoalBonus: number;
  raceGoalBonus: number;
  /** Gesamtbetrag bei 12 Rennen (Sofortzahlung + Saisonziel + 12 * Rennziel) */
  totalMax: number;
  seasonGoal: string;
  raceGoals: string[];
}

export const SPONSOR_DEADLINE_RULE_TEXT =
  'Jeder Fahrersponsor muss vor dem ersten gefahrenen Rennen des Fahrers eingetragen sein, sonst ist er nicht gültig (bei Verträgen direkt im Vertrag, bei Leihfahrern bei der Buchung). Bei verspäteter Nachmeldung kann der Admin den Sponsor manuell freigeben.';

export interface EngineSupplierRule {
  id: string;
  name: string;
  cost: number;
}

/** Preisgelder für die Endplatzierung in der Konstrukteurs-WM (P1–P11) */
export const KWM_PRIZE_MONEY: PrizeTier[] = [
  { position: 1, amount: 145_000_000 },
  { position: 2, amount: 135_000_000 },
  { position: 3, amount: 125_000_000 },
  { position: 4, amount: 115_000_000 },
  { position: 5, amount: 105_000_000 },
  { position: 6, amount: 95_000_000 },
  { position: 7, amount: 85_000_000 },
  { position: 8, amount: 75_000_000 },
  { position: 9, amount: 65_000_000 },
  { position: 10, amount: 55_000_000 },
  { position: 11, amount: 45_000_000 },
];

/** Preisgelder für die Endplatzierung in der Fahrer-WM (P1–P22) */
export const FWM_PRIZE_MONEY: PrizeTier[] = [
  { position: 1, amount: 35_000_000 },
  { position: 2, amount: 25_000_000 },
  { position: 3, amount: 23_700_000 },
  { position: 4, amount: 22_400_000 },
  { position: 5, amount: 21_100_000 },
  { position: 6, amount: 19_800_000 },
  { position: 7, amount: 18_500_000 },
  { position: 8, amount: 17_200_000 },
  { position: 9, amount: 15_900_000 },
  { position: 10, amount: 14_600_000 },
  { position: 11, amount: 13_300_000 },
  { position: 12, amount: 12_000_000 },
  { position: 13, amount: 10_700_000 },
  { position: 14, amount: 9_400_000 },
  { position: 15, amount: 8_100_000 },
  { position: 16, amount: 6_800_000 },
  { position: 17, amount: 5_500_000 },
  { position: 18, amount: 4_200_000 },
  { position: 19, amount: 2_900_000 },
  { position: 20, amount: 1_600_000 },
  { position: 21, amount: 1_000_000 },
  { position: 22, amount: 700_000 },
];

export const FWM_PRIZE_RULE_TEXT =
  'Das Preisgeld für die F-WM-Platzierung erhält das Team, für den der Fahrer fest angestellt war. Sollte der Fahrer ein Free Agent gewesen sein, so wird das Preisgeld unter den Teams anteilsmäßig aufgeteilt, für die der Fahrer im Laufe der Saison tätig war.';

/** Fair Drive Bonus & Strafgebühr (2 Ligen: 99 Mio. €, 1 Liga ab 03/26: 49 Mio. €) */
export const FAIR_DRIVE_BONUS = 99_000_000;
export const FAIR_DRIVE_BONUS_SINGLE_LEAGUE = 49_000_000;
export const FAIR_DRIVE_PENALTY_FEE = 1_000_000;
export const FAIR_DRIVE_RULE_TEXT =
  'Das Team zahlt für jede Strafe seiner Fahrer (durch Klagen oder Ingame-Zeitstrafen) 1.000.000 €. Der Basis-Bonus beträgt 49.000.000 € bei 1 Liga (ab 03/26) bzw. 99.000.000 € bei 2 Ligen (02/26).';

export function getFairDriveBonusForDivisions(divisionCount: number): number {
  return divisionCount > 1 ? FAIR_DRIVE_BONUS : FAIR_DRIVE_BONUS_SINGLE_LEAGUE;
}

/** Teamsponsoren-Übersicht (10 Sponsoren inkl. Saisonziel & Rennzielen, Gesamt für 12 Rennen) */
export const TEAM_SPONSORS: TeamSponsorRule[] = [
  {
    id: 'apple',
    name: 'Apple',
    upfrontPayment: 30_000_000,
    seasonGoalBonus: 70_000_000,
    raceGoalBonus: 4_500_000,
    totalMax: 154_000_000,
    seasonGoal: 'Team- und Fahrer-WM',
    raceGoals: ['beide Fahrer auf Podium', 'Pole im Qualifying'],
  },
  {
    id: 'onlyfans',
    name: 'OnlyFans',
    upfrontPayment: 30_000_000,
    seasonGoalBonus: 70_000_000,
    raceGoalBonus: 3_900_000,
    totalMax: 146_800_000,
    seasonGoal: 'Team- und Fahrer-WM',
    raceGoals: ['beide Fahrer Top 5 im Qualifying', 'beide Fahrer auf dem Podium'],
  },
  {
    id: 'qatar-airways',
    name: 'QATAR Airways',
    upfrontPayment: 35_000_000,
    seasonGoalBonus: 59_000_000,
    raceGoalBonus: 3_600_000,
    totalMax: 137_200_000,
    seasonGoal: 'Team-WM',
    raceGoals: ['beide Fahrer Top 5 im Rennen', 'beide Fahrer Top 7 im Qualifying'],
  },
  {
    id: 'microsoft',
    name: 'Microsoft',
    upfrontPayment: 35_000_000,
    seasonGoalBonus: 59_000_000,
    raceGoalBonus: 3_300_000,
    totalMax: 133_600_000,
    seasonGoal: 'Fahrer-WM',
    raceGoals: ['ein Fahrer Podium', 'ein Fahrer Top 10 im Rennen'],
  },
  {
    id: 'discord',
    name: 'DISCORD',
    upfrontPayment: 40_000_000,
    seasonGoalBonus: 50_000_000,
    raceGoalBonus: 3_000_000,
    totalMax: 126_000_000,
    seasonGoal: 'Team Top 3',
    raceGoals: ['ein Fahrer Top 5 im Rennen', 'ein Fahrer Top 10 im Rennen'],
  },
  {
    id: 'logitech',
    name: 'Logitech',
    upfrontPayment: 43_000_000,
    seasonGoalBonus: 45_000_000,
    raceGoalBonus: 2_800_000,
    totalMax: 121_600_000,
    seasonGoal: 'Team Top 5',
    raceGoals: ['ein Fahrer Top 10 im Rennen', 'beide Fahrer Q2'],
  },
  {
    id: 'twitch',
    name: 'Twitch',
    upfrontPayment: 45_000_000,
    seasonGoalBonus: 41_000_000,
    raceGoalBonus: 2_500_000,
    totalMax: 116_000_000,
    seasonGoal: 'Team Top 7',
    raceGoals: ['ein Fahrer Top 10 im Rennen', 'ein Fahrer Q2'],
  },
  {
    id: 'tinder',
    name: 'Tinder',
    upfrontPayment: 50_000_000,
    seasonGoalBonus: 38_000_000,
    raceGoalBonus: 2_200_000,
    totalMax: 114_400_000,
    seasonGoal: 'Team Top 9',
    raceGoals: ['beide Fahrer Top 16 im Rennen', 'beide Fahrer nicht Letzter im Qualifying'],
  },
  {
    id: 'armani',
    name: 'Armani',
    upfrontPayment: 50_000_000,
    seasonGoalBonus: 35_000_000,
    raceGoalBonus: 2_000_000,
    totalMax: 109_000_000,
    seasonGoal: 'mindestens 10 K-WM-Punkte',
    raceGoals: ['kein Fahrer Letzter', 'kein DNF/DSQ'],
  },
  {
    id: 'louis-vuitton',
    name: 'Louis Vuitton',
    upfrontPayment: 55_000_000,
    seasonGoalBonus: 32_000_000,
    raceGoalBonus: 1_800_000,
    totalMax: 108_600_000,
    seasonGoal: 'mindestens 5 K-WM-Punkte',
    raceGoals: ['kein Fahrer Letzter im Rennen', 'ein Fahrer nicht DNF/DSQ'],
  },
];

/** Motorenlieferanten & 6× Motoren Pre-Season Preise */
export const ENGINE_COST_RULE_TEXT =
  'Die 6× Motoren- und 4× Getriebe-Preise richten sich nach dem jeweiligen Lieferanten. Bei einem DNF oder DSQ fällt 1× Bolide des jeweiligen Teams an (je nach Team zwischen -1,5 Mio. € und -6,5 Mio. € in Div 1, Div 2: 50 %). Ist ein Fahrer an einem Unfall schuld, können zusätzlich die Kosten für das andere beschädigte Auto übernommen werden müssen.';

export const ENGINE_SUPPLIERS: EngineSupplierRule[] = [
  { id: 'mercedes', name: 'Mercedes', cost: -6_000_000 },
  { id: 'ferrari', name: 'Ferrari', cost: -5_800_000 },
  { id: 'rbfptr', name: 'RBFPTR', cost: -5_600_000 },
  { id: 'audi', name: 'Audi', cost: -5_400_000 },
  { id: 'honda', name: 'Honda', cost: -5_200_000 },
];

/** Getriebelieferanten (Stückpreis je Getriebe in Div 1; 4× Getriebe in Pre-Season; Div 2 = 50 %) */
export const GEARBOX_SUPPLIERS: EngineSupplierRule[] = [
  { id: 'mercedes', name: 'Mercedes', cost: -800_000 },
  { id: 'ferrari', name: 'Ferrari', cost: -700_000 },
  { id: 'rbfptr', name: 'RBFPTR', cost: -600_000 },
  { id: 'audi', name: 'Audi', cost: -500_000 },
  { id: 'honda', name: 'Honda', cost: -400_000 },
];

import { INITIAL_TEAM_SEASON_SHEETS } from './allTeamSheets';

export interface TeamPdfCostProfile {
  teamId: string;
  teamName: string;
  engineSupplier: string;
  gearboxSupplier: string;
  staffSalaryDiv1: number;
  carsCostDiv1: number;
  bolideUnitCostDiv1: number;
  enginesCostDiv1: number;
  gearboxesCostDiv1: number;
  preSeasonTotalDiv1: number;
}

/** Exakte teamspezifische Pre-Season- & DNF-Kosten aller 11 Teams (direkt aus den offiziellen Team-PDFs) */
export const TEAM_PDF_COST_PROFILES: TeamPdfCostProfile[] = Object.values(INITIAL_TEAM_SEASON_SHEETS)
  .map((s) => {
    const p1 = s.preSeasonExpenses[0];
    const bolideUnitCostDiv1 = p1.carsCount > 0 ? Math.round(p1.carsCost / p1.carsCount) : -5_500_000;
    const preSeasonTotalDiv1 = p1.staffSalary + p1.carsCost + p1.enginesCost + p1.gearboxesCost;
    return {
      teamId: s.teamId,
      teamName: s.teamName,
      engineSupplier: s.engineSupplier,
      gearboxSupplier: s.gearboxSupplier,
      staffSalaryDiv1: p1.staffSalary,
      carsCostDiv1: p1.carsCost,
      bolideUnitCostDiv1,
      enginesCostDiv1: p1.enginesCost,
      gearboxesCostDiv1: p1.gearboxesCost,
      preSeasonTotalDiv1,
    };
  })
  .sort((a, b) => a.preSeasonTotalDiv1 - b.preSeasonTotalDiv1);

export function getGearboxUnitCost(supplierName: string): number {
  const match = GEARBOX_SUPPLIERS.find(
    (g) => g.name.toLowerCase() === supplierName.trim().toLowerCase()
  );
  return match?.cost ?? GEARBOX_SUPPLIERS[0].cost;
}

export function getEngineUnitCost(supplierName: string): number {
  const match = ENGINE_SUPPLIERS.find(
    (e) => e.name.toLowerCase() === supplierName.trim().toLowerCase()
  );
  return match?.cost ?? ENGINE_SUPPLIERS[0].cost;
}

/** Liefert die exakten DNF-/DSQ-Schadenkosten pro Ausfall (1× Bolide des jeweiligen Teams & der Division) */
export function getTeamDnfUnitCost(sheet: TeamSeasonSheet, division: 1 | 2): number {
  const preDiv =
    sheet.preSeasonExpenses.find((p) => p.division === division) ?? sheet.preSeasonExpenses[0];
  if (preDiv && preDiv.carsCount > 0 && preDiv.carsCost !== 0) {
    const unit = Math.round(preDiv.carsCost / preDiv.carsCount);
    if (preDiv.division !== division && division === 2) {
      return Math.round(unit / 2);
    }
    return unit;
  }
  return division === 1 ? TEAM_COST_STANDARDS.div1.carUnitCost : TEAM_COST_STANDARDS.div2.carUnitCost;
}

/** Standard Budget Cap für die neue Saison (1 Liga): 270 Mio. € (Historie Saison 02/26: 400 Mio. €) */
export const DEFAULT_BUDGET_CAP = 270_000_000;
export const LEGACY_BUDGET_CAP = 400_000_000;

export const BUDGET_CAP_INCLUDED_ITEMS = [
  'Pre-Season: Gehälter Angestellte, Boliden, Motoren, Getriebe',
  'Season: Fahrergehälter, Strafzahlungen, DNF-Kosten, Leihen & Transfer-Ausgaben',
  'Wiederkehrend je gefahrenem Auto: Logistik, Bremsen, Reifen & Benzin',
  'Fair-Drive-Abzüge (werden zusätzlich vom 99-Mio.-Bonus abgezogen)',
  'Post-Season: Überziehung Budget Cap',
];

export const BUDGET_CAP_EXCLUDED_ITEMS = [
  'Post-Season: Auktion (z. B. Aston Martin -400 Mio. €, Audi -920 Mio. € — zählen nur auf den Kontostand, nicht ins Budget Cap)',
  'Alle Einnahmen (Preisgelder, Sponsoren, Fair-Drive-Bonus, Awards)',
];

/** Fixkosten-Sätze (Pre-Season & Wiederkehrend je Bolide / Rennen) */
export const TEAM_COST_STANDARDS = {
  div1: {
    staffSalary: -30_000_000,
    carUnitCost: -5_500_000, // 2 x Boliden = -11.000.000 €
    carsCount: 2,
    enginesCount: 6,
    gearboxUnitCost: -800_000, // 4 x Getriebe = -3.200.000 €
    gearboxesCount: 4,
    logisticsPerRace: -2_500_000,
    brakesPerRace: -25_000,
    tiresPerRace: -36_000,
    fuelPerRace: -12_000,
  },
  div2: {
    staffSalary: -15_000_000,
    carUnitCost: -2_750_000, // 2 x Boliden = -5.500.000 €
    carsCount: 2,
    enginesCount: 6,
    gearboxUnitCost: -400_000, // 4 x Getriebe = -1.600.000 €
    gearboxesCount: 4,
    logisticsPerRace: -1_250_000,
    brakesPerRace: -12_500,
    tiresPerRace: -18_000,
    fuelPerRace: -6_000,
  },
};

export interface TeamPreSeasonDivisionExpenses {
  division: 1 | 2;
  staffSalary: number;
  carsCount: number;
  carsCost: number;
  enginesCount: number;
  enginesCost: number;
  gearboxesCount: number;
  gearboxesCost: number;
}

export interface TeamBolideRecurring {
  logistics: number[];
  brakes: number[];
  tires: number[];
  fuel: number[];
}

export interface TeamDivisionSeasonSheet {
  division: 1 | 2;
  sponsorName: string;
  sponsorUpfront: number;
  /** 12-Einträge Arrays (Race 1–12), Ausgaben negativ, Einnahmen positiv */
  driver1Salary: number[];
  driver2Salary: number[];
  fairDriveDeductions: number[];
  penaltyFines: number[];
  dnfCosts: number[];
  loanExpenses: number[];
  transferExpenses: number[];
  bolide1: TeamBolideRecurring;
  bolide2: TeamBolideRecurring;
  sponsorRaceGoals: number[];
  damageIncome: number[];
  transferIncome: number[];
  loanIncome: number[];
  otherIncome: number[];
}

export interface TeamSeasonSheet {
  teamId: string;
  teamName: string;
  seasonLabel: string;
  engineSupplier: string;
  gearboxSupplier: string;
  balanceBeforeSeason: number;
  budgetCap: number;
  preSeasonExpenses: TeamPreSeasonDivisionExpenses[];
  /** Netto erhaltener Fair-Drive-Bonus (99 Mio. € abzüglich Fair-Drive-Abzüge) */
  fairDriveBonusNet: number;
  divisions: TeamDivisionSeasonSheet[];
  postSeasonExpenses: {
    budgetCapOverrun: number;
    /** Zählt NICHT gegen das Budget Cap */
    auction: number;
  };
  postSeasonIncome: {
    kwmPrize: number;
    fwmPrize: number;
    sponsorSeasonGoal: number;
    fairDriveChampionAward: number;
    driverOfTheDayAward: number;
    fastestLapAward: number;
  };
}

export const sumArr = (arr: number[]): number => arr.reduce((acc, v) => acc + v, 0);

const repeat12 = (val: number): number[] => Array.from({ length: 12 }, () => val);
const zeros12 = (): number[] => repeat12(0);

export interface TeamSheetTotals {
  preSeasonExpenseTotal: number;
  preSeasonIncomeTotal: number;
  sponsorUpfrontTotal: number;
  seasonExpenseNoFairDrive: number;
  fairDriveDeductionTotal: number;
  seasonIncomeTotal: number;
  postSeasonExpenseTotal: number;
  postSeasonIncomeTotal: number;
  totalIncome: number;
  /** Ausgaben laut Konto (ohne Fair-Drive-Abzug, da bereits mit Bonus verrechnet) */
  totalExpensesAccount: number;
  /** Ausgaben fürs Budget Cap (inkl. Fair-Drive-Abzüge, EXKL. Post-Season Auktion!) */
  budgetCapUsed: number;
  budgetCapRemaining: number;
  turnover: number;
  currentBalance: number;
}

export function computeDivisionTotals(d: TeamDivisionSeasonSheet) {
  const onceNoFd =
    sumArr(d.driver1Salary) +
    sumArr(d.driver2Salary) +
    sumArr(d.penaltyFines) +
    sumArr(d.dnfCosts) +
    sumArr(d.loanExpenses) +
    sumArr(d.transferExpenses);
  const fairDrive = sumArr(d.fairDriveDeductions);
  const b1 =
    sumArr(d.bolide1.logistics) +
    sumArr(d.bolide1.brakes) +
    sumArr(d.bolide1.tires) +
    sumArr(d.bolide1.fuel);
  const b2 =
    sumArr(d.bolide2.logistics) +
    sumArr(d.bolide2.brakes) +
    sumArr(d.bolide2.tires) +
    sumArr(d.bolide2.fuel);
  const income =
    sumArr(d.sponsorRaceGoals) +
    sumArr(d.damageIncome) +
    sumArr(d.transferIncome) +
    sumArr(d.loanIncome) +
    sumArr(d.otherIncome);
  return {
    onceNoFd,
    fairDrive,
    b1,
    b2,
    recurring: b1 + b2,
    expensesNoFd: onceNoFd + b1 + b2,
    income,
  };
}

export function computeTeamSheetTotals(sheet: TeamSeasonSheet): TeamSheetTotals {
  const preSeasonExpenseTotal = sheet.preSeasonExpenses.reduce(
    (sum, p) => sum + p.staffSalary + p.carsCost + p.enginesCost + p.gearboxesCost,
    0
  );
  const sponsorUpfrontTotal = sheet.divisions.reduce((sum, d) => sum + d.sponsorUpfront, 0);
  const preSeasonIncomeTotal = sheet.fairDriveBonusNet + sponsorUpfrontTotal;

  let seasonExpenseNoFairDrive = 0;
  let fairDriveDeductionTotal = 0;
  let seasonIncomeTotal = 0;

  for (const d of sheet.divisions) {
    const dt = computeDivisionTotals(d);
    seasonExpenseNoFairDrive += dt.expensesNoFd;
    fairDriveDeductionTotal += dt.fairDrive;
    seasonIncomeTotal += dt.income;
  }

  const postSeasonExpenseTotal =
    sheet.postSeasonExpenses.budgetCapOverrun + sheet.postSeasonExpenses.auction;
  const postSeasonIncomeTotal =
    sheet.postSeasonIncome.kwmPrize +
    sheet.postSeasonIncome.fwmPrize +
    sheet.postSeasonIncome.sponsorSeasonGoal +
    sheet.postSeasonIncome.fairDriveChampionAward +
    sheet.postSeasonIncome.driverOfTheDayAward +
    sheet.postSeasonIncome.fastestLapAward;

  const totalIncome = preSeasonIncomeTotal + seasonIncomeTotal + postSeasonIncomeTotal;
  const totalExpensesAccount =
    preSeasonExpenseTotal + seasonExpenseNoFairDrive + postSeasonExpenseTotal;
  // WICHTIG: Fair-Drive-Abzüge zählen ins Budget Cap, Post-Season Auktion zählt NICHT ins Budget Cap!
  const budgetCapUsed =
    preSeasonExpenseTotal +
    seasonExpenseNoFairDrive +
    sheet.postSeasonExpenses.budgetCapOverrun +
    fairDriveDeductionTotal;
  const budgetCapRemaining = sheet.budgetCap + budgetCapUsed;
  const turnover = totalIncome + totalExpensesAccount;
  const currentBalance = Math.round((sheet.balanceBeforeSeason + turnover) * 100) / 100;

  return {
    preSeasonExpenseTotal,
    preSeasonIncomeTotal,
    sponsorUpfrontTotal,
    seasonExpenseNoFairDrive,
    fairDriveDeductionTotal,
    seasonIncomeTotal,
    postSeasonExpenseTotal,
    postSeasonIncomeTotal,
    totalIncome,
    totalExpensesAccount,
    budgetCapUsed,
    budgetCapRemaining,
    turnover,
    currentBalance,
  };
}

/** Prüft, ob ein Bolide in Rennen `raceIdx` (0–11) eingesetzt wurde */
export function didBolideRace(bolide: TeamBolideRecurring, raceIdx: number): boolean {
  return (
    bolide.logistics[raceIdx] !== 0 ||
    bolide.brakes[raceIdx] !== 0 ||
    bolide.tires[raceIdx] !== 0 ||
    bolide.fuel[raceIdx] !== 0
  );
}

/** Setzt Logistik, Bremsen, Reifen & Benzin eines Boliden für Rennen `raceIdx` auf Standard oder 0 € */
export function setBolideRaceActive(
  bolide: TeamBolideRecurring,
  division: 1 | 2,
  raceIdx: number,
  active: boolean
): TeamBolideRecurring {
  const std = division === 1 ? TEAM_COST_STANDARDS.div1 : TEAM_COST_STANDARDS.div2;
  const next: TeamBolideRecurring = {
    logistics: [...bolide.logistics],
    brakes: [...bolide.brakes],
    tires: [...bolide.tires],
    fuel: [...bolide.fuel],
  };
  next.logistics[raceIdx] = active ? std.logisticsPerRace : 0;
  next.brakes[raceIdx] = active ? std.brakesPerRace : 0;
  next.tires[raceIdx] = active ? std.tiresPerRace : 0;
  next.fuel[raceIdx] = active ? std.fuelPerRace : 0;
  return next;
}

function createEmptyDivisionSheet(division: 1 | 2): TeamDivisionSeasonSheet {
  return {
    division,
    sponsorName: '—',
    sponsorUpfront: 0,
    driver1Salary: zeros12(),
    driver2Salary: zeros12(),
    fairDriveDeductions: zeros12(),
    penaltyFines: zeros12(),
    dnfCosts: zeros12(),
    loanExpenses: zeros12(),
    transferExpenses: zeros12(),
    bolide1: {
      logistics: zeros12(),
      brakes: zeros12(),
      tires: zeros12(),
      fuel: zeros12(),
    },
    bolide2: {
      logistics: zeros12(),
      brakes: zeros12(),
      tires: zeros12(),
      fuel: zeros12(),
    },
    sponsorRaceGoals: zeros12(),
    damageIncome: zeros12(),
    transferIncome: zeros12(),
    loanIncome: zeros12(),
    otherIncome: zeros12(),
  };
}

/**
 * Erstellt eine neue Saison-Vorlage (Standard: 1 Liga mit 270 Mio. € Budget Cap & 49 Mio. € Fair-Drive-Bonus)
 * unter exakter Übernahme der teamspezifischen Pre-Season-Fixkosten (Gehälter, Boliden, Motoren, Getriebe)
 * sowie des End-Kontostands der Vorsaison.
 */
export function createNewSingleLeagueSheet(
  prev: TeamSeasonSheet,
  seasonLabel = 'Neue Saison (1 Liga)',
  divisionCount = 1
): TeamSeasonSheet {
  const prevTotals = computeTeamSheetTotals(prev);
  const eng =
    ENGINE_SUPPLIERS.find(
      (e) => e.name.toLowerCase() === prev.engineSupplier.toLowerCase()
    ) ?? ENGINE_SUPPLIERS[0];
  const d1 = TEAM_COST_STANDARDS.div1;
  const d2 = TEAM_COST_STANDARDS.div2;
  const prevDiv1 = prev.preSeasonExpenses.find((p) => p.division === 1) ?? prev.preSeasonExpenses[0];
  const prevDiv2 = prev.preSeasonExpenses.find((p) => p.division === 2);

  const div1PreSeason: TeamPreSeasonDivisionExpenses = prevDiv1
    ? {
        division: 1,
        staffSalary: prevDiv1.staffSalary,
        carsCount: prevDiv1.carsCount,
        carsCost: prevDiv1.carsCost,
        enginesCount: prevDiv1.enginesCount,
        enginesCost: prevDiv1.enginesCost,
        gearboxesCount: prevDiv1.gearboxesCount,
        gearboxesCost: prevDiv1.gearboxesCost,
      }
    : {
        division: 1,
        staffSalary: d1.staffSalary,
        carsCount: d1.carsCount,
        carsCost: d1.carUnitCost * d1.carsCount,
        enginesCount: d1.enginesCount,
        enginesCost: eng.cost * d1.enginesCount,
        gearboxesCount: d1.gearboxesCount,
        gearboxesCost: d1.gearboxUnitCost * d1.gearboxesCount,
      };

  const preSeasonExpenses: TeamPreSeasonDivisionExpenses[] = [div1PreSeason];
  const divisions: TeamDivisionSeasonSheet[] = [createEmptyDivisionSheet(1)];

  if (divisionCount > 1) {
    preSeasonExpenses.push(
      prevDiv2
        ? {
            division: 2,
            staffSalary: prevDiv2.staffSalary,
            carsCount: prevDiv2.carsCount,
            carsCost: prevDiv2.carsCost,
            enginesCount: prevDiv2.enginesCount,
            enginesCost: prevDiv2.enginesCost,
            gearboxesCount: prevDiv2.gearboxesCount,
            gearboxesCost: prevDiv2.gearboxesCost,
          }
        : {
            division: 2,
            staffSalary: Math.round(div1PreSeason.staffSalary / 2),
            carsCount: d2.carsCount,
            carsCost: Math.round(div1PreSeason.carsCost / 2),
            enginesCount: d2.enginesCount,
            enginesCost: Math.round(div1PreSeason.enginesCost / 2),
            gearboxesCount: d2.gearboxesCount,
            gearboxesCost: Math.round(div1PreSeason.gearboxesCost / 2),
          }
    );
    divisions.push(createEmptyDivisionSheet(2));
  }

  return {
    teamId: prev.teamId,
    teamName: prev.teamName,
    seasonLabel,
    engineSupplier: eng.name,
    gearboxSupplier: prev.gearboxSupplier || eng.name,
    balanceBeforeSeason: prevTotals.currentBalance,
    budgetCap: divisionCount > 1 ? LEGACY_BUDGET_CAP : DEFAULT_BUDGET_CAP,
    preSeasonExpenses,
    fairDriveBonusNet: getFairDriveBonusForDivisions(divisionCount),
    divisions,
    postSeasonExpenses: { budgetCapOverrun: 0, auction: 0 },
    postSeasonIncome: {
      kwmPrize: 0,
      fwmPrize: 0,
      sponsorSeasonGoal: 0,
      fairDriveChampionAward: 0,
      driverOfTheDayAward: 0,
      fastestLapAward: 0,
    },
  };
}

export const TEAM_SEASON_SHEETS_STORAGE_KEY = 'racehub_team_sheets_v1';
export const TEAM_SEASON_SHEETS_BY_SEASON_KEY = 'racehub_team_sheets_by_season_v3';

export const TEAM_SEASON_SHEETS_BY_ID: Record<string, TeamSeasonSheet> =
  INITIAL_TEAM_SEASON_SHEETS;

export function cloneSheet(sheet: TeamSeasonSheet): TeamSeasonSheet {
  return JSON.parse(JSON.stringify(sheet)) as TeamSeasonSheet;
}

/** Prüft, ob die Saison ihre Finanzen direkt aus dem Saison-Kostenbogen (inkl. Pre-Season-Fixkosten) ableitet */
export function isSheetDrivenSeason(season: Season): boolean {
  return season.id !== 's02-26' && season.id !== 's01-26';
}

/**
 * Offizielle Start-Kontostände für Saison 03/26 nach den Team-Auktionen & TC-Tauschen:
 * - Audi-TC kauft Red Bull (nimmt 316.304.666,67 € mit), Red Bull-TC übernimmt Audi (500.178.500,00 €)
 * - Aston Martin-TC kauft Visa/Racing Bulls (nimmt 367.490.000,00 € mit),
 *   Racing Bulls-TC übernimmt Aston Martin (1.401.692.500,00 €)
 */
export const S03_BALANCE_BEFORE_SEASON_OVERRIDES: Record<string, number> = {
  'red-bull': 316_304_666.67,
  audi: 500_178_500,
  'racing-bulls': 367_490_000,
  'aston-martin': 1_401_692_500,
};

const S03_PRE_SWAP_BALANCES: Record<string, number> = {
  'red-bull': 500_178_500,
  audi: 316_304_666.67,
  'racing-bulls': 1_401_692_500,
  'aston-martin': 367_490_000,
};

/** Erzeugt den Standard-Kostenbogen eines Teams für eine bestimmte Saison */
export function createDefaultSheetForSeason(
  team: Pick<Team, 'id' | 'name' | 'baseBudget' | 'balance'>,
  season: Season,
  s02ReferenceSheet?: TeamSeasonSheet
): TeamSeasonSheet {
  const ref = s02ReferenceSheet ?? INITIAL_TEAM_SEASON_SHEETS[team.id];
  if (season.id === 's02-26' && ref) {
    return cloneSheet(ref);
  }
  if (ref) {
    const next = createNewSingleLeagueSheet(ref, season.name, season.divisionCount);
    if (season.id === 's01-26') {
      next.balanceBeforeSeason = ref.balanceBeforeSeason;
    } else if (
      season.id === 's03-26' &&
      Object.prototype.hasOwnProperty.call(S03_BALANCE_BEFORE_SEASON_OVERRIDES, team.id)
    ) {
      next.balanceBeforeSeason = S03_BALANCE_BEFORE_SEASON_OVERRIDES[team.id];
    }
    return next;
  }
  const d1 = TEAM_COST_STANDARDS.div1;
  const eng = ENGINE_SUPPLIERS[0];
  const divCount = season.divisionCount > 1 ? 2 : 1;
  return {
    teamId: team.id,
    teamName: team.name,
    seasonLabel: season.name,
    engineSupplier: eng.name,
    gearboxSupplier: eng.name,
    balanceBeforeSeason: team.balance ?? team.baseBudget,
    budgetCap: divCount > 1 ? LEGACY_BUDGET_CAP : DEFAULT_BUDGET_CAP,
    preSeasonExpenses: [
      {
        division: 1,
        staffSalary: d1.staffSalary,
        carsCount: d1.carsCount,
        carsCost: d1.carUnitCost * d1.carsCount,
        enginesCount: d1.enginesCount,
        enginesCost: eng.cost * d1.enginesCount,
        gearboxesCount: d1.gearboxesCount,
        gearboxesCost: d1.gearboxUnitCost * d1.gearboxesCount,
      },
    ],
    fairDriveBonusNet: getFairDriveBonusForDivisions(divCount),
    divisions: divCount > 1 ? [createEmptyDivisionSheet(1), createEmptyDivisionSheet(2)] : [createEmptyDivisionSheet(1)],
    postSeasonExpenses: { budgetCapOverrun: 0, auction: 0 },
    postSeasonIncome: {
      kwmPrize: 0,
      fwmPrize: 0,
      sponsorSeasonGoal: 0,
      fairDriveChampionAward: 0,
      driverOfTheDayAward: 0,
      fastestLapAward: 0,
    },
  };
}

function readAllSavedSeasonSheets(): Record<string, Record<string, TeamSeasonSheet>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TEAM_SEASON_SHEETS_BY_SEASON_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, TeamSeasonSheet>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadTeamSeasonSheets(): Record<string, TeamSeasonSheet> {
  const base: Record<string, TeamSeasonSheet> = {};
  for (const [id, sheet] of Object.entries(INITIAL_TEAM_SEASON_SHEETS)) {
    base[id] = cloneSheet(sheet);
  }
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(TEAM_SEASON_SHEETS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Record<string, TeamSeasonSheet>;
    for (const [id, sheet] of Object.entries(parsed)) {
      if (sheet && Array.isArray(sheet.divisions) && sheet.divisions.length > 0) {
        base[id] = sheet;
      }
    }
  } catch {
    // ignore corrupt localStorage
  }
  return base;
}

export function saveTeamSeasonSheets(sheets: Record<string, TeamSeasonSheet>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TEAM_SEASON_SHEETS_STORAGE_KEY, JSON.stringify(sheets));
  } catch {
    // ignore quota errors
  }
}

/** Lädt alle Team-Kostenbögen für die aktive Saison (mit automatischer Pre-Season-Befüllung ab 03/26) */
export function loadTeamSeasonSheetsForSeason(
  season: Season,
  teams?: Array<
    Pick<Team, 'id' | 'name' | 'baseBudget' | 'balance' | 'sponsorBySeason' | 'balanceBeforeSeasonBySeason'>
  >
): Record<string, TeamSeasonSheet> {
  const allSaved = readAllSavedSeasonSheets();
  const s02Base = loadTeamSeasonSheets();
  const s02Overrides = allSaved['s02-26'];
  if (s02Overrides) {
    for (const [id, sheet] of Object.entries(s02Overrides)) {
      if (sheet && Array.isArray(sheet.divisions) && sheet.divisions.length > 0) {
        s02Base[id] = sheet;
      }
    }
  }

  const applyCloudTeamOverrides = (target: Record<string, TeamSeasonSheet>) => {
    if (!teams) return target;
    for (const t of teams) {
      const sheet = target[t.id];
      if (!sheet) continue;
      const hasSponsorOverride = Boolean(
        t.sponsorBySeason && Object.prototype.hasOwnProperty.call(t.sponsorBySeason, season.id)
      );
      const hasBalanceOverride = Boolean(
        t.balanceBeforeSeasonBySeason &&
          Object.prototype.hasOwnProperty.call(t.balanceBeforeSeasonBySeason, season.id) &&
          Number.isFinite(t.balanceBeforeSeasonBySeason[season.id])
      );
      if (!hasSponsorOverride && !hasBalanceOverride) continue;

      const cloned = cloneSheet(sheet);
      if (hasSponsorOverride) {
        const rawName = (t.sponsorBySeason?.[season.id] ?? '').trim();
        const rule = getTeamSponsorByName(rawName);
        const nextName = rule ? rule.name : '—';
        const nextUpfront = rule ? rule.upfrontPayment : 0;
        cloned.divisions = cloned.divisions.map((div) =>
          div.division === 1 || cloned.divisions.length === 1
            ? { ...div, sponsorName: nextName, sponsorUpfront: nextUpfront }
            : div
        );
      }
      if (hasBalanceOverride) {
        cloned.balanceBeforeSeason = t.balanceBeforeSeasonBySeason![season.id];
      }
      target[t.id] = cloned;
    }
    return target;
  };

  if (season.id === 's02-26') {
    return applyCloudTeamOverrides(s02Base);
  }

  const result: Record<string, TeamSeasonSheet> = {};
  const teamIds = new Set<string>([
    ...Object.keys(INITIAL_TEAM_SEASON_SHEETS),
    ...(teams?.map((t) => t.id) ?? []),
  ]);

  for (const teamId of teamIds) {
    const teamObj = teams?.find((t) => t.id === teamId) ?? {
      id: teamId,
      name: s02Base[teamId]?.teamName ?? teamId,
      baseBudget: DEFAULT_BUDGET_CAP,
      balance: undefined,
    };
    result[teamId] = createDefaultSheetForSeason(teamObj, season, s02Base[teamId]);
  }

  const savedForSeason = allSaved[season.id];
  if (savedForSeason) {
    for (const [id, sheet] of Object.entries(savedForSeason)) {
      if (sheet && Array.isArray(sheet.divisions) && sheet.divisions.length > 0) {
        if (
          season.id === 's03-26' &&
          Object.prototype.hasOwnProperty.call(S03_BALANCE_BEFORE_SEASON_OVERRIDES, id) &&
          Math.abs(sheet.balanceBeforeSeason - S03_PRE_SWAP_BALANCES[id]) < 0.01
        ) {
          result[id] = {
            ...cloneSheet(sheet),
            balanceBeforeSeason: S03_BALANCE_BEFORE_SEASON_OVERRIDES[id],
          };
        } else {
          result[id] = sheet;
        }
      }
    }
  }

  return applyCloudTeamOverrides(result);
}

export function saveTeamSeasonSheetsForSeason(
  seasonId: string,
  sheets: Record<string, TeamSeasonSheet>
): void {
  if (typeof window === 'undefined') return;
  try {
    const allSaved = readAllSavedSeasonSheets();
    allSaved[seasonId] = sheets;
    window.localStorage.setItem(TEAM_SEASON_SHEETS_BY_SEASON_KEY, JSON.stringify(allSaved));
    if (seasonId === 's02-26') {
      saveTeamSeasonSheets(sheets);
    }
  } catch {
    // ignore quota errors
  }
}

export interface EffectiveTeamFinanceSummary {
  income: number;
  expenses: number;
  budget: number;
  turnover: number;
  balance: number;
  sheetDriven: boolean;
}

/**
 * Berechnet Einnahmen, Ausgaben (positiver Betrag), Budget, Umsatz und Kontostand
 * für ein Team in der aktiven Saison.
 * - Saison 02/26 (und Archiv 01/26): nutzt die gebuchten Saison-Transaktionen + Teamkonto.
 * - Saison 03/26 & jede neue Saison: nutzt den Saison-Kostenbogen (inkl. fester Pre-Season-Einnahmen
 *   & -Ausgaben und 270 Mio. € Budget Cap) plus eventuelle manuelle Einzelbuchungen der Saison.
 */
export function computeEffectiveTeamFinanceSummary(params: {
  team: Team;
  activeSeason: Season;
  finances: FinanceTransaction[];
  sheet?: TeamSeasonSheet;
}): EffectiveTeamFinanceSummary {
  const { team, activeSeason, finances, sheet } = params;
  const teamTxs = finances.filter(
    (tx) =>
      tx.seasonId === activeSeason.id &&
      tx.entityType === 'team' &&
      (tx.teamId === team.id || tx.driverId === `team-${team.id}`)
  );
  const txIncome = teamTxs
    .filter((tx) => tx.amount > 0)
    .reduce((sum, tx) => sum + tx.amount, 0);
  const txExpenses = teamTxs
    .filter((tx) => tx.amount < 0)
    .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);

  if (isSheetDrivenSeason(activeSeason) && sheet) {
    const totals = computeTeamSheetTotals(sheet);
    const income = totals.totalIncome + txIncome;
    const expenses = Math.abs(totals.totalExpensesAccount) + txExpenses;
    const budget = totals.budgetCapRemaining - txExpenses;
    const turnover = income - expenses;
    const balance = Math.round((sheet.balanceBeforeSeason + turnover) * 100) / 100;
    return {
      income,
      expenses,
      budget,
      turnover,
      balance,
      sheetDriven: true,
    };
  }

  const turnover = txIncome - txExpenses;
  const budget = team.baseBudget;
  const balance = team.balance ?? team.baseBudget;
  return {
    income: txIncome,
    expenses: txExpenses,
    budget,
    turnover,
    balance,
    sheetDriven: false,
  };
}

export function getTeamSponsorByName(name?: string): TeamSponsorRule | undefined {
  if (!name) return undefined;
  const norm = name.trim().toLowerCase();
  return TEAM_SPONSORS.find((s) => s.name.toLowerCase() === norm || s.id === norm);
}

/**
 * Prüft die Rennziele eines Teamsponsors anhand der Rennergebnisse des Teams.
 * Hinweis: Q2 wird bei fehlenden Qualifying-Segmentdaten über Grid-Position <= 15 angenähert.
 */
export function evaluateTeamSponsorRaceGoal(
  sponsorName: string,
  teamEntries: RaceResultEntry[],
  totalStarters: number
): boolean {
  const sponsor = getTeamSponsorByName(sponsorName);
  if (!sponsor || teamEntries.length === 0) return false;
  const both = teamEntries.length >= 2;
  const finishedOk = (e: RaceResultEntry) => !e.dnf && !e.dsq && e.finishPos > 0;
  const finSorted = teamEntries.filter(finishedOk).map((e) => e.finishPos).sort((a, b) => a - b);
  const gridSorted = teamEntries
    .filter((e) => e.gridPos > 0)
    .map((e) => e.gridPos)
    .sort((a, b) => a - b);
  const q2Limit = Math.min(15, Math.max(1, totalStarters - 5));
  const lastPos = Math.max(1, totalStarters);

  switch (sponsor.id) {
    case 'apple':
      return both && finSorted.length >= 2 && finSorted[1] <= 3 && gridSorted[0] === 1;
    case 'onlyfans':
      return (
        both &&
        gridSorted.length >= 2 &&
        gridSorted[1] <= 5 &&
        finSorted.length >= 2 &&
        finSorted[1] <= 3
      );
    case 'qatar-airways':
      return (
        both &&
        finSorted.length >= 2 &&
        finSorted[1] <= 5 &&
        gridSorted.length >= 2 &&
        gridSorted[1] <= 7
      );
    case 'microsoft':
      return (
        finSorted.length >= 1 &&
        finSorted[0] <= 3 &&
        (finSorted.length >= 2 ? finSorted[1] <= 10 : true)
      );
    case 'discord':
      return (
        finSorted.length >= 1 &&
        finSorted[0] <= 5 &&
        (finSorted.length >= 2 ? finSorted[1] <= 10 : true)
      );
    case 'logitech':
      return finSorted.length >= 1 && finSorted[0] <= 10 && both && gridSorted.length >= 2 && gridSorted[1] <= q2Limit;
    case 'twitch':
      return finSorted.length >= 1 && finSorted[0] <= 10 && gridSorted.length >= 1 && gridSorted[0] <= q2Limit;
    case 'tinder':
      return (
        both &&
        finSorted.length >= 2 &&
        finSorted[1] <= 16 &&
        gridSorted.length >= 2 &&
        gridSorted[1] < lastPos
      );
    case 'armani':
      return (
        teamEntries.every(finishedOk) &&
        teamEntries.every((e) => e.finishPos < lastPos)
      );
    case 'louis-vuitton':
      return (
        teamEntries.some(finishedOk) &&
        finSorted.every((pos) => pos < lastPos)
      );
    default:
      return false;
  }
}

export const CHAMPION_AWARD_AMOUNT = 5_000_000;

export interface SyncRacesSummary {
  racesProcessed: number;
  dnfCount: number;
  penaltiesCount: number;
  sponsorGoalsHit: number;
}

/**
 * Synchronisiert einen Team-Kostenbogen aus den realen Rennergebnissen & Strafen der aktiven Saison:
 * - Bolide 1 & 2 Logistik/Bremsen/Reifen/Benzin (0, 1 oder 2 gestartete Autos)
 * - DNF/DSQ Motorenkosten (gemäß Team-Motorpreis; bei Fremdverschulden weiterhin manuell anpassbar)
 * - Fair-Drive-Abzüge (-1 Mio. € je Ingame-Strafe oder bestätigter Klage) + Netto-Bonus
 * - Teamsponsor-Rennziele (automatisch aus Platzierungen bewertet)
 * - Post-Season Preisgelder (K-WM, F-WM inkl. Free-Agent-Aufteilung) & Champion Awards (DotD/FL/FD)
 */
export function syncTeamSheetFromRaces(
  prev: TeamSeasonSheet,
  teamId: string,
  seasonId: string,
  races: Race[],
  penalties: Penalty[],
  drivers: Driver[]
): { sheet: TeamSeasonSheet; summary: SyncRacesSummary } {
  const draft = cloneSheet(prev);

  const seasonRaces = races.filter(
    (r) =>
      r.seasonId === seasonId &&
      r.round >= 1 &&
      r.round <= 12 &&
      (r.status === 'completed' || r.results.length > 0)
  );

  let racesProcessed = 0;
  let dnfCount = 0;
  let penaltiesCount = 0;
  let sponsorGoalsHit = 0;

  for (const div of draft.divisions) {
    const divRaces = seasonRaces.filter((r) => r.division === div.division);
    const sponsor = getTeamSponsorByName(div.sponsorName);
    const dnfUnitCost = getTeamDnfUnitCost(draft, div.division);
    for (const r of divRaces) {
      const idx = r.round - 1;
      const entries = r.results.filter((res) => res.teamId === teamId);
      // 0/1/2 Autos automatisch erkennen
      div.bolide1 = setBolideRaceActive(div.bolide1, div.division, idx, entries.length >= 1);
      div.bolide2 = setBolideRaceActive(div.bolide2, div.division, idx, entries.length >= 2);

      // DNF / DSQ Boliden-Schadenkosten (teamspezifisch: 1× Bolide des jeweiligen Teams, Div 2 = 50 %)
      const dnfs = entries.filter((e) => e.dnf || e.dsq).length;
      div.dnfCosts[idx] = dnfs * dnfUnitCost;
      dnfCount += dnfs;

      // Fair Drive: Ingame-Zeitstrafen + bestätigte Klagen für dieses Rennen
      const ingamePens = entries.filter((e) => e.penaltySec > 0).length;
      const stewardPens = penalties.filter(
        (p) =>
          p.seasonId === seasonId &&
          p.raceId === r.id &&
          p.status === 'Bestätigt' &&
          entries.some((e) => e.driverId === p.driverId)
      ).length;
      const totalPens = ingamePens + stewardPens;
      div.fairDriveDeductions[idx] = totalPens * -FAIR_DRIVE_PENALTY_FEE;
      penaltiesCount += totalPens;

      // Teamsponsor-Rennziel
      if (sponsor && evaluateTeamSponsorRaceGoal(div.sponsorName, entries, r.results.length)) {
        div.sponsorRaceGoals[idx] = sponsor.raceGoalBonus;
        sponsorGoalsHit++;
      } else if (sponsor) {
        div.sponsorRaceGoals[idx] = 0;
      }

      racesProcessed++;
    }
  }

  // Fair Drive Netto-Bonus neu berechnen (49 Mio. € bei 1 Liga, 99 Mio. € bei 2 Ligen)
  const totalFdDeductions = draft.divisions.reduce(
    (s, d) => s + sumArr(d.fairDriveDeductions),
    0
  );
  const fairDriveBase = getFairDriveBonusForDivisions(draft.divisions.length);
  draft.fairDriveBonusNet = Math.max(0, fairDriveBase + totalFdDeductions);

  // K-WM & F-WM Preisgelder (wenn Rennergebnisse vorliegen)
  if (seasonRaces.length > 0) {
    const teamPts = new Map<string, number>();
    const driverPts = new Map<string, number>();
    const driverTeamRaces = new Map<string, Map<string, number>>();
    const teamDotd = new Map<string, number>();
    const teamFl = new Map<string, number>();
    const teamPens = new Map<string, number>();

    for (const r of seasonRaces) {
      for (const res of r.results) {
        teamPts.set(res.teamId, (teamPts.get(res.teamId) ?? 0) + res.points);
        driverPts.set(res.driverId, (driverPts.get(res.driverId) ?? 0) + res.points);
        const byTeam = driverTeamRaces.get(res.driverId) ?? new Map<string, number>();
        byTeam.set(res.teamId, (byTeam.get(res.teamId) ?? 0) + 1);
        driverTeamRaces.set(res.driverId, byTeam);
        if (res.dotd || r.dotdDriverId === res.driverId) {
          teamDotd.set(res.teamId, (teamDotd.get(res.teamId) ?? 0) + 1);
        }
        if (res.fastestLap || r.fastestLapDriverId === res.driverId) {
          teamFl.set(res.teamId, (teamFl.get(res.teamId) ?? 0) + 1);
        }
        if (res.penaltySec > 0) {
          teamPens.set(res.teamId, (teamPens.get(res.teamId) ?? 0) + 1);
        } else if (!teamPens.has(res.teamId)) {
          teamPens.set(res.teamId, 0);
        }
      }
    }

    // K-WM Platzierung
    const kwmStandings = Array.from(teamPts.entries()).sort((a, b) => b[1] - a[1]);
    const myKwmPos = kwmStandings.findIndex(([tid]) => tid === teamId) + 1;
    const kwmPrize = KWM_PRIZE_MONEY.find((t) => t.position === myKwmPos)?.amount ?? 0;
    draft.postSeasonIncome.kwmPrize = kwmPrize;

    // F-WM Platzierung (fest angestellt -> Stammteam; Free Agent -> anteilig nach Einsätzen!)
    const fwmStandings = Array.from(driverPts.entries()).sort((a, b) => b[1] - a[1]);
    let myFwmPrize = 0;
    fwmStandings.forEach(([dId], idx) => {
      const pos = idx + 1;
      const prize = FWM_PRIZE_MONEY.find((t) => t.position === pos)?.amount ?? 0;
      if (prize <= 0) return;
      const drv = drivers.find((d) => d.id === dId);
      if (drv && drv.status === 'Teamfahrer' && drv.teamId) {
        if (drv.teamId === teamId) myFwmPrize += prize;
      } else {
        const byTeam = driverTeamRaces.get(dId);
        if (!byTeam) return;
        const totalRuns = Array.from(byTeam.values()).reduce((s, n) => s + n, 0);
        const myRuns = byTeam.get(teamId) ?? 0;
        if (totalRuns > 0 && myRuns > 0) {
          myFwmPrize += Math.round((prize * myRuns) / totalRuns);
        }
      }
    });
    draft.postSeasonIncome.fwmPrize = myFwmPrize;

    // Champion Awards (5 Mio. € für Führenden)
    const maxDotd = Math.max(0, ...Array.from(teamDotd.values()));
    draft.postSeasonIncome.driverOfTheDayAward =
      maxDotd > 0 && (teamDotd.get(teamId) ?? 0) === maxDotd ? CHAMPION_AWARD_AMOUNT : 0;

    const maxFl = Math.max(0, ...Array.from(teamFl.values()));
    draft.postSeasonIncome.fastestLapAward =
      maxFl > 0 && (teamFl.get(teamId) ?? 0) === maxFl ? CHAMPION_AWARD_AMOUNT : 0;

    const penEntries = Array.from(teamPens.entries());
    const minPens = penEntries.length > 0 ? Math.min(...penEntries.map(([, c]) => c)) : 0;
    draft.postSeasonIncome.fairDriveChampionAward =
      penEntries.length > 0 && teamPens.has(teamId) && (teamPens.get(teamId) ?? 0) === minPens
        ? CHAMPION_AWARD_AMOUNT
        : 0;
  }

  return {
    sheet: draft,
    summary: { racesProcessed, dnfCount, penaltiesCount, sponsorGoalsHit },
  };
}

/** Summe der wiederkehrenden Betriebskosten je Bolide und Rennen (Logistik + Bremsen + Reifen + Benzin, negativ) */
export function getPerCarRaceCost(division: 1 | 2): number {
  const std = division === 1 ? TEAM_COST_STANDARDS.div1 : TEAM_COST_STANDARDS.div2;
  return std.logisticsPerRace + std.brakesPerRace + std.tiresPerRace + std.fuelPerRace;
}

export interface TeamPlannedExpensesSummary {
  /** Kosten pro Auto & Rennen in Div 1 (negativ, -2.573.000 €) */
  perCarPerRaceDiv1: number;
  /** Kosten pro Auto & Rennen in Div 2 (negativ, -1.286.500 €) */
  perCarPerRaceDiv2: number;
  /** Geplante Rennen gesamt (über alle aktiven Divisionen) */
  totalPlannedRaces: number;
  /** Davon bereits abgeschlossen */
  completedRaces: number;
  /** Davon noch offen (kommend / noch nicht gefahren) */
  remainingRaces: number;
  /** Maximale Saison-Betriebskosten wenn immer 2 Autos fahren (negativ) */
  fullSeasonTwoCarCost: number;
  /** Bereits angefallene Betriebskosten aus gefahrenen Rennen (negativ) */
  bookedOperatingExpenses: number;
  /** Noch anstehende geplante Ausgaben für offene Rennen bei 2 Autos (negativ) */
  remainingPlannedExpenses: number;
  /** Gesamte erwartete Saison-Betriebskosten = bereits angefallen + noch geplant (negativ) */
  projectedSeasonOperatingExpenses: number;
  /** Ersparnis durch nicht gefahrene Autos in abgeschlossenen Rennen (positiv >= 0) */
  savedByMissingCars: number;
  /** Anzahl nicht gefahrener Auto-Einsätze in abgeschlossenen Rennen */
  missedCarStarts: number;
  /** Voraussichtlich noch verfügbares Budget (Budget minus noch offene geplante 2-Auto-Ausgaben) */
  projectedBudgetRemaining: number;
  /** Voraussichtlicher Kontostand (Kontostand minus noch offene geplante 2-Auto-Ausgaben) */
  projectedBalance: number;
}

/**
 * Berechnet die geplanten laufenden Ausgaben (Logistik, Bremsen, Reifen, Benzin)
 * unter der Annahme, dass immer 2 Fahrzeuge pro Rennen starten.
 * Fährt in einem abgeschlossenen Rennen nur 1 (oder 0) Auto, sinken die
 * Gesamtausgaben automatisch und das voraussichtlich freie Budget steigt entsprechend.
 */
export function computePlannedOperatingCosts(params: {
  teamId: string;
  activeSeason: Season;
  races: Race[];
  currentBudgetRemaining: number;
  currentBalance: number;
  sheet?: TeamSeasonSheet;
  /** Wenn im Kostenbogen z. B. eine 1-Liga-Vorlage bearbeitet wird, deren Divisionen priorisieren */
  preferSheetDivisions?: boolean;
}): TeamPlannedExpensesSummary {
  const {
    teamId,
    activeSeason,
    races,
    currentBudgetRemaining,
    currentBalance,
    sheet,
    preferSheetDivisions = false,
  } = params;

  const perCarPerRaceDiv1 = getPerCarRaceCost(1); // -2.573.000 €
  const perCarPerRaceDiv2 = getPerCarRaceCost(2); // -1.286.500 €

  const divisionList: Array<1 | 2> =
    preferSheetDivisions && sheet && sheet.divisions.length > 0
      ? sheet.divisions.map((d) => d.division)
      : activeSeason.divisionCount > 1
        ? [1, 2]
        : [1];

  // Wenn im Detailbogen eine 1-Liga-Vorschau geladen ist, während oben noch eine 2-Div-Saison aktiv ist
  const isSheetPreviewOverride =
    preferSheetDivisions &&
    Boolean(sheet) &&
    sheet!.divisions.length !== Math.min(2, Math.max(1, activeSeason.divisionCount));

  let totalPlannedRaces = 0;
  let completedRaces = 0;
  let remainingRaces = 0;
  let fullSeasonTwoCarCost = 0;
  let bookedOperatingExpenses = 0;
  let remainingPlannedExpenses = 0;
  let savedByMissingCars = 0;
  let missedCarStarts = 0;

  for (const div of divisionList) {
    const perCar = div === 1 ? perCarPerRaceDiv1 : perCarPerRaceDiv2;
    const twoCarsPerRace = perCar * 2;
    const sheetDiv = sheet?.divisions.find((d) => d.division === div);

    const divRaces = isSheetPreviewOverride
      ? []
      : races.filter((r) => r.seasonId === activeSeason.id && r.division === div);
    const completedDivRaces = divRaces.filter((r) => r.status === 'completed');
    const upcomingDivRaces = divRaces.filter((r) => r.status === 'upcoming');

    if (divRaces.length > 0) {
      const divTotal = divRaces.length;
      totalPlannedRaces += divTotal;
      completedRaces += completedDivRaces.length;
      remainingRaces += upcomingDivRaces.length;
      fullSeasonTwoCarCost += divTotal * twoCarsPerRace;
      remainingPlannedExpenses += upcomingDivRaces.length * twoCarsPerRace;

      // Prüfe ob für eine komplett beendete Saison (0 offene Rennen) exakte Sheet-Bolidenwerte vorliegen
      const sheetHasRecurring =
        Boolean(sheetDiv) &&
        (sumArr(sheetDiv!.bolide1.logistics) !== 0 || sumArr(sheetDiv!.bolide2.logistics) !== 0);

      if (upcomingDivRaces.length === 0 && sheetDiv && sheetHasRecurring && completedDivRaces.length === 12) {
        let activeStarts = 0;
        for (let idx = 0; idx < 12; idx++) {
          if (didBolideRace(sheetDiv.bolide1, idx)) activeStarts += 1;
          if (didBolideRace(sheetDiv.bolide2, idx)) activeStarts += 1;
        }
        const dt = computeDivisionTotals(sheetDiv);
        bookedOperatingExpenses += dt.recurring;
        const missed = Math.max(0, 24 - activeStarts);
        missedCarStarts += missed;
        savedByMissingCars += missed * Math.abs(perCar);
      } else {
        for (const race of completedDivRaces) {
          const carsDriven = Math.min(
            2,
            race.results.filter((res) => res.teamId === teamId).length
          );
          const missed = Math.max(0, 2 - carsDriven);
          bookedOperatingExpenses += carsDriven * perCar;
          missedCarStarts += missed;
          savedByMissingCars += missed * Math.abs(perCar);
        }
      }
    } else {
      // Noch kein Rennkalender für diese Division (z. B. neue Saison / 270M-Vorlage) -> 12 Standard-Rennen
      const defaultSlots = 12;
      totalPlannedRaces += defaultSlots;
      fullSeasonTwoCarCost += defaultSlots * twoCarsPerRace;

      for (let idx = 0; idx < defaultSlots; idx++) {
        const b1 = sheetDiv ? didBolideRace(sheetDiv.bolide1, idx) : false;
        const b2 = sheetDiv ? didBolideRace(sheetDiv.bolide2, idx) : false;
        if (b1 || b2) {
          completedRaces += 1;
          const carsDriven = (b1 ? 1 : 0) + (b2 ? 1 : 0);
          const missed = Math.max(0, 2 - carsDriven);
          bookedOperatingExpenses += carsDriven * perCar;
          missedCarStarts += missed;
          savedByMissingCars += missed * Math.abs(perCar);
        } else {
          remainingRaces += 1;
          remainingPlannedExpenses += twoCarsPerRace;
        }
      }
    }
  }

  const projectedSeasonOperatingExpenses = bookedOperatingExpenses + remainingPlannedExpenses;
  const projectedBudgetRemaining = currentBudgetRemaining + remainingPlannedExpenses;
  const projectedBalance = Math.round((currentBalance + remainingPlannedExpenses) * 100) / 100;

  return {
    perCarPerRaceDiv1,
    perCarPerRaceDiv2,
    totalPlannedRaces,
    completedRaces,
    remainingRaces,
    fullSeasonTwoCarCost,
    bookedOperatingExpenses,
    remainingPlannedExpenses,
    projectedSeasonOperatingExpenses,
    savedByMissingCars,
    missedCarStarts,
    projectedBudgetRemaining,
    projectedBalance,
  };
}

