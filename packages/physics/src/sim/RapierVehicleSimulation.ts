import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import type {
  Ray,
  RigidBody,
  Rotation,
  Vector,
  World,
} from "@dimforge/rapier3d-deterministic-compat";
import {
  CAR_SPAWN,
  GROUND_SIZE_M,
  PROTOTYPE_CAR_DEFINITION,
  SIM_DT_SECONDS,
  WORLD_OBSTACLES,
  type CarDefinition,
  type SimSnapshot,
} from "@auto-life/shared";

import { cos, sin } from "../math/trig";
import type { Simulation } from "./types";

const GRAVITY: Vector = { x: 0, y: -9.81, z: 0 };
const IDENTITY_ROTATION: Rotation = { x: 0, y: 0, z: 0, w: 1 };
const STATIC_RAY_PADDING_M = 0.002;
const SOLVER_ITERATIONS = 12;

interface WheelRuntime {
  readonly definition: CarDefinition["wheels"][number];
  readonly worldHardpoint: Vector;
  compressionM: number;
  contact: boolean;
  spinRad: number;
  steerRad: number;
}

/**
 * Chassis and raycast suspension. Tires and the drivetrain are added in chunk
 * 4b; this stage intentionally lets the body settle under gravity so the
 * spring/damper/bump-stop system can be validated in isolation.
 */
export class RapierVehicleSimulation implements Simulation {
  tick = 0;
  simTimeSeconds = 0;

  private readonly car: CarDefinition;
  private readonly world: World;
  private readonly chassis: RigidBody;
  private readonly wheels: WheelRuntime[];
  private readonly ray: Ray;
  private readonly bodyTranslation: Vector = { x: 0, y: 0, z: 0 };
  private readonly bodyRotation: Rotation = { x: 0, y: 0, z: 0, w: 1 };
  private readonly bodyLinvel: Vector = { x: 0, y: 0, z: 0 };
  private readonly bodyAngvel: Vector = { x: 0, y: 0, z: 0 };
  private readonly pointVelocity: Vector = { x: 0, y: 0, z: 0 };
  private readonly down: Vector = { x: 0, y: 0, z: 0 };
  private readonly impulse: Vector = { x: 0, y: 0, z: 0 };

