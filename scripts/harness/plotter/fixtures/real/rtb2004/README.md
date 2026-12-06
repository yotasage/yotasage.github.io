# R&S RTB2004 excerpts (plotter step N1r)

Small pieces of the owner's own captures from a Rohde & Schwarz RTB2004 oscilloscope (firmware 02.202, saved on
2026-12-05), committed with the owner's approval (2026-12-06) so that `npm run check` in `scripts/harness/plotter/`
can test the RTB2000 reader on real files. The full captures stay on the owner's machine (docs/plotter/test-files.md).
`fixtures/make-rtb-excerpts.mjs` writes these files again from the originals.

| Files | What |
|---|---|
| `WFMSS02.BXM`, `WFMSS02.BIN`, `WFMSS02.CSV` | Unchanged: one capture of channel C2, 1258 samples, as a UINT16 header and data pair and as the scope's CSV |
| `WFMSS01.FXM`, `WFMSS01.FLT` | The first 10 000 samples (40 000 bytes) of the 10 M-sample REAL32 capture of C3 at 1.25 GSa/s |
| `WFMSS01.BXM`, `WFMSS01.BIN` | The first 10 000 samples (20 000 bytes) of the 20 M-sample UINT16 capture of C2 |

In the two excerpt headers only `RecordLength` (now 10000) and `XStop` (now `XStart + 9999 × step`, the step of the
original header) were rewritten; every other byte of the headers, and every sample kept, is as the scope wrote it.
`.gitattributes` keeps the CRLF line ends of the headers and the CSV.
