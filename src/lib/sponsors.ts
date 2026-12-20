import { SponsorContractDefinition } from './types';

export const CONTRACT_MIN_SALARY = 5_000_000;
export const CONTRACT_MIN_SEVERANCE = 15_000_000;

export const CONTRACT_SPONSORS: SponsorContractDefinition[] = [
  {
    id: 'apple',
    name: 'Apple',
    instantPayment: 3_000_000,
    seasonBonus: 4_500_000,
    seasonGoal: 'Fahrer-WM',
    raceBonus: 300_000,
    raceGoals: ['Rennsieg', 'Pole Position'],
    totalValue: 11_100_000,
  },
  {
    id: 'onlyfans',
    name: 'OnlyFans',
    instantPayment: 2_700_000,
    seasonBonus: 4_000_000,
    seasonGoal: '3 Rennsiege',
    raceBonus: 180_000,
    raceGoals: ['Fahrer Top 3 im Rennen', 'Fahrer Top 4 im Qualifying'],
    totalValue: 8_860_000,
  },
  {
    id: 'qatar-airways',
    name: 'QATAR Airways',
    instantPayment: 2_400_000,
    seasonBonus: 3_600_000,
    seasonGoal: '7 Podiumsplatzierungen',
    raceBonus: 160_000,
    raceGoals: ['Fahrer Top 5 im Rennen', 'Fahrer Top 7 im Qualifying'],
    totalValue: 7_920_000,
  },
  {
    id: 'microsoft',
    name: 'Microsoft',
    instantPayment: 2_100_000,
    seasonBonus: 3_200_000,
    seasonGoal: '3 Podiumsplatzierungen',
    raceBonus: 140_000,
    raceGoals: ['Fahrer Top 8 im Rennen', 'keine Strafe'],
    totalValue: 6_980_000,
  },
  {
    id: 'discord',
    name: 'DISCORD',
    instantPayment: 1_800_000,
    seasonBonus: 2_700_000,
    seasonGoal: 'Durchschnittsplatzierung P7',
    raceBonus: 120_000,
    raceGoals: ['keine Zeitstrafe', 'Q2'],
    totalValue: 5_940_000,
  },
  {
    id: 'logitech',
    name: 'Logitech',
    instantPayment: 1_600_000,
    seasonBonus: 2_300_000,
    seasonGoal: 'Durchschnittsplatzierung P10',
    raceBonus: 100_000,
    raceGoals: ['Fahrer Top 10 im Rennen', 'Fahrer nicht Letzter in Q2'],
    totalValue: 5_100_000,
  },
  {
    id: 'twitch',
    name: 'Twitch',
    instantPayment: 1_300_000,
    seasonBonus: 1_900_000,
    seasonGoal: 'Durchschnittsplatzierung P15',
    raceBonus: 85_000,
    raceGoals: ['Punkteplatzierung', 'Q2'],
    totalValue: 4_220_000,
  },
  {
    id: 'tinder',
    name: 'Tinder',
    instantPayment: 1_000_000,
    seasonBonus: 1_500_000,
    seasonGoal: 'mindestens 10 F-WM-Punkte',
    raceBonus: 65_000,
    raceGoals: ['Fahrer Top 18 im Rennen + Qualifying'],
    totalValue: 3_280_000,
  },
  {
    id: 'armani',
    name: 'Armani',
    instantPayment: 700_000,
    seasonBonus: 1_000_000,
    seasonGoal: 'mindestens 8 F-WM-Punkte',
    raceBonus: 45_000,
    raceGoals: ['Fahrer nicht Letzter im Qualifying + Rennen'],
    totalValue: 2_240_000,
  },
  {
    id: 'louis-vuitton',
    name: 'Louis Vuitton',
    instantPayment: 400_000,
    seasonBonus: 600_000,
    seasonGoal: 'mindestens 5 F-WM-Punkte',
    raceBonus: 30_000,
    raceGoals: ['Fahrer nicht DNF/DSQ'],
    totalValue: 1_360_000,
  },
];

export function getSponsorById(id?: string): SponsorContractDefinition | undefined {
  if (!id) return undefined;
  return CONTRACT_SPONSORS.find((s) => s.id === id);
}
