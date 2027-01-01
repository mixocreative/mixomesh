import type { TriangleMesh } from '../core/analysis/types';
import type { JobTransform, SupportJob } from '../core/jobs';
import type { GeneratedSupportMesh } from '../core/supports/mesh';
import type { ExportFilePlan } from '../supports/export';
import type { ExportedFile, ExportUnitPayload, ExportUnitResult, MeshMode, MeshTask, MeshTaskResult, SupportJobPayload } from './meshProtocol';
import type { TriangleGate } from '../core/jobGate';
import type { JobLabel } from './jobActivity';
import { generateCeilingMs, GENERATE_LIMITS } from '../supports/generateLimits';
import { REPLACED, WorkerTask, WorkerTaskError, type WorkerLike } from './WorkerTask';

/** A progress report of one unit's build: fraction 0..1 and a stage code (`core/progress`). */
export interface MeshProgress {
  unitId: string;
  mode: MeshMode;
  fraction: number;
  stage: string;
}

/** A unit of an export: its support job and its current plate transform. */
export interface ExportUnit {
  unitId: string;
  job: SupportJob;
  transform: JobTransform;
}

/** What an export hands back: the files and what each unit's build said about itself (see `supports/exportGate`). */
export interface ExportResult {
  /** The revision the export asked for; every unit's result must echo it. */
  revision: number;
  files: ExportedFile[];
  units: ExportUnitResult[];
}

interface Pending {
  /** `unitId|mode` for builds (a newer build replaces it), unique otherwise. */
  key: string;
  /** The request's revision (client-wide, increasing). */
  revision: number;
  /** The unit and mode of a build. */
  build?: { unitId: string; mode: MeshMode };
  task: MeshTask;
  sources: Map<string, TriangleMesh>;
  onProgress?: (fraction: number, stage: string) => void;
  label: JobLabel;
  /** The caller's signal (exports). */
  signal?: AbortSignal;
  /** Offer Cancel in the activity list (exports; a preview build is replaced, never cancelled). */
  cancellable: boolean;
  timeoutMs: number;
  settle: (result: MeshTaskResult | undefined, error?: unknown) => void;
  /** Stopped while running (replaced, its unit removed, or the client disposed): it resolves undefined. */
  cut?: boolean;
}

/** Triangles a job's models hold. */
function triangles(sources: Map<string, TriangleMesh>): number {
  let total = 0;
  for (const mesh of sources.values()) total += mesh.indices.length / 3;
  return total;
}

/** Slack over the engine's ceiling so the worker is never killed before the engine stops itself (and answers). */
const WORKER_MARGIN_MS = 2 * 60_000;
/** A support build is one `generate` call: the engine's ceiling plus the margin. */
const BUILD_TIMEOUT_MS = generateCeilingMs(GENERATE_LIMITS) + WORKER_MARGIN_MS;
/** An export runs one `generate` per unit in turn: each unit may use the ceiling. */
const exportTimeoutMs = (units: number): number => units * generateCeilingMs(GENERATE_LIMITS) + WORKER_MARGIN_MS;

/** Constructor options of `SupportMeshClient`. */
export interface SupportMeshClientOptions {
  create: (() => WorkerLike) | null;
  /**
   * 'persistent' (preview): one worker that keeps each unit's model in its source cache so
   * rebuilds stay fast. 'per-job' (export): a worker per job that ends with it, so nothing stays.
   */
  mode?: 'persistent' | 'per-job';
  onProgress?: (progress: MeshProgress) => void;
  /** Called when a unit's build of `mode` finished and no newer one of it is queued. */
  onIdle?: (mode: MeshMode, unitId: string) => void;
  /** Heavy-job admission shared with placement: a build or export waits ("Queued") while it would not fit. */
  gate?: TriangleGate;
}

/**
 * Support meshes in a background worker (WorkerTask), one job at a time. `build` resolves with the
 * mesh, or with `undefined` when a newer build of the same unit and mode replaced it; a replaced
 * build that is already running finishes undelivered, so the worker keeps its caches (see `build`).
 * `exportFiles` builds full-resolution supports and the STL files. `forget` frees a
 * deleted unit's model and caches in the worker.
 */
export class SupportMeshClient {
  private readonly runner: WorkerTask<MeshTask, MeshTaskResult>;
  private readonly perJob: boolean;
  private readonly queue: Pending[] = [];
  private running: Pending | undefined;
  /** Stops the running job: aborting a worker's only job replaces the worker (WorkerTask). */
  private runningAbort: AbortController | undefined;
  private readonly tokens = new WeakMap<object, number>();
  /** Source token the persistent worker holds for each unit. */
  private readonly sent = new Map<string, number>();
  private nextToken = 1;
  private nextKey = 1;
  private nextRevision = 1;
  /** The newest revision requested per build key: a result of any other is dropped. */
  private readonly latest = new Map<string, number>();

