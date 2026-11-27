import { TIMINGS } from '../config';
import { RecoveryRun } from '../engine';
import { SERVICE_LABELS } from '../graph';
import type { RecoveryAction, ServiceId } from '../types';

/**
 * Variant A — Aggressive Recovery (flag control value `aggressive`).
 *
 * Restarts every affected service in parallel immediately, fails the database over to a
 * replica when one exists, attaches traffic as soon as dependencies permit, then runs one
 * system-wide health validation. Fast when things go right; exposed to resource contention,
 * premature activation against unavailable dependencies, and cascading crashes.
 */
export class AggressiveRun extends RecoveryRun {
  private readonly latentDamage = new Set<ServiceId>();
  private readonly crashedFromSecondary = new Set<ServiceId>();
  private validating = false;

  constructor(...args: ConstructorParameters<typeof RecoveryRun>) {
    super(...args);
  }

  protected start(): void {
    const detect = this.beginAction('system', 'detect');
    this.log('detect', 'Alert fired — aggressive playbook engaged');
    this.at(TIMINGS.detect, () => {
      this.endAction(detect, 'success');
      this.log('plan', `Scheduling ${this.affected.length} parallel recovery actions (no dependency ordering)`);
      for (const s of this.affected) {
        this.started.add(s);
        if (s === 'database' && this.sc.replicaAvailable) this.failover();
        else this.restart(s);
      }
    });
  }

  private failover(): void {
    const a = this.beginAction('database', 'failover');
    this.setState('database', 'recovering');
    this.log('action', 'Promoting database replica (immediate failover)', 'database');
    this.at(this.sc.failoverSeconds, () => {
      if (this.sc.failoverU < this.sc.splitBrainP) {
        this.endAction(a, 'cascade');
        this.secondaryFailureCount++;
        this.crashedFromSecondary.add('database');
        this.setState('database', 'failed');
        this.log('secondary', 'Replica promoted with replication lag — data inconsistency detected; full restart required', 'database');
        this.restart('database');
      } else {
        this.endAction(a, 'success');
        this.condition.database = 'ok';
        this.log('success', 'Replica promoted successfully', 'database');
        this.markReady('database');
      }
    });
  }

  private restart(s: ServiceId): void {
    const attempt = this.nextAttempt(s);
    if (attempt === null) {
      this.escalate(s, this.crashedFromSecondary.has(s));
      return;
    }
    const concurrent = this.countRestarting() + 1;
    this.setState(s, 'restarting');
    const a = this.beginAction(s, 'restart', attempt);
    if (attempt > 0) this.log('retry', `Retry #${attempt} restarting ${SERVICE_LABELS[s]}`, s);
    else this.log('action', `Restarting ${SERVICE_LABELS[s]}${concurrent > 1 ? ` (${concurrent} concurrent restarts)` : ''}`, s);
    this.at(this.restartDuration(s, attempt, concurrent), () => this.onRestartDone(s, attempt, a));
  }

  private onRestartDone(s: ServiceId, attempt: number, a: RecoveryAction): void {
    const f = this.sc.fates[s];
    if ((f.restartFailU[attempt] ?? 1) < this.sc.restartFailP) {
      this.endAction(a, 'failed');
      this.setState(s, 'failed');
      this.log('failure', `${SERVICE_LABELS[s]} restart failed`, s);
      this.at(TIMINGS.retryBackoff, () => this.restart(s));
      return;
    }
    if (!this.depsReady(s)) {
      // Premature activation: dependencies are still down.
      if ((f.prematureU[attempt] ?? 1) < f.fragility) {
        this.endAction(a, 'cascade');
        this.secondaryFailureCount++;
        this.crashedFromSecondary.add(s);
        this.setState(s, 'failed');
        this.log('secondary', `${SERVICE_LABELS[s]} activated before its dependencies and crashed (cascading failure)`, s);
        this.at(TIMINGS.crashBackoff, () => this.restart(s));
        return;
      }
      this.endAction(a, 'premature');
      if ((f.healthU[attempt] ?? 1) < f.fragility) this.latentDamage.add(s);
      this.condition[s] = 'ok';
      this.setState(s, 'waiting');
      this.log('action', `${SERVICE_LABELS[s]} up but waiting on dependencies (premature activation)`, s);
      return;
    }
    this.endAction(a, 'success');
    this.condition[s] = 'ok';
    this.markReady(s);
  }

  private markReady(s: ServiceId): void {
    this.setState(s, 'restored');
    this.log('success', `${SERVICE_LABELS[s]} accepting traffic`, s);
    // Attach any waiting services whose dependencies are now all ready (fixed-point).
    let changed = true;
    while (changed) {
      changed = false;
      for (const w of this.affected) {
        if (this.states[w] === 'waiting' && this.depsReady(w)) {
          this.setState(w, 'restored');
          this.log('success', `${SERVICE_LABELS[w]} dependencies ready — traffic attached`, w);
          changed = true;
        }
      }
    }
    if (this.affected.every((x) => this.isReady(x))) this.validate();
  }

  private validate(): void {
    if (this.validating) return;
    this.validating = true;
    const a = this.beginAction('system', 'health_check');
    for (const s of this.affected) this.setState(s, 'validating');
    this.log('validation', 'System-wide health validation started');
    this.at(TIMINGS.globalValidation, () => {
      this.validating = false;
      const damaged = this.affected.filter((s) => this.latentDamage.has(s));
      for (const s of this.affected) if (!damaged.includes(s)) this.setState(s, 'restored');
      if (damaged.length > 0) {
        this.endAction(a, 'failed');
        for (const s of damaged) {
          this.latentDamage.delete(s);
          this.secondaryFailureCount++;
          this.crashedFromSecondary.add(s);
          this.setState(s, 'failed');
          this.log('secondary', `${SERVICE_LABELS[s]} failed health check (damage from premature activation) — remediation restart`, s);
        }
        for (const s of damaged) this.restart(s);
        return;
      }
      this.endAction(a, 'success');
      this.healthChecksPassed = true;
      this.log('validation', 'All health checks passed');
      const tr = this.beginAction('system', 'traffic_restore');
      this.at(TIMINGS.trafficRestore, () => {
        this.endAction(tr, 'success');
        this.log('success', 'Full production traffic restored');
        this.finish('recovered');
      });
    });
  }
}