  constructor(car: CarDefinition = PROTOTYPE_CAR_DEFINITION) {
    this.car = car;
    this.world = new RAPIER.World(GRAVITY);
    this.world.timestep = SIM_DT_SECONDS;
    this.world.numSolverIterations = SOLVER_ITERATIONS;

    this.createStaticWorld();
    this.chassis = this.createChassis();
    this.wheels = car.wheels.map((definition) => ({
      definition,
      worldHardpoint: { x: 0, y: 0, z: 0 },
      compressionM: 0,
      contact: false,
      spinRad: 0,
      steerRad: 0,
    }));
    this.ray = new RAPIER.Ray(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: -1, z: 0 },
    );
  }

  step(): void {
    this.tick += 1;
    this.readChassisState();

    for (const wheel of this.wheels) {
      this.updateSuspension(wheel);
    }

    this.world.step();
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
    out.speedMs = Math.sqrt(
      velocity.x * velocity.x +
        velocity.y * velocity.y +
        velocity.z * velocity.z,
    );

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

  dispose(): void {
    this.world.free();
  }

  /** Diagnostics only: allows tests and the debug overlay to spot sleep. */
  isSleeping(): boolean {
    return this.chassis.isSleeping();
  }

  private createStaticWorld(): void {
    const ground = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        GROUND_SIZE_M * 0.5,
        0.5,
        GROUND_SIZE_M * 0.5,
      )
        .setFriction(1)
        .setRestitution(0),
      ground,
    );

    for (const obstacle of WORLD_OBSTACLES) {
      const [halfWidth, halfHeight, halfDepth] = obstacle.halfExtentsM;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(
          ...obstacle.positionM,
        ),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          halfWidth,
          halfHeight,
          halfDepth,
        ).setFriction(0.9),
        body,
      );
    }
  }

  private createChassis(): RigidBody {
    const halfYaw = CAR_SPAWN.yawRad * 0.5;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...CAR_SPAWN.positionM)
        .setRotation({
          x: 0,
          y: sin(halfYaw),
          z: 0,
          w: cos(halfYaw),
        })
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

    this.world.createCollider(collider, body);
    return body;
  }

  private readChassisState(): void {
    this.chassis.translation(this.bodyTranslation);
    this.chassis.rotation(this.bodyRotation);
    this.chassis.linvel(this.bodyLinvel);
    this.chassis.angvel(this.bodyAngvel);
    rotateVector(
      this.bodyRotation,
      0,
      -1,
      0,
      this.down,
    );
  }

  private updateSuspension(wheel: WheelRuntime): void {
    const definition = wheel.definition;
    const hardpoint = rotateVector(
      this.bodyRotation,
      definition.hardpointM[0],
      definition.hardpointM[1],
      definition.hardpointM[2],
      wheel.worldHardpoint,
    );
    hardpoint.x += this.bodyTranslation.x;
    hardpoint.y += this.bodyTranslation.y;
    hardpoint.z += this.bodyTranslation.z;

    this.ray.origin.x = hardpoint.x;
    this.ray.origin.y = hardpoint.y;
    this.ray.origin.z = hardpoint.z;
    this.ray.dir.x = this.down.x;
    this.ray.dir.y = this.down.y;
    this.ray.dir.z = this.down.z;

    const maxDistance =
      this.car.suspension.restLengthM +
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

    if (!hit) {
      wheel.contact = false;
      wheel.compressionM = 0;
      return;
    }

    wheel.contact = true;
    const compression = clamp(
      this.car.suspension.restLengthM +
        definition.radiusM -
        hit.timeOfImpact,
      0,
      this.car.suspension.maxCompressionM,
    );
    wheel.compressionM = compression;

    const suspension = this.car.suspension;
    let force = suspension.springRateNPerM * compression;
    if (compression > suspension.bumpStopTravelM) {
      force +=
        suspension.bumpStopRateNPerM *
        (compression - suspension.bumpStopTravelM);
    }

    this.chassis.velocityAtPoint(hardpoint, this.pointVelocity);
    const normal = hit.normal;
    const compressionVelocity = -(
      this.pointVelocity.x * normal.x +
      this.pointVelocity.y * normal.y +
      this.pointVelocity.z * normal.z
    );
    const damperRate =
      compressionVelocity >= 0
        ? suspension.damperCompressionNsPerM
        : suspension.damperReboundNsPerM;
    force += damperRate * compressionVelocity;

    if (!Number.isFinite(force) || force <= 0) {
      return;
    }

    const impulseMagnitude = force * SIM_DT_SECONDS;
    this.impulse.x = normal.x * impulseMagnitude;
    this.impulse.y = normal.y * impulseMagnitude;
    this.impulse.z = normal.z * impulseMagnitude;
    this.chassis.applyImpulseAtPoint(
      this.impulse,
      hardpoint,
      true,
    );
  }
}

/** Must be awaited once before constructing a Rapier simulation. */
let physicsInit: Promise<void> | null = null;

export function initVehiclePhysics(): Promise<void> {
  physicsInit ??= RAPIER.init();
  return physicsInit;
}

function rotateVector(
  rotation: Rotation,
  x: number,
  y: number,
  z: number,
  out: Vector,
): Vector {
  const tx = 2 * (rotation.y * z - rotation.z * y);
  const ty = 2 * (rotation.z * x - rotation.x * z);
  const tz = 2 * (rotation.x * y - rotation.y * x);
  out.x = x + rotation.w * tx + rotation.y * tz - rotation.z * ty;
  out.y = y + rotation.w * ty + rotation.z * tx - rotation.x * tz;
  out.z = z + rotation.w * tz + rotation.x * ty - rotation.y * tx;
  return out;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function tupleToVector(
  value: readonly [number, number, number],
): Vector {
  return { x: value[0], y: value[1], z: value[2] };
}