  constructor(private readonly options: SupportMeshClientOptions) {
    this.perJob = options.mode === 'per-job';
    this.runner = new WorkerTask({ create: options.create, mode: options.mode ?? 'persistent', name: 'Support building' });
  }

  /**
   * Builds `job` for the unit. A newer build of the same unit and mode replaces a queued one at
   * once (it resolves undefined); a running one is NOT cut: it finishes, is never delivered, and the
   * newer one runs next on the same worker.
   *
   * WHY NOT CUT (2026-12-03). Cutting restarts the worker, and a restarted worker is cold: it has lost
   * the model and the routes and crossing answers the engine keeps between builds of one model
   * (`generate/kept.rs`). A cold build is never shorter than what is left of the one it cut, so a cut
   * never wins, and it turns the next build from about 1 s into a full one. Three adds a second apart
   * took 15 s with the old 800 ms cut and the engine caches; the cut was right only while every build
   * was cold anyway. `forget` and `cancel` still cut: they stop work nobody wants.
   */
  build(unitId: string, job: SupportJob, label: JobLabel): Promise<GeneratedSupportMesh | undefined> {
    const key = `${unitId}|${job.mode}`;
    const queued = this.queue.findIndex((pending) => pending.key === key);
    if (queued >= 0) this.queue.splice(queued, 1)[0]!.settle(undefined);
    const revision = this.nextRevision++;
    this.latest.set(key, revision);
    return new Promise<MeshTaskResult | undefined>((resolve, reject) => {
      this.enqueue({
        key,
        revision,
        build: { unitId, mode: job.mode },
        task: { kind: 'build', unit: this.payload(unitId, job, revision) },
        sources: new Map([[unitId, job.mesh]]),
        onProgress: (fraction, stage) => this.options.onProgress?.({ unitId, mode: job.mode, fraction, stage }),
        label,
        cancellable: false,
        timeoutMs: BUILD_TIMEOUT_MS,
        settle: (result, error) => (error ? reject(error) : resolve(result)),
      });
    }).then((result) => (result?.kind === 'mesh' ? result.mesh : undefined));
  }

  exportFiles(units: readonly ExportUnit[], files: ExportFilePlan[], label: JobLabel, onProgress: (fraction: number, stage: string) => void, signal?: AbortSignal): Promise<ExportResult> {
    const revision = this.nextRevision++;
    const payloads: ExportUnitPayload[] = units.map(({ unitId, job, transform }) => ({ ...this.payload(unitId, job, revision), transform }));
    return new Promise<MeshTaskResult | undefined>((resolve, reject) => {
      this.enqueue({
        key: `export|${this.nextKey++}`,
        revision,
        task: { kind: 'export', units: payloads, files },
        sources: new Map(units.map(({ unitId, job }) => [unitId, job.mesh])),
        onProgress,
        label,
        ...(signal ? { signal } : {}),
        cancellable: true,
        timeoutMs: exportTimeoutMs(units.length),
        settle: (result, error) => (error ? reject(error) : resolve(result)),
      });
    }).then((result): ExportResult => (result?.kind === 'files' ? { revision, files: result.files, units: result.units } : { revision, files: [], units: [] }));
  }

