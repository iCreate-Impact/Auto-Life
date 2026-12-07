import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import type {
  Collider,
  Ray,
  RigidBody,
  Rotation,
  Vector,
  World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  CAR_SPAWN,
  GROUND_SIZE_M,
  NEUTRAL_INPUT,
  PROTOTYPE_CAR_DEFINITION,
  SIM_DT_SECONDS,
  TIRE_COMPOUNDS,
  WORLD_OBSTACLES,
  createDefaultSetup,
  validateCarSetup,
  type BrakeDefinition,
  type CarDefinition,
  type CarSetup,
  type GearboxDefinition,
  type GearboxMode,
  type InputFrame,
  type RaceVehicleSample,
  type SimSnapshot,
  type SimTelemetry,
  type SuspensionDefinition,
  type TireCompoundDefinition,
  type TrackDefinition,
  type TrackSurfaceKind,
  type VehicleDeterministicState,
  type WheelDefinition,
} from "@auto-life/shared";

import { atan2, cos, hypot, sin } from "../math/trig";
import {
  cross,
  dot,
  normalize,
  projectOnPlane,
  rotateVector,
} from "../math/vec3";
import {
  brakeTorquePerWheelNm,
  driveTorquePerDrivenWheelNm,
  engineRpmFromWheelSpeed,
  sampleEngineTorqueNm,
} from "../vehicle/Drivetrain";
import {
  NOOP_VEHICLE_EXTENSION_HOOKS,
  type AerodynamicsSample,
  type SlipstreamSample,
  type TireExtensionSample,
  type VehicleExtensionHooks,
} from "../vehicle/ExtensionHooks";
import { computeTireForces, relaxSlip } from "../vehicle/Pacejka";
import {
  compressionFromRayDistance,
  suspensionForceFromDefinition,
} from "../vehicle/Suspension";
import {
  computeTireGripScales,
  createTireThermalState,
  initializeTireThermal,
  updateTireThermal,
  TIRE_AMBIENT_TEMP_C,
  type TireGripScales,
  type TireThermalState,
} from "../vehicle/TireThermal";
import { createTrackColliders } from "../track/TrackColliders";
import {
  surfaceGripScale,
  surfaceRollingResistanceScale,
} from "../track/surfaces";
import type { Simulation } from "./types";

const GRAVITY: Vector = { x: 0, y: -9.81, z: 0 };
const IDENTITY_ROTATION: Rotation = { x: 0, y: 0, z: 0, w: 1 };
const STATIC_RAY_PADDING_M = 0.002;
const SOLVER_ITERATIONS = 12;
const SPEED_FLOOR_MS = 1.5;
const MAX_SLIP_RATIO = 4;
const MAX_SLIP_ANGLE_RAD = Math.PI * 0.5;
const AUTO_UPSHIFT_MARGIN_RPM = 250;
const AUTO_DOWNSHIFT_RPM = 1_900;
const AUTO_REVERSE_HOLD_SECONDS = 0.35;
const AUTO_REVERSE_ENTRY_SPEED_MS = 0.8;
const AUTO_REVERSE_EXIT_SPEED_MS = 0.5;
const AUTO_REVERSE_MOVED_SPEED_MS = 1.0;
const TAU = Math.PI * 2;
const AIR_DENSITY_KG_PER_M3 = 1.225;

export interface RapierVehicleSimulationOptions {
  /** Keep the Phase 0 debug obstacle blocks. Defaults to true. */
  readonly includeWorldObstacles?: boolean;
  /** Optional rolling-start speed along the car's forward axis. */
  readonly initialSpeedMs?: number;
  /**
   * Optional initial tire temperature for benchmark/replay probes. This is
   * applied uniformly to all four tires after the normal ambient setup.
   */
  readonly initialTireTemperatureC?: number;
  /** Optional uniform initial tire wear for benchmark/replay probes. */
  readonly initialTireWear01?: number;
  /** Optional circuit colliders. Defaults to the Phase 0 flat test ground. */
  readonly track?: TrackDefinition;
  /** Optional session spawn. Defaults to the Phase 0 test spawn. */
  readonly spawn?: {
    readonly positionM: readonly [number, number, number];
    readonly yawRad: number;
  };
}

interface WheelRuntime {
  readonly index: number;
  readonly axle: "front" | "rear";
  readonly definition: WheelDefinition;
  readonly extensionSample: TireExtensionSample;
  readonly worldHardpoint: Vector;
  readonly contactPoint: Vector;
  readonly normal: Vector;
  readonly forward: Vector;
  readonly right: Vector;
  readonly hardpointVelocity: Vector;
  readonly contactVelocity: Vector;
  readonly tireForce: Vector;
  readonly normalImpulse: Vector;
  readonly tireImpulse: Vector;
  readonly thermal: TireThermalState;
  readonly gripScales: TireGripScales;
  readonly camberRad: number;
  readonly toeRad: number;
  readonly gripScale: number;
  previousCompressionM: number;
  lastSlipSpeedMs: number;
  compressionM: number;
  contact: boolean;
  hadContact: boolean;
  spinRad: number;
  angularVelocityRadS: number;
  steerRad: number;
  slipRatio: number;
  slipAngleRad: number;
  normalLoadN: number;
  longitudinalForceN: number;
  lateralForceN: number;
  frictionUsage: number;
  surface: TrackSurfaceKind;
  surfaceGripScale: number;
  surfaceRollingResistanceScale: number;
}

/**
 * Chassis + four raycast wheels. The tire model consumes suspension normal
 * load and wheel angular speed; the resulting forces act on the chassis at the
 * contact patches, so pitch, roll and weight transfer are emergent.
 */
export class RapierVehicleSimulation implements Simulation {
  tick = 0;
  simTimeSeconds = 0;

