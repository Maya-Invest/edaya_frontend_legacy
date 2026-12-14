import type { AutoBillingOptions, AutoBillingPort, AutoBillingRun } from '../application/auto-billing';
import { SvelteMap } from 'svelte/reactivity';
import { progressChange } from '../application/auto-billing';

export type { AutoBillingOptions, AutoBillingRun } from '../application/auto-billing';

export class FeeAutoBillingState {
  options = $state<AutoBillingOptions | null>(null);
  optionsStatus = $state<'loading' | 'ready' | 'error' | 'denied'>('loading');
  runs = $state<AutoBillingRun[]>([]);
  status = $state<'loading' | 'ready' | 'error' | 'denied'>('loading');
  retrying = $state<string | null>(null);
  private optionsGeneration = 0;
  private watchGeneration = 0;
  private readonly progress = new SvelteMap<string, string>();

  private stop?: () => void;
  private disposed = false;

  constructor(private readonly port: AutoBillingPort) {}

  get scopeKey() { return this.port.identity(); }

  dispose() {
    this.disposed = true;
    this.stop?.();
    this.optionsGeneration++;
    this.watchGeneration++;
    this.options = null;
    this.runs = [];
    this.progress.clear();
    this.retrying = null;
  }

  async loadOptions() {
    if (this.disposed)
      return;
    const generation = ++this.optionsGeneration;
    const scopeKey = this.scopeKey;
    this.options = null;
    this.optionsStatus = 'loading';
    try {
      const options = await this.port.options();
      if (generation === this.optionsGeneration && scopeKey === this.scopeKey) {
        this.options = options;
        this.optionsStatus = 'ready';
      }
    }
    catch (error) {
      if (generation === this.optionsGeneration && scopeKey === this.scopeKey)
        this.optionsStatus = this.port.denied(error) ? 'denied' : 'error';
    }
  }

  watch(feeId: string) {
    this.stop?.();
    if (this.disposed)
      return () => {};
    const generation = ++this.watchGeneration;
    const scopeKey = this.scopeKey;
    let cancel: (() => void) | undefined;
    const progressKey = `${scopeKey}:${feeId}`;
    this.runs = [];
    this.status = 'loading';
    void this.loadOptions();
    const current = () => generation === this.watchGeneration && scopeKey === this.scopeKey;
    const refresh = async () => {
      try {
        const runs = await this.port.runs(feeId);
        if (!current())
          return;
        const { fingerprint, changed } = progressChange(this.progress.get(progressKey), runs);
        if (changed)
          this.port.invalidate();
        this.progress.set(progressKey, fingerprint);
        this.runs = runs;
        this.status = 'ready';
      }
      catch (error) {
        if (current())
          this.status = this.port.denied(error) ? 'denied' : 'error';
      }
      if (current() && this.status !== 'denied') {
        cancel = this.port.schedule(() => {
 if (current())
void refresh();
}, 3000);
}
    };
    void refresh();
    this.stop = () => {
      if (generation !== this.watchGeneration)
        return;
      this.watchGeneration++;
      this.optionsGeneration++;
      this.retrying = null;
      cancel?.();
    };
    return this.stop;
  }

  async retry(runId: string) {
    if (this.disposed || this.retrying)
      return;
    this.retrying = runId;
    const generation = this.watchGeneration;
    const scopeKey = this.scopeKey;
    try {
      const result = await this.port.retry(runId);
      if (generation !== this.watchGeneration || scopeKey !== this.scopeKey)
        return false;
      if (result)
        this.runs = this.runs.map(run => run.id === runId ? { ...run, status: 'pending', failureCode: undefined } : run);
      return Boolean(result);
    }
    finally {
      if (generation === this.watchGeneration)
        this.retrying = null;
    }
  }
}