  /**
   * Cancel the unit's support build: queued ones resolve undefined and never run, a running one is
   * stopped by terminating its worker (a fresh one is created for the next job, which then gets
   * the models again). Whatever the cancelled build would have answered is never delivered.
   */
  cancel(unitId: string): void {
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      const pending = this.queue[index]!;
      if (pending.build?.unitId !== unitId) continue;
      this.queue.splice(index, 1);
      this.finish(pending, undefined);
    }
    for (const key of [...this.latest.keys()]) if (key.startsWith(`${unitId}|`)) this.latest.set(key, this.nextRevision++);
    if (this.running?.build?.unitId === unitId) this.cutShort();
    this.pump();
  }

  /**
   * The unit was deleted: drop its queued builds (they resolve undefined, never run), stop its
   * running build, and free its model and caches in the worker, so the model never goes back in.
   */
  forget(unitId: string): void {
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      const pending = this.queue[index]!;
      if (pending.build?.unitId !== unitId) continue;
      this.queue.splice(index, 1);
      this.finish(pending, undefined);
    }
    // A running build of the unit stops at once (its worker is replaced, so it holds no models).
    if (this.running?.build?.unitId === unitId) this.cutShort();
    else if (this.sent.delete(unitId)) {
      // Ahead of every other job; nothing waits for the answer.
      this.queue.unshift({ key: `forget|${this.nextKey++}`, revision: 0, task: { kind: 'forget', unitId }, sources: new Map(), label: { key: 'Freeing memory' }, cancellable: false, timeoutMs: BUILD_TIMEOUT_MS, settle: () => {} });
    }
    this.pump();
  }

  /** Stop everything: queued jobs resolve undefined (never run), the running one is stopped. */
  dispose(): void {
    for (const pending of this.queue.splice(0)) pending.settle(undefined);
    if (this.running) this.cutShort();
    this.runner.terminate();
  }

  private payload(unitId: string, job: SupportJob, revision: number): SupportJobPayload {
    const { mesh: _mesh, ...rest } = job;
    return { unitId, revision, sourceToken: this.token(job.mesh), ...(job.dental ? { policyToken: this.token(job.dental) } : {}), job: rest };
  }

  /** One token per object (a unit's model, a dental policy): the worker keys what it keeps on them. */
  private token(of: object): number {
    let token = this.tokens.get(of);
    if (token === undefined) this.tokens.set(of, (token = this.nextToken++));
    return token;
  }

  private enqueue(pending: Pending): void {
    this.queue.push(pending);
    this.pump();
  }

  /** Stop the running job (its worker is replaced); it resolves undefined. */
  private cutShort(): void {
    this.running!.cut = true;
    this.runningAbort?.abort(REPLACED);
  }

  /** The task with every model the worker lacks (a per-job worker lacks them all). */
  private withSources(pending: Pending): MeshTask {
    const add = <T extends SupportJobPayload>(payload: T): T => {
      if (!this.perJob && this.sent.get(payload.unitId) === payload.sourceToken) return payload;
      if (!this.perJob) this.sent.set(payload.unitId, payload.sourceToken);
      return { ...payload, source: pending.sources.get(payload.unitId)! };
    };
    const { task } = pending;
    if (task.kind === 'build') return { ...task, unit: add(task.unit) };
    if (task.kind === 'export') return { ...task, units: task.units.map(add) };
    return task;
  }

  private pump(): void {
    if (this.running || this.queue.length === 0) return;
    const pending = this.queue.shift()!;
    this.running = pending;
    // Our own controller (fed by the caller's signal), so a per-job export can be stopped too.
    const controller = new AbortController();
    this.runningAbort = controller;
    if (pending.signal?.aborted) controller.abort();
    else pending.signal?.addEventListener('abort', () => controller.abort(), { once: true });
    this.runner.run(this.withSources(pending), {
      timeoutMs: pending.timeoutMs,
      signal: controller.signal,
      revision: pending.revision,
      label: pending.label,
      context: pending.task.kind === 'export' ? 'export' : 'build',
      ...(this.options.gate && pending.task.kind !== 'forget' ? { admit: (signal: AbortSignal) => this.options.gate!.acquire(triangles(pending.sources), signal) } : {}),
      cancellable: pending.cancellable,
      onProgress: (fields) => {
        if (typeof fields.fraction === 'number' && typeof fields.stage === 'string') pending.onProgress?.(fields.fraction, fields.stage);
      },
    }).then((result) => {
      if (result.kind === 'need-source' && !pending.cut) {
        // Evicted or a fresh worker: send the models again, ahead of everything else.
        result.unitIds.forEach((id) => this.sent.delete(id));
        this.queue.unshift(pending);
        return;
      }
      this.finish(pending, this.current(pending, result) ? result : undefined);
    }, (error: unknown) => {
      // The reply answered another request: dropped, the worker is fine.
      if (error instanceof WorkerTaskError && error.code === 'stale') return this.finish(pending, undefined);
      // The worker was restarted (timeout, crash, cut short): it holds no models any more.
      if (error instanceof WorkerTaskError || pending.cut) this.sent.clear();
      if (pending.cut) this.finish(pending, undefined);
      else this.finish(pending, undefined, error);
    }).finally(() => {
      this.running = undefined;
      this.runningAbort = undefined;
      this.pump();
    });
  }

  /** A build's result is delivered only if it answers the newest request of its unit and mode. */
  private current(pending: Pending, result: MeshTaskResult): boolean {
    if (!pending.build || result.kind !== 'mesh') return true;
    // Two checks: the mesh echoes this request's revision (not an older reply), and no newer request
    // of the same key was made while it ran.
    return result.mesh.revision === pending.revision && this.latest.get(pending.key) === pending.revision;
  }

  private finish(pending: Pending, result: MeshTaskResult | undefined, error?: unknown): void {
    pending.settle(result, error);
    if (!pending.build) return;
    if (!this.queue.some((other) => other.key === pending.key)) this.options.onIdle?.(pending.build.mode, pending.build.unitId);
  }
}
