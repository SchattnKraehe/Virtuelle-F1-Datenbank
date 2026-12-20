export type RaceDistancePct = 35 | 50 | 100;

export interface F1CircuitPreset {
  id: string;
  gpName: string;
  shortName: string;
  track: string;
  countryCode: string;
  fullLaps: number;
  lengthKm: number;
  category: 'current' | 'bonus';
}

/**
 * Vollständiger Katalog aller 24 aktuellen Formel-1-Rennen
 * sowie 6 Bonus-/Klassiker-Strecken aus F1-Simulationsspielen.
 */
export const F1_CIRCUITS: F1CircuitPreset[] = [
  // === 24 Aktuelle Formel-1-Strecken ===
  {
    id: 'australia',
    gpName: 'Großer Preis von Australien',
    shortName: 'Australien',
    track: 'Albert Park Circuit',
    countryCode: 'AU',
    fullLaps: 58,
    lengthKm: 5.278,
    category: 'current',
  },
  {
    id: 'china',
    gpName: 'Großer Preis von China',
    shortName: 'China',
    track: 'Shanghai International Circuit',
    countryCode: 'CN',
    fullLaps: 56,
    lengthKm: 5.451,
    category: 'current',
  },
  {
    id: 'japan',
    gpName: 'Großer Preis von Japan',
    shortName: 'Japan',
    track: 'Suzuka International Racing Course',
    countryCode: 'JP',
    fullLaps: 53,
    lengthKm: 5.807,
    category: 'current',
  },
  {
    id: 'bahrain',
    gpName: 'Großer Preis von Bahrain',
    shortName: 'Bahrain',
    track: 'Bahrain International Circuit',
    countryCode: 'BH',
    fullLaps: 57,
    lengthKm: 5.412,
    category: 'current',
  },
  {
    id: 'saudi_arabia',
    gpName: 'Großer Preis von Saudi-Arabien',
    shortName: 'Saudi-Arabien',
    track: 'Jeddah Corniche Circuit',
    countryCode: 'SA',
    fullLaps: 50,
    lengthKm: 6.174,
    category: 'current',
  },
  {
    id: 'miami',
    gpName: 'Großer Preis von Miami',
    shortName: 'Miami',
    track: 'Miami International Autodrome',
    countryCode: 'US',
    fullLaps: 57,
    lengthKm: 5.412,
    category: 'current',
  },
  {
    id: 'imola',
    gpName: 'Großer Preis der Emilia-Romagna',
    shortName: 'Imola',
    track: 'Autodromo Enzo e Dino Ferrari (Imola)',
    countryCode: 'IT',
    fullLaps: 63,
    lengthKm: 4.909,
    category: 'current',
  },
  {
    id: 'monaco',
    gpName: 'Großer Preis von Monaco',
    shortName: 'Monaco',
    track: 'Circuit de Monaco',
    countryCode: 'MC',
    fullLaps: 78,
    lengthKm: 3.337,
    category: 'current',
  },
  {
    id: 'spain',
    gpName: 'Großer Preis von Spanien',
    shortName: 'Spanien',
    track: 'Circuit de Barcelona-Catalunya',
    countryCode: 'ES',
    fullLaps: 66,
    lengthKm: 4.657,
    category: 'current',
  },
  {
    id: 'canada',
    gpName: 'Großer Preis von Kanada',
    shortName: 'Kanada',
    track: 'Circuit Gilles-Villeneuve',
    countryCode: 'CA',
    fullLaps: 70,
    lengthKm: 4.361,
    category: 'current',
  },
  {
    id: 'austria',
    gpName: 'Großer Preis von Österreich',
    shortName: 'Österreich',
    track: 'Red Bull Ring',
    countryCode: 'AT',
    fullLaps: 71,
    lengthKm: 4.318,
    category: 'current',
  },
  {
    id: 'britain',
    gpName: 'Großer Preis von Großbritannien',
    shortName: 'Silverstone',
    track: 'Silverstone Circuit',
    countryCode: 'GB',
    fullLaps: 52,
    lengthKm: 5.891,
    category: 'current',
  },
  {
    id: 'belgium',
    gpName: 'Großer Preis von Belgien',
    shortName: 'Belgien (Spa)',
    track: 'Circuit de Spa-Francorchamps',
    countryCode: 'BE',
    fullLaps: 44,
    lengthKm: 7.004,
    category: 'current',
  },
  {
    id: 'hungary',
    gpName: 'Großer Preis von Ungarn',
    shortName: 'Ungarn',
    track: 'Hungaroring',
    countryCode: 'HU',
    fullLaps: 70,
    lengthKm: 4.381,
    category: 'current',
  },
  {
    id: 'netherlands',
    gpName: 'Großer Preis der Niederlande',
    shortName: 'Niederlande',
    track: 'Circuit Zandvoort',
    countryCode: 'NL',
    fullLaps: 72,
    lengthKm: 4.259,
    category: 'current',
  },
  {
    id: 'italy',
    gpName: 'Großer Preis von Italien',
    shortName: 'Italien (Monza)',
    track: 'Autodromo Nazionale Monza',
    countryCode: 'IT',
    fullLaps: 53,
    lengthKm: 5.793,
    category: 'current',
  },
  {
    id: 'azerbaijan',
    gpName: 'Großer Preis von Aserbaidschan',
    shortName: 'Aserbaidschan',
    track: 'Baku City Circuit',
    countryCode: 'AZ',
    fullLaps: 51,
    lengthKm: 6.003,
    category: 'current',
  },
  {
    id: 'singapore',
    gpName: 'Großer Preis von Singapur',
    shortName: 'Singapur',
    track: 'Marina Bay Street Circuit',
    countryCode: 'SG',
    fullLaps: 62,
    lengthKm: 4.94,
    category: 'current',
  },
  {
    id: 'usa',
    gpName: 'Großer Preis der USA',
    shortName: 'USA (Austin)',
    track: 'Circuit of the Americas',
    countryCode: 'US',
    fullLaps: 56,
    lengthKm: 5.513,
    category: 'current',
  },
  {
    id: 'mexico',
    gpName: 'Großer Preis von Mexiko',
    shortName: 'Mexiko',
    track: 'Autódromo Hermanos Rodríguez',
    countryCode: 'MX',
    fullLaps: 71,
    lengthKm: 4.304,
    category: 'current',
  },
  {
    id: 'brazil',
    gpName: 'Großer Preis von Brasilien',
    shortName: 'Brasilien',
    track: 'Autódromo José Carlos Pace (Interlagos)',
    countryCode: 'BR',
    fullLaps: 71,
    lengthKm: 4.309,
    category: 'current',
  },
  {
    id: 'las_vegas',
    gpName: 'Großer Preis von Las Vegas',
    shortName: 'Las Vegas',
    track: 'Las Vegas Strip Circuit',
    countryCode: 'US',
    fullLaps: 50,
    lengthKm: 6.201,
    category: 'current',
  },
  {
    id: 'qatar',
    gpName: 'Großer Preis von Katar',
    shortName: 'Katar',
    track: 'Lusail International Circuit',
    countryCode: 'QA',
    fullLaps: 57,
    lengthKm: 5.419,
    category: 'current',
  },
  {
    id: 'abu_dhabi',
    gpName: 'Großer Preis von Abu Dhabi',
    shortName: 'Abu Dhabi',
    track: 'Yas Marina Circuit',
    countryCode: 'AE',
    fullLaps: 58,
    lengthKm: 5.281,
    category: 'current',
  },

  // === Bonus- & Klassiker-Strecken ===
  {
    id: 'madrid',
    gpName: 'Großer Preis von Madrid',
    shortName: 'Madrid',
    track: 'IFEMA Madrid Circuit',
    countryCode: 'ES',
    fullLaps: 55,
    lengthKm: 5.47,
    category: 'bonus',
  },
  {
    id: 'portugal',
    gpName: 'Großer Preis von Portugal',
    shortName: 'Portugal',
    track: 'Autódromo Internacional do Algarve (Portimão)',
    countryCode: 'PT',
    fullLaps: 66,
    lengthKm: 4.653,
    category: 'bonus',
  },
  {
    id: 'france',
    gpName: 'Großer Preis von Frankreich',
    shortName: 'Frankreich',
    track: 'Circuit Paul Ricard',
    countryCode: 'FR',
    fullLaps: 53,
    lengthKm: 5.842,
    category: 'bonus',
  },
  {
    id: 'germany_hockenheim',
    gpName: 'Großer Preis von Deutschland',
    shortName: 'Hockenheim',
    track: 'Hockenheimring',
    countryCode: 'DE',
    fullLaps: 67,
    lengthKm: 4.574,
    category: 'bonus',
  },
  {
    id: 'germany_nurburgring',
    gpName: 'Großer Preis der Eifel',
    shortName: 'Nürburgring',
    track: 'Nürburgring GP-Strecke',
    countryCode: 'DE',
    fullLaps: 60,
    lengthKm: 5.148,
    category: 'bonus',
  },
  {
    id: 'turkey',
    gpName: 'Großer Preis der Türkei',
    shortName: 'Türkei',
    track: 'Istanbul Park',
    countryCode: 'TR',
    fullLaps: 58,
    lengthKm: 5.338,
    category: 'bonus',
  },
];

export const CURRENT_F1_CIRCUITS = F1_CIRCUITS.filter((c) => c.category === 'current');
export const BONUS_F1_CIRCUITS = F1_CIRCUITS.filter((c) => c.category === 'bonus');

export function getF1CircuitById(id: string): F1CircuitPreset | undefined {
  return F1_CIRCUITS.find((c) => c.id === id);
}

export function computeLapsAndDistance(
  circuit: F1CircuitPreset,
  distancePct: RaceDistancePct = 50
): { laps: number; distanceKm: number } {
  const laps = Math.max(5, Math.round((circuit.fullLaps * distancePct) / 100));
  const distanceKm = Math.round(laps * circuit.lengthKm * 10) / 10;
  return { laps, distanceKm };
}
