import { RECONNECT_FAIL_FACTOR, TIMINGS } from '../config';
import { RecoveryRun } from '../engine';
import { SERVICE_LABELS, recoveryLevels } from '../graph';
import type { ServiceId } from '../types';

/**
 * Variant B — Conservative Recovery (flag variation key `conservative`).
 *
 * Analyses the dependency graph, restores foundational services first, validates each
 * service individually, and recovers dependents in safe dependency groups. Degraded
 * services are reconnected rather than restarted when possible. Avoids premature
 * activation but pays analysis/validation time, and services left waiting can decay.
 */
export class ConservativeRun extends RecoveryRun {
  private levels: ServiceId[][] = [];

  protected start(): void {
    const detect = this.beginAction('system', 'detect');
    this.log('detect', 'Alert fired — conservative playbook engaged');
    this.at(TIMINGS.detect, () => {
      this.endAction(detect, 'success');
      const analyze = this.beginAction('system', 'analyze');
      this.log('plan', 'Analysing service dependency graph');
      this.at(TIMINGS.analyze, () => {
        this.endAction(analyze, 'success');
        this.levels = recoveryLevels(this.sc.initial);
        this.log(
          'plan',
          `Recovery order: ${this.levels.map((g) => g.map((s) => SERVICE_LABELS[s]).join(' + ')).join(' → ')}`,
        );
        for (const g of this.levels.slice(1)) for (const s of g) this.setState(s, 'waiting');
        this.runLevel(0);
      });
    });
  }

  private runLevel(i: number): void {
    const group = this.levels[i];
    if (!group) {
      this.finalCheck();
      return;
    }
    const pending = new Set(group);
    const done = (s: ServiceId) => {
      pending.delete(s);
      if (pending.size === 0) this.runLevel(i + 1);
    };
    for (const s of group) this.started.add(s);
    for (const s of group) this.recover(s, () => done(s));
  }

  private recover(s: ServiceId, done: () => void): void {
    if (this.condition[s] === 'degraded') {
      const a = this.beginAction(s, 'reconnect');
      this.setState(s, 'recovering');
      this.log('action', `Reconnecting ${SERVICE_LABELS[s]} to restored dependencies`, s);
      this.at(TIMINGS.reconnect, () => {
        const f = this.sc.fates[s];
        if ((f.healthU[0] ?? 1) < f.fragility * RECONNECT_FAIL_FACTOR) {
          this.endAction(a, 'failed');
          this.log('failure', `${SERVICE_LABELS[s]} did not recover on reconnect — restart required`, s);
          this.restart(s, done);
        } else {
          this.endAction(a, 'success');
          this.validate(s, done);
        }
      });
      return;
    }
    this.restart(s, done);
  }

  private restart(s: ServiceId, done: () => void): void {
    const attempt = this.nextAttempt(s);
    if (attempt === null) {
      // Secondary-failure origin: a degraded service that decayed while waiting.
      this.escalate(s, this.decayed.has(s));
      return;
    }
    const concurrent = this.countRestarting() + 1;
    this.setState(s, 'restarting');
    const a = this.beginAction(s, 'restart', attempt);
    this.log(attempt > 0 ? 'retry' : 'action', `${attempt > 0 ? `Controlled retry #${attempt}: restarting` : 'Restarting'} ${SERVICE_LABELS[s]}`, s);
    this.at(this.restartDuration(s, attempt, concurrent), () => {
      if ((this.sc.fates[s].restartFailU[attempt] ?? 1) < this.sc.restartFailP) {
        this.endAction(a, 'failed');
        this.setState(s, 'failed');
        this.log('failure', `${SERVICE_LABELS[s]} restart failed`, s);
        this.at(TIMINGS.retryBackoff, () => this.restart(s, done));
        return;
      }
      this.endAction(a, 'success');
      this.condition[s] = 'ok';
      this.validate(s, done);
    });
  }

  private validate(s: ServiceId, done: () => void): void {
    const a = this.beginAction(s, 'validate');
    this.setState(s, 'validating');
    this.log('validation', `Validating ${SERVICE_LABELS[s]}`, s);
    this.at(this.sc.fates[s].validationSeconds, () => {
      this.endAction(a, 'success');
      this.condition[s] = 'ok';
      this.setState(s, 'restored');
      this.log('success', `${SERVICE_LABELS[s]} validated and restored`, s);
      done();
    });
  }

  private finalCheck(): void {
    const a = this.beginAction('system', 'health_check');
    this.log('validation', 'Final system-wide health check');
    this.at(TIMINGS.finalHealthCheck, () => {
      this.endAction(a, 'success');
      this.healthChecksPassed = true;
      const tr = this.beginAction('system', 'traffic_restore');
      this.log('validation', 'All health checks passed — restoring traffic');
      this.at(TIMINGS.trafficRestore, () => {
        this.endAction(tr, 'success');
        this.log('success', 'Full production traffic restored');
        this.finish('recovered');
      });
    });
  }
}
