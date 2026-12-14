import type { FrameClock } from './model/run-scheduler';

/** ブラウザの時計と `requestAnimationFrame`。 */
export const browserClock: FrameClock = {
  now: () => performance.now(),
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
};
