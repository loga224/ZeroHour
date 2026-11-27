import { DEGRADED_RESTART_FACTOR, MAX_RESTARTS_PER_SERVICE, SIM_HARD_LIMIT_SECONDS } from './config';
import { DEPENDENCIES, SERVICE_LABELS } from './graph';
import { evaluateOutcome } from './outcome';
import { affectedServices } from './scenarios';
import {
  SERVICE_IDS,
  type ActionOutcome,
  type ActionType,
  type Condition,
  type RecoveryAction,
  type Scenario,
  type ServiceId,
  type ServiceState,
  type Strategy,
  type TimelineEntry,
  type TimelineKind,
  type Transition,
  type TrialResult,
  type TrialStatus,
} from './types';

interface QueuedEvent {
  t: number;
  seq: number;
  fn: () => void;
}

/** Minimal discrete-event scheduler on a virtual clock (no real waiting). */
export class VirtualClock {
  private now = 0;
  private seq = 0;
  private queue: QueuedEvent[] = [];

  get time(): number {
    return this.now;
  }
  get pending(): number {
    return this.queue.length;
  }
  schedule(delay: number, fn: () => void): void {
    if (!(delay >= 0) || !Number.isFinite(delay)) throw new Error(`Invalid delay ${delay}`);
    const ev = { t: this.now + delay, seq: this.seq++, fn };
    // Stable insertion: by time, then FIFO.
    let i = this.queue.length;
    while (i > 0) {
      const prev = this.queue[i - 1] as QueuedEvent;
      if (prev.t < ev.t || (prev.t === ev.t && prev.seq < ev.seq)) break;
      i--;
    }
    this.queue.splice(i, 0, ev);
  }
  /** Pops and runs the next event. Returns false if the queue is empty. */
  step(): boolean {
    const ev = this.queue.shift();
    if (!ev) return false;
    this.now = ev.t;
    ev.fn();
    return true;
  }
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Shared state + helpers for a single recovery trial. Strategies extend this. */
export abstract class RecoveryRun {
  protected readonly clock = new VirtualClock();
  protected readonly states = {} as Record<ServiceId, ServiceState>;
  protected readonly condition = {} as Record<ServiceId, Condition>;
  protected readonly attempts = {} as Record<ServiceId, number>;
  protected readonly started = new Set<ServiceId>();
  /** Services that decayed from degraded to failed (a secondary failure). */
  protected readonly decayed = new Set<ServiceId>();
  protected readonly affected: ServiceId[];
  protected retryCount = 0;
  protected secondaryFailureCount = 0;
  protected unresolvedSecondary = 0;
  protected healthChecksPassed = false;
  private finished: { status: TrialStatus; t: number } | null = null;
  private actionSeq = 0;
  readonly timeline: TimelineEntry[] = [];
  readonly transitions: Transition[] = [];
  readonly actions: RecoveryAction[] = [];

  constructor(
    protected readonly sc: Scenario,
    readonly strategy: Strategy,
  ) {
    this.affected = affectedServices(sc);
    for (const s of SERVICE_IDS) {
      this.condition[s] = sc.initial[s];
      this.attempts[s] = 0;
      const st: ServiceState = sc.initial[s] === 'ok' ? 'operational' : sc.initial[s];
      this.states[s] = st;
      this.transitions.push({ t: 0, service: s, state: st });
    }
    this.log('incident', `Incident injected: ${this.affected.map((s) => `${SERVICE_LABELS[s]} ${sc.initial[s]}`).join(', ')}`);
    // Degraded services decay to failed if left untouched too long (connection-pool exhaustion).
    for (const s of this.affected) {
      if (sc.initial[s] !== 'degraded') continue;
      this.clock.schedule(sc.decaySeconds, () => {
        if (this.finished || this.started.has(s) || this.condition[s] !== 'degraded') return;
        this.condition[s] = 'failed';
        this.decayed.add(s);
        this.secondaryFailureCount++;
        this.setState(s, 'failed');
        this.log('secondary', `${SERVICE_LABELS[s]} exhausted its connection pool while waiting and failed`, s);
      });
    }
  }

  protected get t(): number {
    return this.clock.time;
  }
  protected get isFinished(): boolean {
    return this.finished !== null;
  }

  protected at(delay: number, fn: () => void): void {
    this.clock.schedule(delay, () => {
      if (!this.finished) fn();
    });
  }

  protected setState(s: ServiceId, state: ServiceState): void {
    if (this.states[s] === state) return;
    this.states[s] = state;
    this.transitions.push({ t: round(this.t), service: s, state });
  }