  private readonly car: CarDefinition;
  private readonly setup: CarSetup;
  private readonly tire: (typeof TIRE_COMPOUNDS)[keyof typeof TIRE_COMPOUNDS];
  private readonly gearbox: GearboxDefinition;
  private readonly brakes: BrakeDefinition;
  private readonly frontSuspension: SuspensionDefinition;
  private readonly rearSuspension: SuspensionDefinition;
  private readonly hooks: VehicleExtensionHooks;
  private readonly world: World;
  private readonly surfaceByColliderHandle = new Map<
    number,
    TrackSurfaceKind
  >();
  private readonly chassis: RigidBody;
  private chassisCollider: Collider | null = null;
  private readonly wallColliderHandles = new Set<number>();
  private wallContact = false;
  private readonly wheels: WheelRuntime[];
  private readonly drivenWheelIndices: number[];
  private readonly frontAxleZ: number;
  private readonly rearAxleZ: number;
  private readonly aeroSample: AerodynamicsSample = {
    speedMs: 0,
    yawRateRadS: 0,
  };
  private readonly slipstreamSample: SlipstreamSample = {
    speedMs: 0,
    lateralOffsetM: 0,
  };
  private readonly ray: Ray;
  private readonly bodyTranslation: Vector = { x: 0, y: 0, z: 0 };
  private readonly bodyRotation: Rotation = { x: 0, y: 0, z: 0, w: 1 };
  private readonly down: Vector = { x: 0, y: 0, z: 0 };
  private readonly bodyLinvel: Vector = { x: 0, y: 0, z: 0 };
  private readonly bodyAngvel: Vector = { x: 0, y: 0, z: 0 };
  private readonly bodyForward: Vector = { x: 0, y: 0, z: 1 };
  private readonly aeroForce: Vector = { x: 0, y: 0, z: 0 };
  private readonly aeroPoint: Vector = { x: 0, y: 0, z: 0 };

  private input: InputFrame = NEUTRAL_INPUT;
  private lastInputSequence = -1;
  private pendingShift = 0;
  private gear = 1;
  private gearboxMode: GearboxMode = "auto";
  private shiftTimerSeconds = 0;
  private autoReverseHoldSeconds = 0;
  private reverseExitArmed = false;
  private engineRpm = 0;
  private engineTorqueNm = 0;
  private driveTorquePerWheelNm = 0;
  private aeroDragN = 0;
  private downforceFrontN = 0;
  private downforceRearN = 0;

