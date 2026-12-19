export interface MotionSampleInput {
  withGravity?: { x: number; y: number; z: number } | null;
  linear?: { x: number; y: number; z: number } | null;
  rotationRate?: { alpha: number; beta: number; gamma: number } | null;
  timestampMs: number;
}

export type StepLockState = 'idle' | 'confirming' | 'walking' | 'flip_rejected';

export interface StepDetectorResult {
  stepsAdded: number;
  accelMagnitude: number;
  cadenceSpm: number;
  lockState: StepLockState;
  pendingBeats: number;
}

const MIN_STEP_INTERVAL_MS = 260;
const MAX_CANDIDATE_GAP_MS = 1250;
const WALK_TIMEOUT_MS = 2200;
const REQUIRED_CONFIRM_BEATS = 3;
const SLIDING_WINDOW_MS = 1800;
const MIN_WINDOW_SPAN = 0.56;
const FLIP_GYRO_THRESHOLD_DPS = 310;
const HARD_SHAKE_GYRO_THRESHOLD_DPS = 400;
const ORIENTATION_FLIP_DOT_MIN = 0.35; // ~70 deg orientation shift within ~750ms

interface TimedScalar {
  t: number;
  v: number;
}

interface TimedOrient {
  t: number;
  x: number;
  y: number;
  z: number;
}

interface CandidateBeat {
  t: number;
  ox: number;
  oy: number;
  oz: number;
}

function isFiniteVec3(
  v: { x: number; y: number; z: number } | null | undefined
): v is { x: number; y: number; z: number } {
  return Boolean(
    v &&
      Number.isFinite(v.x) &&
      Number.isFinite(v.y) &&
      Number.isFinite(v.z)
  );
}

export class GaitStepDetector {
  private gravityInitialized = false;
  private gx = 0;
  private gy = 0;
  private gz = 9.81;

  private orientInitialized = false;
  private ox = 0;
  private oy = 0;
  private oz = 1;
  private orientHistory: TimedOrient[] = [];

  private smoothedSignal = 0;
  private dcBaseline = 0;
  private windowSamples: TimedScalar[] = [];
  private awaitingValley = false;

  private walkingConfirmed = false;
  private candidates: CandidateBeat[] = [];
  private committedStepTimes: number[] = [];
  private lastCommittedStepMs = 0;
  private flipBlockUntilMs = 0;
  private lastSampleMs = 0;

  public reset(): void {
    this.gravityInitialized = false;
    this.gx = 0;
    this.gy = 0;
    this.gz = 9.81;
    this.orientInitialized = false;
    this.ox = 0;
    this.oy = 0;
    this.oz = 1;
    this.orientHistory = [];
    this.smoothedSignal = 0;
    this.dcBaseline = 0;
    this.windowSamples = [];
    this.awaitingValley = false;
    this.walkingConfirmed = false;
    this.candidates = [];
    this.committedStepTimes = [];
    this.lastCommittedStepMs = 0;
    this.flipBlockUntilMs = 0;
    this.lastSampleMs = 0;
  }

