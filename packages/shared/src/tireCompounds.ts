/**
 * Central tire-compound table.
 *
 * Pacejka B/C/D/E is the only authored grip source. Thermal, pressure, wear and
 * surface effects scale the forces derived from this table; they do not define
 * a second mu or a separate peak-slip set. Car JSON may add a per-axle
 * `gripScale` multiplier, which is documented as a multiplier, not a grip
 * coefficient.
 *
 * Temperatures are Celsius, pressures are kPa, slip inputs are dimensionless.
 */

import type { PacejkaCoefficients, TireCompound } from "./carDefinition";

export const TIRE_COMPOUND_IDS = ["street", "sport", "slick"] as const;

export interface TireSurfaceThermalDefinition {
  /** Temperature at which the compound gives its reference grip. */
  readonly optimalTempC: number;
  /** Half-width of the useful temperature window. */
  readonly windowC: number;
  /** Surface heat gain per unit of friction work (C per arbitrary work unit). */
  readonly heatGainPerSlip: number;
  /** Passive surface cooling per second at ambient. */
  readonly coolingPerSecond: number;
  /** Temperature above which the compound starts to grain/overheat. */
  readonly maxTempC: number;
}

export interface TireCoreThermalDefinition {
  readonly optimalTempC: number;
  /** Coupling from surface temperature into the core. */
  readonly heatTransferPerSecond: number;
  readonly coolingPerSecond: number;
  readonly maxTempC: number;
}

export interface TirePressureDefinition {
  readonly coldKPa: number;
  readonly optimalKPa: number;
  /** Grip scale change per kPa away from the optimal pressure. */
  readonly gripSensitivityPerKPa: number;
  /** Hot-pressure rise per degree of core temperature. */
  readonly heatGainKPaPerC: number;
}

export interface TireWearDefinition {
  /** Wear fraction per second at full friction usage. */
  readonly ratePerFrictionUsage: number;
  /** Fraction of peak grip lost at wear01 = 1. */
  readonly gripLossAtFullWear: number;
  /** Multiplier applied to wear rate outside the thermal window. */
  readonly temperatureMultiplier: number;
}

export interface TireThermalDefinition {
  readonly surface: TireSurfaceThermalDefinition;
  readonly core: TireCoreThermalDefinition;
  readonly pressure: TirePressureDefinition;
  readonly wear: TireWearDefinition;
}

export interface TireCompoundDefinition {
  readonly id: TireCompound;
  readonly label: string;
  readonly pacejka: {
    readonly longitudinal: PacejkaCoefficients;
    readonly lateral: PacejkaCoefficients;
  };
  readonly rollingResistanceCoefficient: number;
  readonly relaxationLengthM: number;
  readonly thermal: TireThermalDefinition;
}

export const TIRE_COMPOUNDS: Readonly<
  Record<TireCompound, TireCompoundDefinition>
> = Object.freeze({
  street: {
    id: "street",
    label: "Street",
    pacejka: {
      longitudinal: { b: 9.5, c: 1.7, d: 0.95, e: 0.9 },
      lateral: { b: 8, c: 1.4, d: 0.9, e: 0.85 },
    },
    rollingResistanceCoefficient: 0.014,
    relaxationLengthM: 0.4,
    thermal: {
      surface: {
        optimalTempC: 75,
        windowC: 55,
        heatGainPerSlip: 0.22,
        coolingPerSecond: 0.035,
        maxTempC: 120,
      },
      core: {
        optimalTempC: 70,
        heatTransferPerSecond: 0.08,
        coolingPerSecond: 0.012,
        maxTempC: 110,
      },
      pressure: {
        coldKPa: 220,
        optimalKPa: 230,
        gripSensitivityPerKPa: 0.0012,
        heatGainKPaPerC: 0.35,
      },
      wear: {
        ratePerFrictionUsage: 0.000022,
        gripLossAtFullWear: 0.3,
        temperatureMultiplier: 1.8,
      },
    },
  },
  sport: {
    id: "sport",
    label: "Sport",
    // These are the Phase 0 Kestrel values; the central table preserves them.
    pacejka: {
      longitudinal: { b: 10.5, c: 1.65, d: 1.15, e: 0.9 },
      lateral: { b: 8.5, c: 1.35, d: 1.05, e: 0.85 },
    },
    rollingResistanceCoefficient: 0.012,
    relaxationLengthM: 0.35,
    thermal: {
      surface: {
        optimalTempC: 90,
        windowC: 50,
        heatGainPerSlip: 0.24,
        coolingPerSecond: 0.04,
        maxTempC: 145,
      },
      core: {
        optimalTempC: 82,
        heatTransferPerSecond: 0.09,
        coolingPerSecond: 0.014,
        maxTempC: 130,
      },
      pressure: {
        coldKPa: 220,
        optimalKPa: 235,
        gripSensitivityPerKPa: 0.001,
        heatGainKPaPerC: 0.38,
      },
      wear: {
        ratePerFrictionUsage: 0.000028,
        gripLossAtFullWear: 0.28,
        temperatureMultiplier: 1.6,
      },
    },
  },
  slick: {
    id: "slick",
    label: "Slick",
    pacejka: {
      longitudinal: { b: 11.5, c: 1.6, d: 1.32, e: 0.92 },
      lateral: { b: 9.5, c: 1.3, d: 1.22, e: 0.88 },
    },
    rollingResistanceCoefficient: 0.009,
    relaxationLengthM: 0.28,
    thermal: {
      surface: {
        optimalTempC: 105,
        windowC: 45,
        heatGainPerSlip: 0.28,
        coolingPerSecond: 0.045,
        maxTempC: 170,
      },
      core: {
        optimalTempC: 95,
        heatTransferPerSecond: 0.1,
        coolingPerSecond: 0.016,
        maxTempC: 150,
      },
      pressure: {
        coldKPa: 190,
        optimalKPa: 215,
        gripSensitivityPerKPa: 0.0009,
        heatGainKPaPerC: 0.4,
      },
      wear: {
        ratePerFrictionUsage: 0.000045,
        gripLossAtFullWear: 0.35,
        temperatureMultiplier: 1.4,
      },
    },
  },
});
