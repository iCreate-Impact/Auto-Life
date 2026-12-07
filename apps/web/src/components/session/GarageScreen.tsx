"use client";

import {
  PROTOTYPE_CAR_DEFINITION,
  SOLARIA_GP,
  SOLARIA_GP_LENGTH_M,
  SOLARIA_PRACTICE_RULES,
  TIRE_COMPOUNDS,
  createDefaultSetup,
  type CarSetup,
} from "@auto-life/shared";
import { useMemo, useState } from "react";

import {
  brakeBiasRange,
  pressureRange,
  rearDownforceRange,
  setBrakeBias,
  setRearDownforce,
  setTireCompound,
  setTirePressure,
} from "./setup";

interface GarageScreenProps {
  onBack: () => void;
  onStart: (setup: CarSetup) => void;
}

export function GarageScreen({ onBack, onStart }: GarageScreenProps) {
  const car = PROTOTYPE_CAR_DEFINITION;
  const [setup, setSetup] = useState<CarSetup>(() =>
    createDefaultSetup(car),
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const allowedCompounds = useMemo(
    () => car.tireSet.allowedCompounds,
    [car],
  );
  const frontPressure = pressureRange("front");
  const rearPressure = pressureRange("rear");
  const bias = brakeBiasRange();
  const wing = rearDownforceRange();

  return (
    <div className="session-screen garage-screen">
      <header className="session-screen-head">
        <button className="link-button" type="button" onClick={onBack}>
          ← Menu
        </button>
        <p className="eyebrow">Garage / Kestrel 240</p>
      </header>

      <div className="garage-grid">
        <section className="garage-hero">
          <div className="garage-silhouette" aria-hidden="true">
            <span>{car.name}</span>
          </div>
          <h1>{car.name}</h1>
          <p className="lede">
            {car.drivetrain.layout.toUpperCase()} ·{" "}
            {Math.round(car.chassis.massKg)} kg ·{" "}
            {car.wheels.length} wheel prototype
          </p>
          <dl className="garage-facts">
            <div>
              <dt>Circuit</dt>
              <dd>{SOLARIA_GP.name}</dd>
            </div>
            <div>
              <dt>Length</dt>
              <dd>{(SOLARIA_GP_LENGTH_M / 1000).toFixed(3)} km</dd>
            </div>
            <div>
              <dt>Session</dt>
              <dd>
                {SOLARIA_PRACTICE_RULES.lapLimit ?? "∞"} laps /{" "}
                {Math.round(
                  (SOLARIA_PRACTICE_RULES.timeLimitSeconds ?? 0) / 60,
                )}{" "}
                min
              </dd>
            </div>
            <div>
              <dt>Pit limit</dt>
              <dd>{SOLARIA_PRACTICE_RULES.pitSpeedLimitKph} km/h</dd>
            </div>
          </dl>
          <p className="garage-note">
            Fuel burn is not modelled in Phase 1. The tank is fixed and the
            session uses the live tyre thermal, pressure and wear model.
          </p>
        </section>

        <section className="garage-setup">
          <div className="garage-section-head">
            <div>
              <p className="eyebrow">Session setup</p>
              <h2>Dry baseline</h2>
            </div>
            <span className="tag">Within authored limits</span>
          </div>

          <label className="field">
            <span>Tyre compound</span>
            <select
              value={setup.tire.compound}
              onChange={(event) =>
                setSetup((current) =>
                  setTireCompound(
                    current,
                    event.target.value as CarSetup["tire"]["compound"],
                  ),
                )
              }
            >
              {allowedCompounds.map((compound) => (
                <option key={compound} value={compound}>
                  {TIRE_COMPOUNDS[compound].label}
                </option>
              ))}
            </select>
          </label>

          <div className="field-pair">
            <RangeField
              label="Front pressure"
              unit="kPa"
              value={setup.tire.pressureKPa.front}
              min={frontPressure.min}
              max={frontPressure.max}
              step={frontPressure.step}
              onChange={(value) =>
                setSetup((current) =>
                  setTirePressure(current, "front", value),
                )
              }
            />
            <RangeField
              label="Rear pressure"
              unit="kPa"
              value={setup.tire.pressureKPa.rear}
              min={rearPressure.min}
              max={rearPressure.max}
              step={rearPressure.step}
              onChange={(value) =>
                setSetup((current) =>
                  setTirePressure(current, "rear", value),
                )
              }
            />
          </div>

          <RangeField
            label="Front brake bias"
            unit="%"
            value={setup.brakes.biasFront * 100}
            min={bias.min * 100}
            max={bias.max * 100}
            step={bias.step * 100}
            onChange={(value) =>
              setSetup((current) => setBrakeBias(current, value / 100))
            }
          />

          <button
            className="link-button"
            type="button"
            onClick={() => setShowAdvanced((value) => !value)}
            aria-expanded={showAdvanced}
          >
            {showAdvanced ? "Hide aero" : "Show aero"}
          </button>

          {showAdvanced ? (
            <RangeField
              label="Rear downforce"
              unit="%"
              value={setup.aero.rearDownforceSetting * 100}
              min={wing.min * 100}
              max={wing.max * 100}
              step={wing.step * 100}
              onChange={(value) =>
                setSetup((current) =>
                  setRearDownforce(current, value / 100),
                )
              }
            />
          ) : null}

          <dl className="garage-facts compact">
            <div>
              <dt>Gearbox</dt>
              <dd>{car.defaultGearbox === "auto" ? "Automatic" : "Manual"}</dd>
            </div>
            <div>
              <dt>Tyres</dt>
              <dd>{TIRE_COMPOUNDS[setup.tire.compound].label}</dd>
            </div>
            <div>
              <dt>Assists</dt>
              <dd>F4 toggles traction / stability</dd>
            </div>
          </dl>

          <button
            className="primary-button"
            type="button"
            onClick={() => onStart(setup)}
          >
            Enter pit box
          </button>
        </section>
      </div>
    </div>
  );
}

interface RangeFieldProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

function RangeField({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}: RangeFieldProps) {
  return (
    <label className="field range-field">
      <span>
        {label}
        <b>
          {value.toFixed(step < 1 ? 1 : 0)} {unit}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <small>
        {min.toFixed(step < 1 ? 1 : 0)} – {max.toFixed(step < 1 ? 1 : 0)}{" "}
        {unit}
      </small>
    </label>
  );
}