  public process(input: MotionSampleInput): StepDetectorResult {
    const now = input.timestampMs;
    if (this.lastSampleMs > 0 && now - this.lastSampleMs > 4000) {
      this.awaitingValley = false;
      this.candidates = [];
      this.walkingConfirmed = false;
      this.windowSamples = [];
      this.orientHistory = [];
    }

    const dtMs =
      this.lastSampleMs > 0
        ? Math.min(250, Math.max(4, now - this.lastSampleMs))
        : 20;
    const dtSec = dtMs / 1000;
    this.lastSampleMs = now;

    const wg = isFiniteVec3(input.withGravity) ? input.withGravity : null;
    const lin = isFiniteVec3(input.linear) ? input.linear : null;

    let instUx = this.ox;
    let instUy = this.oy;
    let instUz = this.oz;
    let hasInstOrient = false;

    if (wg) {
      if (!this.gravityInitialized) {
        this.gx = wg.x;
        this.gy = wg.y;
        this.gz = wg.z;
        this.gravityInitialized = true;
      } else {
        const alphaG = dtSec / (0.72 + dtSec);
        this.gx = this.gx * (1 - alphaG) + wg.x * alphaG;
        this.gy = this.gy * (1 - alphaG) + wg.y * alphaG;
        this.gz = this.gz * (1 - alphaG) + wg.z * alphaG;
      }

      const wgMag = Math.hypot(wg.x, wg.y, wg.z);
      if (wgMag > 3) {
        instUx = wg.x / wgMag;
        instUy = wg.y / wgMag;
        instUz = wg.z / wgMag;
        hasInstOrient = true;
        if (!this.orientInitialized) {
          this.ox = instUx;
          this.oy = instUy;
          this.oz = instUz;
          this.orientInitialized = true;
        } else {
          const alphaO = dtSec / (0.1 + dtSec);
          const nx = this.ox * (1 - alphaO) + instUx * alphaO;
          const ny = this.oy * (1 - alphaO) + instUy * alphaO;
          const nz = this.oz * (1 - alphaO) + instUz * alphaO;
          const nMag = Math.hypot(nx, ny, nz) || 1;
          this.ox = nx / nMag;
          this.oy = ny / nMag;
          this.oz = nz / nMag;
        }
        this.orientHistory.push({ t: now, x: this.ox, y: this.oy, z: this.oz });
        while (
          this.orientHistory.length > 0 &&
          now - this.orientHistory[0].t > 780
        ) {
          this.orientHistory.shift();
        }
      }
    }

    const hasUsableLinear =
      Boolean(lin) &&
      (Math.abs(lin!.x) > 0.001 ||
        Math.abs(lin!.y) > 0.001 ||
        Math.abs(lin!.z) > 0.001);

    let lx = 0;
    let ly = 0;
    let lz = 0;
    if (hasUsableLinear && lin) {
      lx = lin.x;
      ly = lin.y;
      lz = lin.z;
    } else if (wg) {
      lx = wg.x - this.gx;
      ly = wg.y - this.gy;
      lz = wg.z - this.gz;
    }

    const dynMag = Math.hypot(lx, ly, lz);
    const gMag = Math.hypot(this.gx, this.gy, this.gz);

    // Bipolar Earth-vertical projection preserves step cycle polarity (+/-) at any phone tilt
    let rawSignal = dynMag;
    if (gMag > 3 && this.gravityInitialized) {
      const vProj = (lx * this.gx + ly * this.gy + lz * this.gz) / gMag;
      const sign = vProj >= 0 ? 1 : -1;
      const tiltBoost = Math.min(dynMag, Math.abs(vProj) * 1.45);
      rawSignal = vProj * 0.78 + sign * tiltBoost * 0.22;
    }

    // Time-constant bandpass: smooth >3Hz jitter, remove ultra-slow drift
    const alphaSmooth = dtSec / (0.055 + dtSec);
    this.smoothedSignal =
      this.smoothedSignal * (1 - alphaSmooth) + rawSignal * alphaSmooth;

    const alphaDc = dtSec / (1.6 + dtSec);
    this.dcBaseline =
      this.dcBaseline * (1 - alphaDc) + this.smoothedSignal * alphaDc;

    const wave = this.smoothedSignal - this.dcBaseline;

    this.windowSamples.push({ t: now, v: wave });
    while (
      this.windowSamples.length > 0 &&
      now - this.windowSamples[0].t > SLIDING_WINDOW_MS
    ) {
      this.windowSamples.shift();
    }

    let winMin = wave;
    let winMax = wave;
    for (let i = 0; i < this.windowSamples.length; i++) {
      const val = this.windowSamples[i].v;
      if (val < winMin) winMin = val;
      if (val > winMax) winMax = val;
    }
    const winSpan = winMax - winMin;
    const winMid = (winMin + winMax) / 2;

    // Flip/shake guard: detect >70 deg reorientations OR extreme rotational whips
    let flipDetected = false;
    if (this.orientHistory.length >= 2) {
      for (let i = 0; i < this.orientHistory.length; i++) {
        const ref = this.orientHistory[i];
        if (now - ref.t < 90) break;
        const smoothDot = ref.x * this.ox + ref.y * this.oy + ref.z * this.oz;
        const instDot = hasInstOrient
          ? ref.x * instUx + ref.y * instUy + ref.z * instUz
          : smoothDot;
        if (smoothDot < ORIENTATION_FLIP_DOT_MIN || instDot < ORIENTATION_FLIP_DOT_MIN) {
          flipDetected = true;
          break;
        }
      }
    }

    const rot = input.rotationRate;
    const rotDegPerSec =
      rot &&
      Number.isFinite(rot.alpha) &&
      Number.isFinite(rot.beta) &&
      Number.isFinite(rot.gamma)
        ? Math.hypot(rot.alpha, rot.beta, rot.gamma)
        : 0;

    if (flipDetected || rotDegPerSec > FLIP_GYRO_THRESHOLD_DPS) {
      this.flipBlockUntilMs = Math.max(
        this.flipBlockUntilMs,
        now + (flipDetected ? 680 : 500)
      );
      if (!this.walkingConfirmed) {
        this.candidates = [];
      } else if (
        (flipDetected || rotDegPerSec > HARD_SHAKE_GYRO_THRESHOLD_DPS) &&
        now - this.lastCommittedStepMs > 650
      ) {
        this.walkingConfirmed = false;
        this.candidates = [];
      }
    }

    // Reject sudden phone drops or hard desk slams
    if (dynMag > 28) {
      this.flipBlockUntilMs = Math.max(this.flipBlockUntilMs, now + 450);
      if (!this.walkingConfirmed) {
        this.candidates = [];
      }
    }

    if (
      this.walkingConfirmed &&
      this.lastCommittedStepMs > 0 &&
      now - this.lastCommittedStepMs > WALK_TIMEOUT_MS
    ) {
      this.walkingConfirmed = false;
      this.candidates = [];
    }

    if (
      !this.walkingConfirmed &&
      this.candidates.length > 0 &&
      now - this.candidates[this.candidates.length - 1].t > MAX_CANDIDATE_GAP_MS
    ) {
      this.candidates = [];
    }

    const posThreshold = Math.max(0.3, winMid + winSpan * 0.22);
    const negThreshold = Math.min(-0.14, winMid - winSpan * 0.16);

    if (this.awaitingValley && wave <= negThreshold) {
      this.awaitingValley = false;
    }

    let stepsAdded = 0;

    if (
      !this.awaitingValley &&
      winSpan >= MIN_WINDOW_SPAN &&
      wave >= posThreshold &&
      now >= this.flipBlockUntilMs
    ) {
      this.awaitingValley = true;

      if (!this.walkingConfirmed) {
        const lastCand =
          this.candidates.length > 0
            ? this.candidates[this.candidates.length - 1].t
            : 0;
        const dt = lastCand > 0 ? now - lastCand : MAX_CANDIDATE_GAP_MS;

        if (lastCand === 0 || dt >= MIN_STEP_INTERVAL_MS) {
          const beat: CandidateBeat = {
            t: now,
            ox: this.ox,
            oy: this.oy,
            oz: this.oz,
          };
          if (dt > MAX_CANDIDATE_GAP_MS) {
            this.candidates = [beat];
          } else {
            this.candidates.push(beat);
          }

          if (this.candidates.length >= REQUIRED_CONFIRM_BEATS) {
            const c0 = this.candidates[0];
            const c1 = this.candidates[1];
            const c2 = this.candidates[2];
            const d1 = c1.t - c0.t;
            const d2 = c2.t - c1.t;
            const minD = Math.min(d1, d2);
            const maxD = Math.max(d1, d2);
            const dot01 = c0.ox * c1.ox + c0.oy * c1.oy + c0.oz * c1.oz;
            const dot12 = c1.ox * c2.ox + c1.oy * c2.oy + c1.oz * c2.oz;
            const dot02 = c0.ox * c2.ox + c0.oy * c2.oy + c0.oz * c2.oz;
            const orientConsistent =
              Math.min(dot01, dot12, dot02) >= ORIENTATION_FLIP_DOT_MIN;

            if (
              minD >= MIN_STEP_INTERVAL_MS &&
              maxD / minD <= 2.35 &&
              orientConsistent
            ) {
              this.walkingConfirmed = true;
              stepsAdded = REQUIRED_CONFIRM_BEATS;
              this.lastCommittedStepMs = now;
              this.committedStepTimes = [
                ...this.committedStepTimes.filter((t) => now - t < 10000),
                c0.t,
                c1.t,
                c2.t,
              ];
              this.candidates = [];
            } else {
              this.candidates.shift();
            }
          }
        }
      } else {
        const dt = now - this.lastCommittedStepMs;
        if (dt >= MIN_STEP_INTERVAL_MS) {
          stepsAdded = 1;
          this.lastCommittedStepMs = now;
          this.committedStepTimes = [
            ...this.committedStepTimes.filter((t) => now - t < 10000),
            now,
          ];
        }
      }
    }

    this.committedStepTimes = this.committedStepTimes.filter(
      (t) => now - t < 10000
    );
    let cadenceSpm = 0;
    if (this.committedStepTimes.length >= 2) {
      const spanMs = Math.max(
        1000,
        this.committedStepTimes[this.committedStepTimes.length - 1] -
          this.committedStepTimes[0]
      );
      const intervals = this.committedStepTimes.length - 1;
      cadenceSpm = Math.min(
        210,
        Math.round((intervals / (spanMs / 1000)) * 60)
      );
    }

    const lockState: StepLockState =
      now < this.flipBlockUntilMs
        ? 'flip_rejected'
        : this.walkingConfirmed
        ? 'walking'
        : this.candidates.length > 0
        ? 'confirming'
        : 'idle';

    return {
      stepsAdded,
      accelMagnitude: Math.round(dynMag * 100) / 100,
      cadenceSpm,
      lockState,
      pendingBeats: this.candidates.length,
    };
  }
}
