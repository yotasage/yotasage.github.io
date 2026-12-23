// Loaded with `node --import` into a server the kit starts (server.mjs): the server ends by itself when the harness
// that started it is gone. Windows has no signals, so a harness that is stopped from outside (a time limit, Task
// Manager) cannot end its children; this is what keeps a `next start` from staying on its port after that.

const parent = Number(process.env.HARNESS_KIT_PARENT);
if (parent > 0) {
  setInterval(() => {
    try { process.kill(parent, 0); } catch (e) { if (e.code !== 'EPERM') process.exit(0); }
  }, 1000).unref();
}
