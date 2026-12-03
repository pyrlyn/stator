// node:timers (plan.md §11c T11.6): timeouts, intervals and immediates without an event loop,
// through the module and the globals `--node` imports from it. A late wake-up can make several
// timeouts due in one turn. Check their order and microtask draining before starting the interval,
// whose next deadline depends on when its previous callback actually ran.
import timers, { clearTimeout as clear, setTimeout as later } from "node:timers";

const log: string[] = [];
const say = (line: string): void => {
  log.push(line);
  console.log(line);
};

console.log(later === setTimeout, timers.setTimeout === setTimeout, timers.clearTimeout === clear);
const unrefed = setTimeout(() => say("unref'd but due early"), 1).unref();
console.log(unrefed.hasRef(), unrefed.ref().hasRef(), unrefed.unref().hasRef());
const start = Date.now();
setTimeout(() => say("60ms"), 60);
setTimeout(() => {
  say("10ms");
  void Promise.resolve(0).then(() => say("promise after 10ms"));
}, 10);
setTimeout((a: unknown, b: unknown) => say(`args ${String(a)} ${String(b)}`), 20, 1, "two");
const cancelled = setTimeout(() => say("never"), 5);
clearTimeout(cancelled);
clear(undefined);
clearTimeout(null);

let ticks = 0;
let interval: ReturnType<typeof setInterval> | undefined;

const lingering = setTimeout(() => say("left unref'd"), 1000);
lingering.unref();

const gone = setImmediate(() => say("cleared immediate"));
clearImmediate(gone);

const LAST_TIMEOUT_MS = 90;
const EARLY_TOLERANCE_MS = 6; // Under ASan a 90 ms timer can fire at 89 ms (QA-16).
const INTERVAL_MS = 22;
const TICK_COUNT = 3;
setTimeout(() => {
  const elapsed = Date.now() - start;
  say(elapsed >= LAST_TIMEOUT_MS - EARLY_TOLERANCE_MS ? "90ms" : `early: ${elapsed}`);
  setImmediate(() => say("immediate from 90ms"));
  interval = setInterval(() => {
    ticks++;
    say(`interval ${ticks}`);
    if (ticks === TICK_COUNT) {
      clearInterval(interval);
      console.log(log.length);
    }
  }, INTERVAL_MS);
}, LAST_TIMEOUT_MS);
void Promise.resolve(0).then(() => say("first promise"));
console.log("sync done");