  constructor(
    car: CarDefinition = PROTOTYPE_CAR_DEFINITION,
    setup: CarSetup = createDefaultSetup(car),
    hooks: VehicleExtensionHooks = NOOP_VEHICLE_EXTENSION_HOOKS,
    options: RapierVehicleSimulationOptions = {},
  ) {
    this.car = car;
    this.setup = validateCarSetup(car, setup);
    this.tire = TIRE_COMPOUNDS[this.setup.tire.compound];
    this.gearbox = createEffectiveGearbox(car, this.setup);
    this.brakes = createEffectiveBrakes(car, this.setup);
    this.frontSuspension = createEffectiveSuspension(
      car,
      this.setup,
      "front",
    );
    this.rearSuspension = createEffectiveSuspension(
      car,
      this.setup,
      "rear",
    );
    this.hooks = hooks;
    this.world = new RAPIER.World(GRAVITY);
    this.world.timestep = SIM_DT_SECONDS;
    this.world.numSolverIterations = SOLVER_ITERATIONS;

    this.createStaticWorld(
      options.includeWorldObstacles ?? true,
      options.track,
    );
    this.chassis = this.createChassis(
      options.initialSpeedMs ?? 0,
      options.spawn,
    );
    this.wheels = car.wheels.map((wheel, index) =>
      createWheelRuntime(wheel, index, this.setup, this.tire, car),
    );
    if (
      options.initialTireTemperatureC !== undefined ||
      options.initialTireWear01 !== undefined
    ) {
      for (const wheel of this.wheels) {
        if (options.initialTireTemperatureC !== undefined) {
          initializeTireThermal(
            wheel.thermal,
            this.tire,
            wheel.thermal.coldPressureKPa,
            options.initialTireTemperatureC,
          );
        }
        if (options.initialTireWear01 !== undefined) {
          wheel.thermal.wear01 = Math.min(
            1,
            Math.max(0, options.initialTireWear01),
          );
        }
      }
    }
    const frontLeft = car.wheels[0];
    const frontRight = car.wheels[1];
    const rearLeft = car.wheels[2];
    const rearRight = car.wheels[3];
    this.frontAxleZ =
      ((frontLeft?.hardpointM[2] ?? 1) +
        (frontRight?.hardpointM[2] ?? 1)) /
      2;
    this.rearAxleZ =
      ((rearLeft?.hardpointM[2] ?? -1) +
        (rearRight?.hardpointM[2] ?? -1)) /
      2;
    this.drivenWheelIndices = car.wheels
      .map((wheel, index) => (wheel.driven ? index : -1))
      .filter((index) => index >= 0);
    this.ray = new RAPIER.Ray(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: -1, z: 0 },
    );
  }

  getSetup(): CarSetup {
    return this.setup;
  }

  setInput(input: InputFrame): void {
    if (input.sequence !== this.lastInputSequence) {
      this.lastInputSequence = input.sequence;
      if (input.gearboxMode !== this.gearboxMode) {
        this.gearboxMode = input.gearboxMode;
        this.autoReverseHoldSeconds = 0;
        this.reverseExitArmed = false;
      }
      if (input.shiftUp !== input.shiftDown) {
        this.pendingShift = input.shiftUp ? 1 : -1;
      }
    }
    this.input = input;
  }

  step(): void {
    this.tick += 1;
    this.readChassisState();
    this.updateDrivetrain();
    this.updateAero();

    for (const wheel of this.wheels) {
      wheel.previousCompressionM = wheel.compressionM;
      this.updateWheel(wheel);
    }
    for (const wheel of this.wheels) {
      this.updateWheelThermal(wheel);
    }

    this.world.step();
    this.wallContact = this.detectWallContact();
    this.chassis.linvel(this.bodyLinvel);
    this.chassis.angvel(this.bodyAngvel);
    this.publishExtensionSamples();
    this.simTimeSeconds = this.tick * SIM_DT_SECONDS;
  }

  writeSnapshot(out: SimSnapshot): void {
    const translation = this.chassis.translation(this.bodyTranslation);
    const rotation = this.chassis.rotation(this.bodyRotation);
    const velocity = this.chassis.linvel(this.bodyLinvel);

    out.tick = this.tick;
    out.simTimeSeconds = this.simTimeSeconds;
    out.position[0] = translation.x;
    out.position[1] = translation.y;
    out.position[2] = translation.z;
    out.quaternion[0] = rotation.x;
    out.quaternion[1] = rotation.y;
    out.quaternion[2] = rotation.z;
    out.quaternion[3] = rotation.w;
    out.linearVelocity[0] = velocity.x;
    out.linearVelocity[1] = velocity.y;
    out.linearVelocity[2] = velocity.z;
    out.speedMs = hypot(velocity.x, velocity.y, velocity.z);
    out.yawRateRadS = this.bodyAngvel.y;

    for (let index = 0; index < this.wheels.length; index += 1) {
      const wheel = this.wheels[index];
      const wheelOut = out.wheels[index];
      if (!wheel || !wheelOut) {
        continue;
      }
      wheelOut.spinRad = wheel.spinRad;
      wheelOut.steerRad = wheel.steerRad;
      wheelOut.suspensionCompressionM = wheel.compressionM;
      wheelOut.contact = wheel.contact;
    }
  }

  getCarId(): string {
    return this.car.id;
  }

  /** Copies the state consumed by the race-rules engine into a reusable buffer. */
  writeRaceSample(out: RaceVehicleSample): void {
    const translation = this.chassis.translation(this.bodyTranslation);
    const rotation = this.chassis.rotation(this.bodyRotation);
    const velocity = this.chassis.linvel(this.bodyLinvel);
    rotateVector(rotation, 0, 0, 1, this.bodyForward);

    out.tick = this.tick;
    out.timeSeconds = this.simTimeSeconds;
    out.position[0] = translation.x;
    out.position[1] = translation.y;
    out.position[2] = translation.z;
    out.forward[0] = this.bodyForward.x;
    out.forward[1] = this.bodyForward.y;
    out.forward[2] = this.bodyForward.z;
    out.speedMs = hypot(velocity.x, velocity.y, velocity.z);
    out.wallContact = this.wallContact;
    for (let index = 0; index < this.wheels.length; index += 1) {
      const wheel = this.wheels[index];
      const wheelOut = out.wheels[index];
      if (!wheel || !wheelOut) {
        continue;
      }
      wheelOut.contact = wheel.contact;
      wheelOut.surface = wheel.surface;
    }
  }

  getDeterministicState(): VehicleDeterministicState {
    const translation = this.chassis.translation(this.bodyTranslation);
    const rotation = this.chassis.rotation(this.bodyRotation);
    const linvel = this.chassis.linvel(this.bodyLinvel);
    const angvel = this.chassis.angvel(this.bodyAngvel);

    return {
      tick: this.tick,
      simTimeSeconds: this.simTimeSeconds,
      position: [translation.x, translation.y, translation.z],
      rotation: [rotation.x, rotation.y, rotation.z, rotation.w],
      linearVelocity: [linvel.x, linvel.y, linvel.z],
      angularVelocity: [angvel.x, angvel.y, angvel.z],
      gear: this.gear,
      gearboxMode: this.gearboxMode,
      pendingShift: this.pendingShift,
      shiftTimerSeconds: this.shiftTimerSeconds,
      autoReverseHoldSeconds: this.autoReverseHoldSeconds,
      reverseExitArmed: this.reverseExitArmed,
      engineRpm: this.engineRpm,
      engineTorqueNm: this.engineTorqueNm,
      driveTorquePerWheelNm: this.driveTorquePerWheelNm,
      wheels: this.wheels.map((wheel) => ({
        spinRad: wheel.spinRad,
        angularVelocityRadS: wheel.angularVelocityRadS,
        steerRad: wheel.steerRad,
        compressionM: wheel.compressionM,
        slipRatio: wheel.slipRatio,
        slipAngleRad: wheel.slipAngleRad,
        normalLoadN: wheel.normalLoadN,
        longitudinalForceN: wheel.longitudinalForceN,
        lateralForceN: wheel.lateralForceN,
        frictionUsage: wheel.frictionUsage,
        contact: wheel.contact,
        hadContact: wheel.hadContact,
        surfaceTempC: wheel.thermal.surfaceTempC,
        coreTempC: wheel.thermal.coreTempC,
        pressureKPa: wheel.thermal.pressureKPa,
        wear01: wheel.thermal.wear01,
      })),
    };
  }

  writeTelemetry(out: SimTelemetry): void {
    out.tick = this.tick;
    out.simTimeSeconds = this.simTimeSeconds;
    out.gear = this.gear;
    out.gearboxMode = this.gearboxMode;
    out.engineRpm = this.engineRpm;
    out.engineTorqueNm = this.engineTorqueNm;
    out.driveTorquePerWheelNm = this.driveTorquePerWheelNm;
    out.aeroDragN = this.aeroDragN;
    out.downforceFrontN = this.downforceFrontN;
    out.downforceRearN = this.downforceRearN;

    for (let index = 0; index < this.wheels.length; index += 1) {
      const wheel = this.wheels[index];
      const wheelOut = out.wheels[index];
      if (!wheel || !wheelOut) {
        continue;
      }
      wheelOut.wheelIndex = wheel.index;
      wheelOut.slipRatio = wheel.slipRatio;
      wheelOut.slipAngleRad = wheel.slipAngleRad;
      wheelOut.normalLoadN = wheel.normalLoadN;
      wheelOut.longitudinalForceN = wheel.longitudinalForceN;
      wheelOut.lateralForceN = wheel.lateralForceN;
      wheelOut.frictionUsage = wheel.frictionUsage;
      wheelOut.angularVelocityRadS = wheel.angularVelocityRadS;
      wheelOut.surfaceTempC = wheel.thermal.surfaceTempC;
      wheelOut.coreTempC = wheel.thermal.coreTempC;
      wheelOut.pressureKPa = wheel.thermal.pressureKPa;
      wheelOut.wear01 = wheel.thermal.wear01;
      wheelOut.contact = wheel.contact;
      wheelOut.surface = wheel.surface;
    }
  }

  getDebugState(): {
    gear: number;
    gearboxMode: GearboxMode;
    engineRpm: number;
    engineTorqueNm: number;
    driveTorquePerWheelNm: number;
    wheels: readonly {
      slipRatio: number;
      slipAngleRad: number;
      normalLoadN: number;
      longitudinalForceN: number;
      lateralForceN: number;
      frictionUsage: number;
      angularVelocityRadS: number;
      contact: boolean;
    }[];
  } {
    return {
      gear: this.gear,
      gearboxMode: this.gearboxMode,
      engineRpm: this.engineRpm,
      engineTorqueNm: this.engineTorqueNm,
      driveTorquePerWheelNm: this.driveTorquePerWheelNm,
      wheels: this.wheels.map((wheel) => ({
        slipRatio: wheel.slipRatio,
        slipAngleRad: wheel.slipAngleRad,
        normalLoadN: wheel.normalLoadN,
        longitudinalForceN: wheel.longitudinalForceN,
        lateralForceN: wheel.lateralForceN,
        frictionUsage: wheel.frictionUsage,
        angularVelocityRadS: wheel.angularVelocityRadS,
        contact: wheel.contact,
      })),
    };
  }

  isSleeping(): boolean {
    return this.chassis.isSleeping();
  }

  dispose(): void {
    this.world.free();
  }

  private createStaticWorld(
    includeObstacles: boolean,
    track?: TrackDefinition,
  ): void {
    if (track) {
      const colliders = createTrackColliders(this.world, track);
      for (const [handle, surface] of colliders.surfaceByColliderHandle) {
        this.surfaceByColliderHandle.set(handle, surface);
      }
      for (const handle of colliders.wallColliderHandles) {
        this.wallColliderHandles.add(handle);
      }
      return;
    }

    const ground = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
    );
    const groundCollider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        GROUND_SIZE_M * 0.5,
        0.5,
        GROUND_SIZE_M * 0.5,
      )
        .setFriction(1)
        .setRestitution(0),
      ground,
    );
    this.surfaceByColliderHandle.set(groundCollider.handle, "asphalt");

    if (!includeObstacles) {
      return;
    }
    for (const obstacle of WORLD_OBSTACLES) {
      const [halfWidth, halfHeight, halfDepth] = obstacle.halfExtentsM;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(
          ...obstacle.positionM,
        ),
      );
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          halfWidth,
          halfHeight,
          halfDepth,
        ).setFriction(0.9),
        body,
      );
      this.surfaceByColliderHandle.set(collider.handle, "asphalt");
    }
  }

  private createChassis(
    initialSpeedMs: number,
    spawn: RapierVehicleSimulationOptions["spawn"] = CAR_SPAWN,
  ): RigidBody {
    const spawnPosition = spawn?.positionM ?? CAR_SPAWN.positionM;
    const yawRad = spawn?.yawRad ?? CAR_SPAWN.yawRad;
    const halfYaw = yawRad * 0.5;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...spawnPosition)
        .setRotation({
          x: 0,
          y: sin(halfYaw),
          z: 0,
          w: cos(halfYaw),
        })
        .setLinvel(0, 0, initialSpeedMs)
        .setLinearDamping(this.car.chassis.linearDamping)
        .setAngularDamping(this.car.chassis.angularDamping)
        .setCanSleep(false)
        .setCcdEnabled(true),
    );

    const collider = RAPIER.ColliderDesc.cuboid(
      ...this.car.chassis.halfExtentsM,
    )
      .setTranslation(...this.car.chassis.colliderCenterM)
      .setMassProperties(
        this.car.chassis.massKg,
        tupleToVector(this.car.chassis.centerOfMassM),
        tupleToVector(this.car.chassis.inertiaKgM2),
        IDENTITY_ROTATION,
      )
      .setFriction(this.car.chassis.friction)
      .setRestitution(this.car.chassis.restitution);

    this.chassisCollider = this.world.createCollider(collider, body);
    return body;
  }

  private detectWallContact(): boolean {
    const chassisCollider = this.chassisCollider;
    if (!chassisCollider || this.wallColliderHandles.size === 0) {
      return false;
    }
    let touching = false;
    for (const handle of this.wallColliderHandles) {
      const wallCollider = this.world.colliders.get(handle);
      if (!wallCollider) {
        continue;
      }
      this.world.contactPair(
        chassisCollider,
        wallCollider,
        (manifold) => {
          if (manifold.numContacts() > 0) {
            touching = true;
          }
        },
      );
      if (touching) {
        break;
      }
    }
    return touching;
  }

  private readChassisState(): void {
    this.chassis.translation(this.bodyTranslation);
    this.chassis.rotation(this.bodyRotation);
    this.chassis.linvel(this.bodyLinvel);
    this.chassis.angvel(this.bodyAngvel);
    rotateVector(this.bodyRotation, 0, -1, 0, this.down);
  }

  private updateDrivetrain(): void {
    const gearbox = this.gearbox;
    const engine = this.car.drivetrain.engine;
    const drivenOmega = this.averageDrivenWheelSpeed();
    const speedMs = hypot(this.bodyLinvel.x, this.bodyLinvel.z);
    const wheelRpm = engineRpmFromWheelSpeed(
      drivenOmega,
      gearbox,
      this.gear,
    );
    // Brake torque can lock the driven wheels while the car is still moving.
    // Use road speed as a floor so the displayed rpm and auto-shift points do
    // not collapse to idle during a lock-up. Wheelspin still wins via max().
    const roadRpm = engineRpmFromWheelSpeed(
      this.roadWheelOmega(),
      gearbox,
      this.gear,
    );
    this.engineRpm = Math.max(engine.idleRpm, wheelRpm, roadRpm);

    const maxGear = gearbox.gearRatios.length;
    let shiftedThisTick = false;

    // One-shot shift requests work in both modes. A request during an active
    // shift is discarded instead of being replayed later.
    if (this.pendingShift !== 0) {
      if (this.shiftTimerSeconds <= 0) {
        const nextGear = clamp(
          this.gear + this.pendingShift,
          -1,
          maxGear,
        );
        if (
          nextGear !== this.gear &&
          this.canSelectGear(nextGear, drivenOmega)
        ) {
          this.shiftTo(nextGear, gearbox.shiftTimeSeconds);
          shiftedThisTick = true;
        }
      }
      this.pendingShift = 0;
    }

    if (this.gearboxMode === "auto") {
      if (!shiftedThisTick && this.shiftTimerSeconds <= 0) {
        if (this.gear === -1) {
          if (speedMs > AUTO_REVERSE_MOVED_SPEED_MS) {
            this.reverseExitArmed = true;
          }
          if (
            this.reverseExitArmed &&
            speedMs < AUTO_REVERSE_EXIT_SPEED_MS &&
            this.input.throttle > 0.1
          ) {
            this.shiftTo(1, gearbox.shiftTimeSeconds);
            shiftedThisTick = true;
          }
        } else if (
          this.gear >= 0 &&
          this.gear <= 1 &&
          speedMs < AUTO_REVERSE_ENTRY_SPEED_MS &&
          this.input.brake > 0.15
        ) {
          this.autoReverseHoldSeconds += SIM_DT_SECONDS;
          if (this.autoReverseHoldSeconds >= AUTO_REVERSE_HOLD_SECONDS) {
            this.shiftTo(-1, gearbox.shiftTimeSeconds);
            shiftedThisTick = true;
          }
        } else {
          this.autoReverseHoldSeconds = 0;
        }
      }

      if (
        !shiftedThisTick &&
        this.shiftTimerSeconds <= 0 &&
        this.gear >= 1
      ) {
        if (
          this.gear < maxGear &&
          this.input.throttle > 0.05 &&
          this.engineRpm >
            engine.redlineRpm - AUTO_UPSHIFT_MARGIN_RPM
        ) {
          this.shiftTo(this.gear + 1, gearbox.shiftTimeSeconds);
          shiftedThisTick = true;
        } else if (
          this.gear > 1 &&
          this.engineRpm < AUTO_DOWNSHIFT_RPM &&
          this.canSelectGear(this.gear - 1, drivenOmega)
        ) {
          this.shiftTo(this.gear - 1, gearbox.shiftTimeSeconds);
          shiftedThisTick = true;
        }
      }
    } else {
      this.autoReverseHoldSeconds = 0;
      this.reverseExitArmed = false;
    }

    if (this.shiftTimerSeconds > 0) {
      this.shiftTimerSeconds = Math.max(
        0,
        this.shiftTimerSeconds - SIM_DT_SECONDS,
      );
      this.engineTorqueNm = 0;
      this.driveTorquePerWheelNm = 0;
      return;
    }

    const effectiveThrottle =
      this.input.throttle * (1 - this.input.clutch);
    const revLimited = this.engineRpm >= engine.redlineRpm;
    this.engineTorqueNm = revLimited
      ? 0
      : sampleEngineTorqueNm(engine, this.engineRpm) *
        effectiveThrottle;
    this.driveTorquePerWheelNm = driveTorquePerDrivenWheelNm(
      engine,
      gearbox,
      this.gear,
      this.engineRpm,
      effectiveThrottle,
      this.drivenWheelIndices.length,
    );
  }

  private canSelectGear(
    nextGear: number,
    drivenOmega: number,
  ): boolean {
    if (nextGear === 0) {
      return true;
    }
    const rpm = engineRpmFromWheelSpeed(
      Math.max(drivenOmega, this.roadWheelOmega()),
      this.gearbox,
      nextGear,
    );
    return rpm <= this.car.drivetrain.engine.redlineRpm;
  }

  private shiftTo(nextGear: number, shiftTimeSeconds: number): void {
    this.gear = nextGear;
    this.shiftTimerSeconds = shiftTimeSeconds;
    this.pendingShift = 0;
    this.autoReverseHoldSeconds = 0;
    this.reverseExitArmed = false;
  }

  private averageDrivenWheelSpeed(): number {
    if (this.drivenWheelIndices.length === 0) {
      return 0;
    }
    let sum = 0;
    for (const index of this.drivenWheelIndices) {
      sum += this.wheels[index]?.angularVelocityRadS ?? 0;
    }
    return sum / this.drivenWheelIndices.length;
  }

  private roadWheelOmega(): number {
    const radiusM = this.car.wheels[0]?.radiusM ?? 0;
    if (radiusM <= 0) {
      return 0;
    }
    return hypot(this.bodyLinvel.x, this.bodyLinvel.z) / radiusM;
  }

  private updateWheel(wheel: WheelRuntime): void {
    const definition = wheel.definition;
    const suspension =
      wheel.axle === "front" ? this.frontSuspension : this.rearSuspension;
    // Driver +1 means right. In the right-handed world +Z forward, +X left,
    // a right turn is a negative rotation about +Y. Positive toe-in rotates
    // the left wheel right and the right wheel left.
    const toeSign = definition.hardpointM[0] >= 0 ? -1 : 1;
    const steeringAngle = definition.steerable
      ? -this.input.steer *
        ((this.car.steering.maxAngleDeg * Math.PI) / 180)
      : 0;
    // Static toe should not make a stationary car creep. Blend it in as the
    // car starts moving; at racing speed the full toe angle is present.
    const toeBlend = Math.min(
      1,
      hypot(this.bodyLinvel.x, this.bodyLinvel.z) / 2,
    );
    wheel.steerRad =
      steeringAngle + toeSign * wheel.toeRad * toeBlend;

    computeTireGripScales(
      wheel.thermal,
      this.tire,
      wheel.camberRad,
      wheel.gripScales,
    );

    this.placeHardpoint(wheel);
    this.ray.origin.x = wheel.worldHardpoint.x;
    this.ray.origin.y = wheel.worldHardpoint.y;
    this.ray.origin.z = wheel.worldHardpoint.z;
    this.ray.dir.x = this.down.x;
    this.ray.dir.y = this.down.y;
    this.ray.dir.z = this.down.z;

    const maxDistance =
      suspension.restLengthM +
      definition.radiusM +
      STATIC_RAY_PADDING_M;
    const hit = this.world.castRayAndGetNormal(
      this.ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      this.chassis,
    );

    const driveTorque = definition.driven
      ? this.differentialDriveTorque(wheel, this.driveTorquePerWheelNm)
      : 0;
    const brakeTorque = brakeTorquePerWheelNm(
      this.brakes,
      this.input.brake,
      this.input.handbrake,
      wheel.axle,
    );

    if (!hit) {
      this.clearWheelContact(wheel);
      this.integrateWheelSpin(wheel, driveTorque, brakeTorque, 0);
      return;
    }

    wheel.contact = true;
    wheel.surface =
      this.surfaceByColliderHandle.get(hit.collider.handle) ?? "asphalt";
    wheel.surfaceGripScale = surfaceGripScale(wheel.surface);
    wheel.surfaceRollingResistanceScale =
      surfaceRollingResistanceScale(wheel.surface);
    copyVector(wheel.normal, hit.normal);
    wheel.compressionM = compressionFromRayDistance(
      suspension.restLengthM,
      definition.radiusM,
      hit.timeOfImpact,
      suspension.maxCompressionM,
    );

    this.chassis.velocityAtPoint(
      wheel.worldHardpoint,
      wheel.hardpointVelocity,
    );
    const compressionVelocity = -dot(
      wheel.hardpointVelocity,
      wheel.normal,
    );
    wheel.normalLoadN = suspensionForceFromDefinition(
      suspension,
      wheel.compressionM,
      compressionVelocity,
    );

    // A torsion bar transfers load from the more compressed side of an axle
    // to the less compressed side. Use the previous tick's compressions so the
    // result does not depend on wheel update order.
    const other = this.wheels[wheel.index ^ 1];
    if (other && other.axle === wheel.axle) {
      const antiRollBarNPerM =
        this.setup.suspension.antiRollBarNPerM[wheel.axle];
      const rollDelta =
        wheel.previousCompressionM - other.previousCompressionM;
      wheel.normalLoadN = Math.max(
        0,
        wheel.normalLoadN + antiRollBarNPerM * rollDelta * 0.5,
      );
    }

    if (wheel.normalLoadN > 0) {
      wheel.normalImpulse.x = wheel.normal.x * wheel.normalLoadN *
        SIM_DT_SECONDS;
      wheel.normalImpulse.y = wheel.normal.y * wheel.normalLoadN *
        SIM_DT_SECONDS;
      wheel.normalImpulse.z = wheel.normal.z * wheel.normalLoadN *
        SIM_DT_SECONDS;
      this.chassis.applyImpulseAtPoint(
        wheel.normalImpulse,
        wheel.worldHardpoint,
        true,
      );
    }

    wheel.contactPoint.x =
      wheel.worldHardpoint.x + this.down.x * hit.timeOfImpact;
    wheel.contactPoint.y =
      wheel.worldHardpoint.y + this.down.y * hit.timeOfImpact;
    wheel.contactPoint.z =
      wheel.worldHardpoint.z + this.down.z * hit.timeOfImpact;

    this.computeWheelAxes(wheel);
    this.chassis.velocityAtPoint(
      wheel.contactPoint,
      wheel.contactVelocity,
    );
    const vLong = dot(wheel.contactVelocity, wheel.forward);
    const vLat = dot(wheel.contactVelocity, wheel.right);
    wheel.lastSlipSpeedMs = hypot(
      wheel.angularVelocityRadS * definition.radiusM - vLong,
      vLat,
    );
    const targetSlipRatio = clamp(
      (wheel.angularVelocityRadS * definition.radiusM - vLong) /
        Math.max(SPEED_FLOOR_MS, Math.abs(vLong)),
      -MAX_SLIP_RATIO,
      MAX_SLIP_RATIO,
    );
    const targetSlipAngle = clamp(
      atan2(-vLat, Math.abs(vLong) + 0.5),
      -MAX_SLIP_ANGLE_RAD,
      MAX_SLIP_ANGLE_RAD,
    );
    const travelledM =
      Math.max(hypot(vLong, vLat), 0.5) * SIM_DT_SECONDS;
    wheel.slipRatio = relaxSlip(
      wheel.hadContact ? wheel.slipRatio : targetSlipRatio,
      targetSlipRatio,
      travelledM,
      this.tire.relaxationLengthM,
    );
    wheel.slipAngleRad = relaxSlip(
      wheel.hadContact ? wheel.slipAngleRad : targetSlipAngle,
      targetSlipAngle,
      travelledM,
      this.tire.relaxationLengthM,
    );
    wheel.hadContact = true;

    const gripLongitudinal =
      wheel.gripScales.longitudinal *
      wheel.gripScale *
      wheel.surfaceGripScale;
    const gripLateral =
      wheel.gripScales.lateral *
      wheel.gripScale *
      wheel.surfaceGripScale;
    const tire = computeTireForces({
      normalLoadN: wheel.normalLoadN,
      slipRatio: wheel.slipRatio,
      slipAngleRad: wheel.slipAngleRad,
      longitudinal: this.tire.pacejka.longitudinal,
      lateral: this.tire.pacejka.lateral,
      longitudinalScale: gripLongitudinal,
      lateralScale: gripLateral,
    });
    const rollingResistance =
      this.tire.rollingResistanceCoefficient *
      wheel.normalLoadN *
      wheel.surfaceRollingResistanceScale *
      clamp(vLong / 2, -1, 1);
    const toeDragN =
      Math.abs(wheel.toeRad) *
      wheel.normalLoadN *
      3 *
      clamp(vLong, -1, 1);
    wheel.longitudinalForceN =
      tire.longitudinalForceN - rollingResistance - toeDragN;
    wheel.lateralForceN = tire.lateralForceN;
    wheel.frictionUsage = tire.frictionUsage;

    wheel.tireForce.x =
      wheel.forward.x * wheel.longitudinalForceN +
      wheel.right.x * wheel.lateralForceN;
    wheel.tireForce.y =
      wheel.forward.y * wheel.longitudinalForceN +
      wheel.right.y * wheel.lateralForceN;
    wheel.tireForce.z =
      wheel.forward.z * wheel.longitudinalForceN +
      wheel.right.z * wheel.lateralForceN;
    wheel.tireImpulse.x = wheel.tireForce.x * SIM_DT_SECONDS;
    wheel.tireImpulse.y = wheel.tireForce.y * SIM_DT_SECONDS;
    wheel.tireImpulse.z = wheel.tireForce.z * SIM_DT_SECONDS;
    this.chassis.applyImpulseAtPoint(
      wheel.tireImpulse,
      wheel.contactPoint,
      true,
    );

    this.integrateWheelSpin(
      wheel,
      driveTorque,
      brakeTorque,
      wheel.longitudinalForceN,
    );
  }

  private updateWheelThermal(wheel: WheelRuntime): void {
    updateTireThermal(
      wheel.thermal,
      this.tire,
      wheel.contact ? wheel.frictionUsage : 0,
      wheel.contact ? wheel.lastSlipSpeedMs : 0,
      wheel.contact ? wheel.normalLoadN : 0,
      SIM_DT_SECONDS,
    );
  }

  private differentialDriveTorque(
    wheel: WheelRuntime,
    baseTorque: number,
  ): number {
    if (this.drivenWheelIndices.length < 2) {
      return baseTorque;
    }
    const setup = this.setup.drivetrain;
    const averageOmega = this.averageDrivenWheelSpeed();
    const deltaOmega = wheel.angularVelocityRadS - averageOmega;
    const speedFactor = Math.min(1, Math.abs(deltaOmega) / 8);
    const rampDeg =
      deltaOmega >= 0
        ? setup.differentialPowerRampDeg
        : setup.differentialCoastRampDeg;
    const lockTorque =
      setup.differentialPreloadNm +
      Math.abs(baseTorque) * (rampDeg / 90) * speedFactor;
    const coupling = -Math.sign(deltaOmega) * lockTorque;
    return baseTorque + coupling;
  }

  private updateAero(): void {
    const speedMs = hypot(this.bodyLinvel.x, this.bodyLinvel.z);
    const dynamicPressure =
      0.5 * AIR_DENSITY_KG_PER_M3 * speedMs * speedMs;
    const aero = this.car.aero;
    this.aeroDragN =
      dynamicPressure *
      aero.dragCoefficient *
      aero.frontalAreaM2;
    this.downforceFrontN =
      dynamicPressure *
      aero.frontDownforceCoefficient *
      aero.frontalAreaM2 *
      this.setup.aero.frontDownforceSetting;
    this.downforceRearN =
      dynamicPressure *
      aero.rearDownforceCoefficient *
      aero.frontalAreaM2 *
      this.setup.aero.rearDownforceSetting;

    if (this.aeroDragN > 0 && speedMs > 1e-6) {
      this.aeroForce.x =
        (-this.bodyLinvel.x / speedMs) *
        this.aeroDragN *
        SIM_DT_SECONDS;
      this.aeroForce.y = 0;
      this.aeroForce.z =
        (-this.bodyLinvel.z / speedMs) *
        this.aeroDragN *
        SIM_DT_SECONDS;
      this.chassis.applyImpulseAtPoint(
        this.aeroForce,
        this.bodyTranslation,
        true,
      );
    }

    if (this.downforceFrontN > 0) {
      rotateVector(
        this.bodyRotation,
        0,
        0,
        this.frontAxleZ,
        this.aeroPoint,
      );
      this.aeroPoint.x += this.bodyTranslation.x;
      this.aeroPoint.y += this.bodyTranslation.y;
      this.aeroPoint.z += this.bodyTranslation.z;
      this.aeroForce.x = 0;
      this.aeroForce.y = -this.downforceFrontN * SIM_DT_SECONDS;
      this.aeroForce.z = 0;
      this.chassis.applyImpulseAtPoint(
        this.aeroForce,
        this.aeroPoint,
        true,
      );
    }

    if (this.downforceRearN > 0) {
      rotateVector(
        this.bodyRotation,
        0,
        0,
        this.rearAxleZ,
        this.aeroPoint,
      );
      this.aeroPoint.x += this.bodyTranslation.x;
      this.aeroPoint.y += this.bodyTranslation.y;
      this.aeroPoint.z += this.bodyTranslation.z;
      this.aeroForce.x = 0;
      this.aeroForce.y = -this.downforceRearN * SIM_DT_SECONDS;
      this.aeroForce.z = 0;
      this.chassis.applyImpulseAtPoint(
        this.aeroForce,
        this.aeroPoint,
        true,
      );
    }
  }

  private publishExtensionSamples(): void {
    const speedMs = hypot(
      this.bodyLinvel.x,
      this.bodyLinvel.y,
      this.bodyLinvel.z,
    );
    for (const wheel of this.wheels) {
      const sample = wheel.extensionSample;
      sample.wheelIndex = wheel.index;
      sample.surfaceTempC = wheel.thermal.surfaceTempC;
      sample.coreTempC = wheel.thermal.coreTempC;
      sample.pressureKPa = wheel.thermal.pressureKPa;
      sample.wear01 = wheel.thermal.wear01;
      sample.slipRatio = wheel.slipRatio;
      sample.slipAngleRad = wheel.slipAngleRad;
      sample.normalLoadN = wheel.normalLoadN;
      sample.frictionUsage = wheel.frictionUsage;
      this.hooks.onTireSample?.(sample);
    }
    this.aeroSample.speedMs = speedMs;
    this.aeroSample.yawRateRadS = this.bodyAngvel.y;
    this.hooks.onAerodynamics?.(this.aeroSample);
    this.slipstreamSample.speedMs = speedMs;
    this.slipstreamSample.lateralOffsetM = 0;
    this.hooks.onSlipstream?.(this.slipstreamSample);
  }

  private placeHardpoint(wheel: WheelRuntime): void {
    const definition = wheel.definition;
    rotateVector(
      this.bodyRotation,
      definition.hardpointM[0],
      definition.hardpointM[1],
      definition.hardpointM[2],
      wheel.worldHardpoint,
    );
    wheel.worldHardpoint.x += this.bodyTranslation.x;
    wheel.worldHardpoint.y += this.bodyTranslation.y;
    wheel.worldHardpoint.z += this.bodyTranslation.z;
  }

  private computeWheelAxes(wheel: WheelRuntime): void {
    const steerSin = sin(wheel.steerRad);
    const steerCos = cos(wheel.steerRad);
    rotateVector(
      this.bodyRotation,
      steerSin,
      0,
      steerCos,
      wheel.forward,
    );
    if (!projectOnPlane(wheel.forward, wheel.normal)) {
      rotateVector(this.bodyRotation, 0, 0, 1, wheel.forward);
      projectOnPlane(wheel.forward, wheel.normal);
    }
    // Right-handed vehicle right: forward x up. For a +Z-facing car this is
    // world -X, which is also screen-right for the chase camera.
    cross(wheel.right, wheel.forward, wheel.normal);
    normalize(wheel.right);
  }

  private clearWheelContact(wheel: WheelRuntime): void {
    wheel.contact = false;
    wheel.hadContact = false;
    wheel.compressionM = 0;
    wheel.lastSlipSpeedMs = 0;
    wheel.normalLoadN = 0;
    wheel.slipRatio = 0;
    wheel.slipAngleRad = 0;
    wheel.longitudinalForceN = 0;
    wheel.lateralForceN = 0;
    wheel.frictionUsage = 0;
  }

  private integrateWheelSpin(
    wheel: WheelRuntime,
    driveTorque: number,
    brakeTorque: number,
    tireLongitudinalForceN: number,
  ): void {
    const inertia = wheel.definition.inertiaKgM2;
    const tireTorque =
      -tireLongitudinalForceN * wheel.definition.radiusM;
    let omega =
      wheel.angularVelocityRadS +
      ((driveTorque + tireTorque) / inertia) * SIM_DT_SECONDS;

    const brakeDelta = (brakeTorque / inertia) * SIM_DT_SECONDS;
    if (omega > 0) {
      omega = Math.max(0, omega - brakeDelta);
    } else if (omega < 0) {
      omega = Math.min(0, omega + brakeDelta);
    }
    wheel.angularVelocityRadS = omega;
    wheel.spinRad = wrapAngle(
      wheel.spinRad + omega * SIM_DT_SECONDS,
    );
  }
}