  protected log(kind: TimelineKind, message: string, service?: ServiceId): void {
    this.timeline.push({ t: round(this.t), kind, message, ...(service ? { service } : {}) });
  }

  protected isReady(s: ServiceId): boolean {
    const st = this.states[s];
    return st === 'operational' || st === 'restored';
  }

  protected depsReady(s: ServiceId): boolean {
    return DEPENDENCIES[s].every((d) => this.isReady(d));
  }

  protected beginAction(serviceId: ServiceId | 'system', actionType: ActionType, attempt = 0): RecoveryAction {
    const a: RecoveryAction = {
      actionId: `${this.strategy[0]}-${++this.actionSeq}`,
      serviceId,
      actionType,
      attempt,
      virtualStartTime: round(this.t),
      virtualEndTime: null,
      outcome: null,
      dependencyStatus: serviceId === 'system' ? 'n/a' : this.depsReady(serviceId) ? 'ready' : 'not_ready',
    };
    this.actions.push(a);
    return a;
  }

  protected endAction(a: RecoveryAction, outcome: ActionOutcome): void {
    a.virtualEndTime = round(this.t);
    a.outcome = outcome;
  }

  protected countRestarting(): number {
    return SERVICE_IDS.filter((s) => this.states[s] === 'restarting').length;
  }

  /** Restart duration including severity (baked into base), jitter, degraded factor and contention. */
  protected restartDuration(s: ServiceId, attempt: number, concurrent: number): number {
    const f = this.sc.fates[s];
    let d = f.baseRestartSeconds;
    if (this.condition[s] === 'degraded') d *= DEGRADED_RESTART_FACTOR;
    if (s === 'cache' && this.sc.cacheRebuild && attempt === 0) d += this.sc.cacheRebuildSeconds;
    d *= f.jitter[attempt] ?? 1;
    d *= 1 + this.sc.contentionK * Math.max(0, concurrent - 1);
    return d;
  }

  /** Reserve the next restart attempt. Returns null if the limit is exhausted. */
  protected nextAttempt(s: ServiceId): number | null {
    const attempt = this.attempts[s];
    if (attempt >= MAX_RESTARTS_PER_SERVICE) return null;
    this.attempts[s] = attempt + 1;
    if (attempt > 0) this.retryCount++;
    return attempt;
  }

  protected escalate(s: ServiceId, causedBySecondary: boolean): void {
    if (causedBySecondary) this.unresolvedSecondary++;
    this.setState(s, 'failed');
    this.log('failure', `${SERVICE_LABELS[s]} exhausted ${MAX_RESTARTS_PER_SERVICE} restart attempts — escalating to on-call engineer`, s);
    this.finish('escalated');
  }

  protected finish(status: TrialStatus): void {
    if (this.finished) return;
    this.finished = { status, t: this.t };
  }

  protected abstract start(): void;

  execute(): TrialResult {
    this.start();
    while (!this.finished && this.clock.step()) {
      if (this.t > SIM_HARD_LIMIT_SECONDS) {
        this.log('failure', 'Simulation hard limit reached');
        this.finish('timeout');
      }
    }
    if (!this.finished) this.finish('timeout');
    const fin = this.finished as { status: TrialStatus; t: number };
    const allServicesRestored = this.affected.every((s) => this.isReady(s));
    const durationSeconds = round(fin.t);
    // Evaluate the objective on the exact virtual time; rounding is for display/records only.
    const { recoverySuccess, safeRecoveryUnder120s } = evaluateOutcome({
      allServicesRestored,
      healthChecksPassed: this.healthChecksPassed,
      unresolvedSecondaryFailures: this.unresolvedSecondary,
      durationSeconds: fin.t,
    });
    this.log(
      'outcome',
      recoverySuccess
        ? `Recovery complete at T+${durationSeconds.toFixed(1)}s — ${safeRecoveryUnder120s ? 'within' : 'OUTSIDE'} the 120s objective`
        : `Recovery FAILED (${fin.status}) at T+${durationSeconds.toFixed(1)}s`,
    );
    return {
      strategy: this.strategy,
      scenarioId: this.sc.id,
      status: fin.status,
      durationSeconds,
      allServicesRestored,
      healthChecksPassed: this.healthChecksPassed,
      secondaryFailureCount: this.secondaryFailureCount,
      unresolvedSecondaryFailures: this.unresolvedSecondary,
      retryCount: this.retryCount,
      recoverySuccess,
      safeRecoveryUnder120s,
      timeline: this.timeline,
      transitions: this.transitions,
      actions: this.actions,
    };
  }
}
