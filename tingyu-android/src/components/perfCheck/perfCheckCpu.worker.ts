import { runCpuProbe } from '../../utils/frameTimingDiagnostics';

// CPU load belongs to its own worker; canvas/context operations stay on the render owner.
self.onmessage = (event: MessageEvent<number>) => {
    self.postMessage(runCpuProbe(Math.max(1, Math.min(80, event.data))));
};
