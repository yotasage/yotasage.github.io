# INL & DNL analyser: security

| ID | What | Rule |
|---|---|---|
| S1 | Files | Read in the browser only, through `lib/waveforms` with its byte and sample limits (`limits.ts`); nothing is uploaded or sent anywhere. The harness fails on any request outside the site |
| S2 | Text from files | Names, header fields and flags are shown as text (React escapes), never as HTML; header fields are capped in count and length by the reader |
| S3 | Session files and settings links | Parsed as JSON with a version, every field type-checked and range-checked, unknown fields dropped, size capped (session 256 kB, link 4 kB); a session never carries data, only settings and file names |
| S4 | Worker messages | Versioned protocol; every request and reply checked structurally; buffers transferred, not shared |
| S5 | Exports | SVG and HTML exports escape every text; file names from the visitor are sanitised for the download name |
| S6 | Storage | `localStorage` (`ys.inl.*`) and IndexedDB only, listed in the storage manager with a way to clear; quota errors are shown, not thrown |
| S7 | Handoff to the plotter | Only through the site's own handoff (same origin), payload checked by the plotter's receiver |
