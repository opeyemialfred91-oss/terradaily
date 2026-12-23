export interface MotionSampleInput {
  withGravity?: { x: number; y: number; z: number } | null;
  linear?: { x: number; y: number; z: number } | null;
  rotationRate?: { alpha: number; beta: number; gamma: number } | null;
  timestampMs: number;
}

export type StepLockState = 'idle' | 'confirming' | 'walking' | 'flip_rejected';
export type StepGuardMode = 'gyro_verified' | 'strict_no_gyro' | 'insufficient_sensors';

export interface StepDetectorResult {
  stepsAdded: number;
  accelMagnitude: number;
  cadenceSpm: number;
  lockState: StepLockState;
  pendingBeats: number;
  gyroAvailable: boolean;
  guardMode: StepGuardMode;
}

const MIN_STEP_INTERVAL_MS = 300;
const MAX_CANDIDATE_GAP_MS = 1050;
const WALK_TIMEOUT_MS = 1900;

// Standard thresholds when live gyroscope data is present
const REQUIRED_CONFIRM_BEATS_GYRO = 3;
const MIN_WINDOW_SPAN_GYRO = 1.15;
const POS_PEAK_MIN_GYRO = 0.55;
const NEG_VALLEY_MAX_GYRO = -0.35;
const MAX_CADENCE_RATIO_GYRO = 2.05;
const ORIENT_CONSISTENCY_GYRO = 0.42;

// Stricter fallback guards engaged automatically whenever gyroscope data is missing
// (never silently disable movement validation when rotationRate is unavailable)
const REQUIRED_CONFIRM_BEATS_NO_GYRO = 4;
const MIN_WINDOW_SPAN_NO_GYRO = 1.6;
const POS_PEAK_MIN_NO_GYRO = 0.72;
const NEG_VALLEY_MAX_NO_GYRO = -0.45;
const MAX_CADENCE_RATIO_NO_GYRO = 1.75;
const ORIENT_CONSISTENCY_NO_GYRO = 0.55;
const MAX_LINEAR_SHOCK_NO_GYRO = 18;

const SLIDING_WINDOW_MS = 1800;
const FLIP_GYRO_THRESHOLD_DPS = 260;
const HARD_SHAKE_GYRO_THRESHOLD_DPS = 340;
const ORIENTATION_FLIP_DOT_MIN = 0.42; // ~65 deg orientation shift within ~780ms
const MAX_LINEAR_SHOCK_GYRO = 26;
const MIN_DYNAMIC_ENERGY_RMS = 0.28;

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