export function initVehiclePhysics(): Promise<void> {
  physicsInit ??= RAPIER.init();
  return physicsInit;
}

let physicsInit: Promise<void> | null = null;

function createWheelRuntime(
  definition: WheelDefinition,
  index: number,
  setup: CarSetup,
  tire: TireCompoundDefinition,
  car: CarDefinition,
): WheelRuntime {
  const axle = definition.steerable ? "front" : "rear";
  const thermal = createTireThermalState();
  initializeTireThermal(
    thermal,
    tire,
    setup.tire.pressureKPa[axle],
    TIRE_AMBIENT_TEMP_C,
  );
  const camberRad = (setup.tire.camberDeg[axle] * Math.PI) / 180;
  const toeRad = (setup.tire.toeDeg[axle] * Math.PI) / 180;

  return {
    index,
    axle,
    definition,
    extensionSample: {
      wheelIndex: index,
      surfaceTempC: TIRE_AMBIENT_TEMP_C,
      coreTempC: TIRE_AMBIENT_TEMP_C,
      pressureKPa: thermal.pressureKPa,
      wear01: 0,
      slipRatio: 0,
      slipAngleRad: 0,
      normalLoadN: 0,
      frictionUsage: 0,
    },
    worldHardpoint: { x: 0, y: 0, z: 0 },
    contactPoint: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    forward: { x: 0, y: 0, z: 1 },
    right: { x: -1, y: 0, z: 0 },
    hardpointVelocity: { x: 0, y: 0, z: 0 },
    contactVelocity: { x: 0, y: 0, z: 0 },
    tireForce: { x: 0, y: 0, z: 0 },
    normalImpulse: { x: 0, y: 0, z: 0 },
    tireImpulse: { x: 0, y: 0, z: 0 },
    thermal,
    gripScales: { longitudinal: 1, lateral: 1 },
    camberRad,
    toeRad,
    gripScale: car.tireSet.gripScale?.[axle] ?? 1,
    previousCompressionM: 0,
    lastSlipSpeedMs: 0,
    compressionM: 0,
    contact: false,
    hadContact: false,
    spinRad: 0,
    angularVelocityRadS: 0,
    steerRad: 0,
    slipRatio: 0,
    slipAngleRad: 0,
    normalLoadN: 0,
    longitudinalForceN: 0,
    lateralForceN: 0,
    frictionUsage: 0,
    surface: "asphalt",
    surfaceGripScale: 1,
    surfaceRollingResistanceScale: 1,
  };
}

