# Log hub: scripts from the planning

Nothing here is Log hub code. These are probes and references from the planning ([docs/log-hub/plan.md](../../../docs/log-hub/plan.md)).
All of them use Node built-ins only and listen on `127.0.0.1` only.

| Folder | What it is |
| --- | --- |
| [reach/](reach/README.md) | The reach test kit (plan D60): can a lab browser reach a receiver through a tunnel, and what happens in a hidden tab. The owner's steps are in its `GUIDE.md` |
| `protocol/ref.mjs` | Fable 5.2's reference of the handshake `Noise_NNpsk0_25519_AESGCM_SHA256` from the third review round, unchanged (plan D79). `node ref.mjs` checks it against the published vector (snow's `tests/vectors/cacophony.txt`): message 1 and 2, the handshake hash, four transport messages, a wrong key and a changed prologue. Its second part prints one handshake in the link's own framing, still with the 27-character token and without the header in message 1; [protocol.md](../../../docs/log-hub/protocol.md) (26 characters, D72) is the specification, and its vectors are generated from an updated copy when it is frozen |
| `protocol/wc.mjs` | Fable 5.2's run of the same handshake in Web Crypto inside a real browser, from the fourth review round, unchanged. `node wc.mjs "<browser exe>" chromium` or `firefox`: a local server (port 39421), a headless browser with a throwaway profile in `prof-*` (git-ignored; delete it afterwards), and a JSON report: the published vector, the first token row, low-order points, and the speed of sealing 32 KiB messages |
| `csp/run.mjs` | Fable 5.2's measurement of how a `<meta>` Content Security Policy reaches workers, unchanged (plan D79; results in [reviews.md](../../../docs/log-hub/reviews.md) "Third round"). `node run.mjs "<browser exe>" chromium` or `firefox`: two local servers (ports 39411, 39412), a headless browser with a throwaway profile in `prof-*` (git-ignored; delete it afterwards), and a JSON report of what the page, a URL worker and `blob:` workers could fetch, before and after a second, narrower policy |
