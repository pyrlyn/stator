// node:timers when the loop starts late (regression for the timers phase time): the main module
// spins past both timeouts before the first loop turn, so libuv's first timers phase sees them
// due and runs them, in due order, before the check phase runs the immediate. The phase time
// used to start at 0 and was only sampled after a sleep, so the immediate ran first.
const SPIN_MS = 30; // longer than the 10 ms timeout, so both timers are due when the loop starts

const t = setTimeout(() => console.log("refreshed timer"), 5);
t.refresh();
setImmediate(() => console.log("immediate"));
setTimeout(() => console.log("second"), 10);
console.log("sync");
const start = Date.now();
while (Date.now() - start < SPIN_MS) {
  // Busy-wait: the loop cannot start until the main module returns.
}