function createEffectiveGearbox(
  car: CarDefinition,
  setup: CarSetup,
): GearboxDefinition {
  return {
    ...car.drivetrain.gearbox,
    gearRatios: [...setup.drivetrain.gearRatios],
    finalDrive: setup.drivetrain.finalDrive,
  };
}

function createEffectiveBrakes(
  car: CarDefinition,
  setup: CarSetup,
): BrakeDefinition {
  return {
    ...car.drivetrain.brakes,
    biasFront: setup.brakes.biasFront,
  };
}

function createEffectiveSuspension(
  car: CarDefinition,
  setup: CarSetup,
  axle: "front" | "rear",
): SuspensionDefinition {
  return {
    ...car.suspension,
    restLengthM: Math.max(
      0.1,
      car.suspension.restLengthM + setup.suspension.rideHeightM[axle],
    ),
    springRateNPerM: setup.suspension.springRateNPerM[axle],
    damperCompressionNsPerM:
      setup.suspension.damperCompressionNsPerM[axle],
    damperReboundNsPerM: setup.suspension.damperReboundNsPerM[axle],
  };
}

function copyVector(out: Vector, input: Vector): void {
  out.x = input.x;
  out.y = input.y;
  out.z = input.z;
}

function tupleToVector(
  value: readonly [number, number, number],
): Vector {
  return { x: value[0], y: value[1], z: value[2] };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function wrapAngle(angle: number): number {
  return ((angle + Math.PI) % TAU + TAU) % TAU - Math.PI;
}