function isFiniteRot3(
  r: { alpha: number; beta: number; gamma: number } | null | undefined
): r is { alpha: number; beta: number; gamma: number } {
  return Boolean(
    r &&
      Number.isFinite(r.alpha) &&
      Number.isFinite(r.beta) &&
      Number.isFinite(r.gamma)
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
  private lastGyroSampleMs = 0;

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
    this.lastGyroSampleMs = 0;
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
    const rot = isFiniteRot3(input.rotationRate) ? input.rotationRate : null;

    if (rot) {
      this.lastGyroSampleMs = now;
    }
    const gyroAvailable =
      Boolean(rot) ||
      (this.lastGyroSampleMs > 0 && now - this.lastGyroSampleMs <= 500);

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

    const hasOrientationRef = this.gravityInitialized && this.orientInitialized;
    const guardMode: StepGuardMode = gyroAvailable
      ? 'gyro_verified'
      : hasOrientationRef
      ? 'strict_no_gyro'
      : 'insufficient_sensors';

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
    let sumSq = 0;
    for (let i = 0; i < this.windowSamples.length; i++) {
      const val = this.windowSamples[i].v;
      if (val < winMin) winMin = val;
      if (val > winMax) winMax = val;
      sumSq += val * val;
    }
    const winSpan = winMax - winMin;
    const winMid = (winMin + winMax) / 2;
    const windowRms = Math.sqrt(sumSq / Math.max(1, this.windowSamples.length));

    // Flip/shake guard: detect >65 deg reorientations OR extreme rotational whips
    let flipDetected = false;
    if (this.orientHistory.length >= 2) {
      for (let i = 0; i < this.orientHistory.length; i++) {
        const ref = this.orientHistory[i];
        if (now - ref.t < 90) break;
        const smoothDot = ref.x * this.ox + ref.y * this.oy + ref.z * this.oz;
        const instDot = hasInstOrient
          ? ref.x * instUx + ref.y * instUy + ref.z * instUz
          : smoothDot;
        if (
          smoothDot < ORIENTATION_FLIP_DOT_MIN ||
          instDot < ORIENTATION_FLIP_DOT_MIN
        ) {
          flipDetected = true;
          break;
        }
      }
    }

    const rotDegPerSec = rot
      ? Math.hypot(rot.alpha, rot.beta, rot.gamma)
      : null;

    if (
      flipDetected ||
      (rotDegPerSec !== null && rotDegPerSec > FLIP_GYRO_THRESHOLD_DPS)
    ) {
      this.flipBlockUntilMs = Math.max(
        this.flipBlockUntilMs,
        now + (flipDetected ? 720 : 560)
      );
      if (!this.walkingConfirmed) {
        this.candidates = [];
      } else if (
        (flipDetected ||
          (rotDegPerSec !== null && rotDegPerSec > HARD_SHAKE_GYRO_THRESHOLD_DPS)) &&
        now - this.lastCommittedStepMs > 550
      ) {
        this.walkingConfirmed = false;
        this.candidates = [];
      }
    }

    // Reject sudden phone drops, desk slams, or high-energy shakes (tighter without gyro)
    const maxLinearShock = gyroAvailable
      ? MAX_LINEAR_SHOCK_GYRO
      : MAX_LINEAR_SHOCK_NO_GYRO;
    if (dynMag > maxLinearShock) {
      this.flipBlockUntilMs = Math.max(this.flipBlockUntilMs, now + 520);
      this.candidates = [];
      if (!gyroAvailable) {
        this.walkingConfirmed = false;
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

    const requiredConfirmBeats = gyroAvailable
      ? REQUIRED_CONFIRM_BEATS_GYRO
      : REQUIRED_CONFIRM_BEATS_NO_GYRO;
    const minWindowSpan = gyroAvailable
      ? MIN_WINDOW_SPAN_GYRO
      : MIN_WINDOW_SPAN_NO_GYRO;
    const posPeakMin = gyroAvailable ? POS_PEAK_MIN_GYRO : POS_PEAK_MIN_NO_GYRO;
    const negValleyMax = gyroAvailable ? NEG_VALLEY_MAX_GYRO : NEG_VALLEY_MAX_NO_GYRO;
    const maxCadenceRatio = gyroAvailable
      ? MAX_CADENCE_RATIO_GYRO
      : MAX_CADENCE_RATIO_NO_GYRO;
    const orientConsistencyMin = gyroAvailable
      ? ORIENT_CONSISTENCY_GYRO
      : ORIENT_CONSISTENCY_NO_GYRO;

    const posThreshold = Math.max(posPeakMin, winMid + winSpan * 0.24);
    const negThreshold = Math.min(negValleyMax, winMid - winSpan * 0.2);

    if (this.awaitingValley && wave <= negThreshold) {
      this.awaitingValley = false;
    }

    let stepsAdded = 0;

    // Never allow unguarded linear-only shakes to commit steps when BOTH gyroscope and gravity orientation are missing
    const movementValidationAvailable = guardMode !== 'insufficient_sensors';

    if (
      movementValidationAvailable &&
      !this.awaitingValley &&
      winSpan >= minWindowSpan &&
      windowRms >= MIN_DYNAMIC_ENERGY_RMS &&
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

          if (this.candidates.length >= requiredConfirmBeats) {
            const recent = this.candidates.slice(0, requiredConfirmBeats);
            const intervals: number[] = [];
            let orientConsistent = true;

            for (let i = 1; i < recent.length; i++) {
              intervals.push(recent[i].t - recent[i - 1].t);
            }
            for (let i = 0; i < recent.length; i++) {
              for (let j = i + 1; j < recent.length; j++) {
                const dot =
                  recent[i].ox * recent[j].ox +
                  recent[i].oy * recent[j].oy +
                  recent[i].oz * recent[j].oz;
                if (dot < orientConsistencyMin) {
                  orientConsistent = false;
                  break;
                }
              }
              if (!orientConsistent) break;
            }

            const minD = Math.min(...intervals);
            const maxD = Math.max(...intervals);

            if (
              minD >= MIN_STEP_INTERVAL_MS &&
              maxD <= MAX_CANDIDATE_GAP_MS &&
              maxD / minD <= maxCadenceRatio &&
              orientConsistent
            ) {
              this.walkingConfirmed = true;
              stepsAdded = requiredConfirmBeats;
              this.lastCommittedStepMs = now;
              this.committedStepTimes = [
                ...this.committedStepTimes.filter((t) => now - t < 10000),
                ...recent.map((c) => c.t),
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
      gyroAvailable,
      guardMode,
    };
  }
}
