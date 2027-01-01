// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  defineService,
  defineServiceInterface,
  type AndroidForegroundServiceType,
  type ServiceCancellationSignal,
} from 'muon-plugin-sdk/services';

interface Job {
  readonly id: string;
  readonly purpose: AndroidForegroundServiceType;
  state: 'accepted' | 'copying' | 'completed' | 'failed' | 'cancelled';
  bytes: string;
  error?: string;
  cancel: () => void;
}

/** Compare a caller-owned copy with jobs accepted for the lifetime of a QuickJS service. */
export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      copy: { parameters: ['string', 'string'], returns: 'void', errors: [] },
      submit: {
        parameters: ['string', 'string'],
        returns: 'string',
        errors: [],
      },
      cancel: { parameters: ['string'], returns: 'void', errors: [] },
      dismiss: { parameters: ['string'], returns: 'void', errors: [] },
      snapshot: { parameters: [], returns: 'string', errors: [] },
    },
    events: { progress: 'string' },
  }),
  start: (context) => {
    let next = 0;
    const jobs = new Map<string, Job>();
    const running = new Map<string, Promise<void>>();
    let transition: Promise<void> | undefined;
    const updateForeground = async () => {
      if (context.config.androidForeground !== 'true' || context.signal.aborted)
        return;
      const previous = transition;
      const update = async () => {
        if (previous)
          try {
            await previous;
          } catch {
            /* The preceding job reports its own error. */
          }
        const purposes = new Set<AndroidForegroundServiceType>();
        for (const job of jobs.values())
          if (job.state === 'accepted' || job.state === 'copying')
            purposes.add(job.purpose);
        await context.android.setForegroundServiceTypes([...purposes]);
      };
      transition = update();
      await transition;
    };
    const report = (job: Job) => {
      if (!context.signal.aborted)
        context.emit('progress', JSON.stringify(job));
    };
    const run = async (
      job: Job,
      source: string,
      destination: string,
      signal: ServiceCancellationSignal,
      release: () => void
    ) => {
      try {
        await updateForeground();
        job.state = 'copying';
        report(job);
        await context.fs.copyFile(source, destination, { signal });
        job.state = 'completed';
        if (context.config.notify === 'true') {
          try {
            await context.notifications.post({
              id: 'copy-' + job.id,
              title: 'Copy completed',
              body: job.bytes + ' bytes copied',
              data: { job: job.id },
            });
          } catch (error) {
            job.error = 'Notification: ' + String(error);
          }
        }
      } catch (error) {
        job.state =
          signal.aborted || context.signal.aborted ? 'cancelled' : 'failed';
        job.error = String(error);
      } finally {
        try {
          try {
            await updateForeground();
          } catch (error) {
            job.error = String(error);
          }
          report(job);
        } finally {
          running.delete(job.id);
          release();
        }
      }
    };
    return {
      methods: {
        copy: async (call, source, destination) =>
          await context.fs.copyFile(source, destination, {
            signal: call.signal,
          }),
        submit: async (call, source, destination) => {
          if (!context.retainWork) throw Error('Background work unavailable');
          const { size } = await context.fs.stat(source, {
            signal: call.signal,
          });
          if (size === null || call.signal.aborted)
            throw Error('Cannot accept copy');
          if (running.size >= 8) throw Error('Too many active copies');
          for (const id of jobs.keys()) {
            if (jobs.size < 32) break;
            if (!running.has(id)) jobs.delete(id);
          }
          const listeners = new Set<() => void>();
          let aborted = false;
          const signal: ServiceCancellationSignal = {
            get aborted() {
              return aborted;
            },
            addEventListener: (_, listener) => {
              listeners.add(listener);
            },
            removeEventListener: (_, listener) => {
              listeners.delete(listener);
            },
          };
          const job: Job = {
            id: String(++next),
            state: 'accepted',
            bytes: String(size),
            purpose: 'dataSync',
            cancel: () => {
              aborted = true;
              for (const listener of listeners) listener();
              listeners.clear();
            },
          };
          const release = context.retainWork();
          jobs.set(job.id, job);
          running.set(job.id, run(job, source, destination, signal, release));
          return job.id;
        },
        cancel: (_call, id) => {
          jobs.get(id)?.cancel();
        },
        dismiss: async (_call, id) =>
          await context.notifications.cancel('copy-' + id),
        snapshot: () => JSON.stringify([...jobs.values()]),
      },
      stop: async () => {
        for (const job of jobs.values()) job.cancel();
        await Promise.all(running.values());
      },
    };
  },
});
