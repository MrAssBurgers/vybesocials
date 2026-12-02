export interface PosePoint { x: number; y: number; visibility: number }
type Side = 'left' | 'right';
type Status = 'calibrating' | 'standing' | 'lowered' | 'lost' | 'multiple' | 'position';
interface Sample {
  side: Side;
  angle: number;
  legLength: number;
  ankleX: number;
  ankleY: number;
  hipY: number;
  confidence: number;
}
export interface SquatReading { count: number; status: Status }

function legSample(points: readonly PosePoint[], aspect: number, side: Side): Sample | null {
  const offset = side === 'left' ? 0 : 1;
  const [shoulder, hip, knee, ankle] = [11, 23, 25, 27].map(index => points[index + offset]);
  if (![shoulder, hip, knee, ankle, points[0]].every(point =>
    point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.visibility >= 0.65 &&
    point.x >= 0.01 && point.x <= 0.99 && point.y >= 0.01 && point.y <= 0.99)) return null;
  const thighX = (hip.x - knee.x) * aspect;
  const thighY = hip.y - knee.y;
  const shinX = (ankle.x - knee.x) * aspect;
  const shinY = ankle.y - knee.y;
  const thigh = Math.hypot(thighX, thighY);
  const shin = Math.hypot(shinX, shinY);
  if (thigh < 0.045 || shin < 0.045 || shoulder.y >= hip.y || hip.y >= ankle.y) return null;
  const cos = (thighX * shinX + thighY * shinY) / (thigh * shin);
  const angle = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
  return {
    side, angle, legLength: thigh + shin, ankleX: ankle.x * aspect, ankleY: ankle.y, hipY: hip.y,
    confidence: Math.min(shoulder.visibility, hip.visibility, knee.visibility, ankle.visibility),
  };
}

function selectLeg(points: readonly PosePoint[], aspect: number, side?: Side) {
  if (side) return legSample(points, aspect, side);
  const left = legSample(points, aspect, 'left');
  const right = legSample(points, aspect, 'right');
  if (!left || !right) return left ?? right;
  return left.confidence >= right.confidence ? left : right;
}

function consistentPosition(base: Sample, sample: Sample) {
  const ankleShift = Math.hypot(sample.ankleX - base.ankleX, sample.ankleY - base.ankleY);
  const scale = sample.legLength / base.legLength;
  return ankleShift < base.legLength * 0.30 && scale > 0.72 && scale < 1.35;
}

/** Ephemeral geometric tracking. No images, identity template or landmarks leave the camera loop. */
export class SquatCounter {
  private base: Sample | null = null;
  private status: Status = 'calibrating';
  private count = 0;
  private lastFrame: number | null = null;
  private stableSince = 0;
  private thresholdSince: number | null = null;
  private bottomAt = 0;
  private filteredAngle = 0;
  private filteredHip = 0;

  private reset(status: Status) {
    this.base = null;
    this.thresholdSince = null;
    this.status = status;
  }
  private reading(): SquatReading { return { count: this.count, status: this.status }; }

  observe(poses: readonly (readonly PosePoint[])[], timeMs: number, aspect: number): SquatReading {
    if (!Number.isFinite(timeMs) || !Number.isFinite(aspect) || aspect <= 0) {
      this.reset('lost');
      return this.reading();
    }
    if (this.lastFrame !== null && timeMs <= this.lastFrame) return this.reading();
    if (this.lastFrame !== null && timeMs - this.lastFrame > 700) this.reset('calibrating');
    this.lastFrame = timeMs;
    if (poses.length !== 1) {
      this.reset(poses.length > 1 ? 'multiple' : 'lost');
      return this.reading();
    }
    const sample = selectLeg(poses[0], aspect, this.base?.side);
    if (!sample) {
      this.reset('lost');
      return this.reading();
    }
    if (this.base && !consistentPosition(this.base, sample)) {
      this.reset('position');
      return this.reading();
    }
    if (!this.base) {
      this.status = 'calibrating';
      if (sample.angle >= 155) {
        this.base = sample;
        this.filteredAngle = sample.angle;
        this.filteredHip = sample.hipY;
        this.stableSince = timeMs;
      }
      return this.reading();
    }
    if (this.status === 'calibrating') {
      if (sample.angle < 150 || Math.abs(sample.hipY - this.base.hipY) > this.base.legLength * 0.07) this.reset('calibrating');
      else if (timeMs - this.stableSince >= 650) this.status = 'standing';
      return this.reading();
    }

    // Separate down/up thresholds, filtered measurements and consecutive observations
    // prevent jitter or lingering at either extreme from manufacturing a second rep.
    this.filteredAngle += 0.55 * (sample.angle - this.filteredAngle);
    this.filteredHip += 0.55 * (sample.hipY - this.filteredHip);
    const dip = (this.filteredHip - this.base.hipY) / this.base.legLength;
    const atThreshold = this.status === 'standing'
      ? this.filteredAngle <= Math.min(120, this.base.angle - 38) && dip > 0.10
      : this.filteredAngle >= this.base.angle - 16 && dip < 0.12;
    if (this.status === 'lowered' && timeMs - this.bottomAt > 15000) {
      this.reset('calibrating');
    } else if (!atThreshold) {
      this.thresholdSince = null;
    } else if (this.thresholdSince === null) {
      this.thresholdSince = timeMs;
    } else if (timeMs - this.thresholdSince >= 120) {
      if (this.status === 'standing') {
        this.status = 'lowered';
        this.bottomAt = timeMs;
      } else if (timeMs - this.bottomAt >= 300) {
        this.status = 'standing';
        this.count = Math.min(100, this.count + 1);
      }
      this.thresholdSince = null;
    }
    return this.reading();
  }
}
