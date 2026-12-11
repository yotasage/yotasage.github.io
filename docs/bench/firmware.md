# Lab bench: HMC8012 firmware

Question: is there HMC8012 firmware newer than the owner's 01.207 (`SYST:VERS?` = `01.207-02.430-03.730`), and does
any change matter for what was measured on 2026-12-11 ([hmc8012.md](hmc8012.md))? Researched 2026-12-11, web search
and fetch only; no instrument was touched.

**Short answer.** Probably yes, a newer version exists (R&S documents "V1.400"), but **no change list is public**. R&S's
firmware page for the HMC8012 is behind a login, and no release notes, known-issues list or forum post about the
changes turned up. So nothing in the owner's findings can be confirmed as fixed or not fixed by a newer version.
Everything below marked **unconfirmed** is exactly that.

## How the sources were reached

- The R&S firmware page [`/us/firmware/hmc8012/`](https://www.rohde-schwarz.com/us/firmware/hmc8012/) answers with
  "Register now or log in to get full access to your selected document" and shows no version, date or notes (fetched
  2026-12-11). The driver page [`/driver/hmc8012`](https://rohde-schwarz.com/driver/hmc8012) is gated the same way.
- The product's downloads list shows counts of Firmware (1), Software (1) and Drivers (1) behind that gate
  ([manual page](https://www.rohde-schwarz.com/us/manual/hmc8012/)). So R&S offers **one** firmware file for the
  HMC8012, not a list of versions. Whether it is 01.207 or newer is not shown.
- The HMC8012 is marked "a discontinued product", successor R&S UDS
  ([R&S FAQ page for the HMC8012](https://www.rohde-schwarz.com/us/faq/hmc8012/)). Expect no further updates.
- R&S's own FAQ and driver-history pages named below did **not** open as text with the fetch tool (they returned a
  generic page or 404). What is said about them comes from **search-result snippets of those pages**, not from reading
  them. Treat each such claim as "reported by a search snippet", and check it in a browser before relying on it.

## Versions found

| Version | Where it appears | Date | What it says |
| --- | --- | --- | --- |
| 01.101 | [EEVblog "Hameg HMC8012 Issues"](https://www.eevblog.com/forum/testgear/hameg-hmc8012-issues/), reply #9 and #14 | 2015-06-24 | A user got "a new firmware (v01.101)" from Hameg support and said "some minor firmware bugs" were left. No details. |
| "1.061" | same thread, reply #12 | 2015-06-25 | Another user said it was "the latest firmware on Hameg's site". Does not match 01.101; unexplained. |
| 01.207 | the owner's two meters | 2026-12-11 | `*IDN?` = `HAMEG,HMC8012,<serial>,01.207`. Release date unknown (**unconfirmed**). |
| 1.400 ("V1.400", "V1.40") | R&S FAQs ([measurement of data stream](https://www.rohde-schwarz.com/es/faqs/hmc8012-measurement-of-data-stream-faqs_78704-949184.html), [response time](https://www.rohde-schwarz.com/fi/faq/response-time-of-the-device-faq_78704-1404354.html)); R&S driver history ([hmdmm VXIpnp history](https://cdn.rohde-schwarz.com.cn/pws/dl_downloads/dl_driver/hameg/hmdmm/hmdmm_VXIpnp_history.pdf), LabVIEW history) | FAQs undated; driver 1.7.0 is 2024-04 | The FAQs say "Tested with: HMC8012 V1.400". The driver history table lists HMC8012 with firmware 1.400, and its newest driver (1.7.0, 04/2024) adds a "Fetch Second Function Measurement" VI. Snippets only. |

Reading of the numbers (**unconfirmed**): `*IDN?` writes "01.207", so "1.400" is probably the same scheme, `01.400`.
No source says so. No version between 01.207 and 1.400 was found, and none above 1.400. Do not assume 01.400 is
the newest, or that it is what the one firmware file contains.

HMC8015 (same family): driver history lists firmware 1.300 ([rshmc8015 VXIpnp history](https://cdn.rohde-schwarz.com.cn/pws/dl_downloads/dl_driver/hameg/rshmc8015/rshmc8015_VXIpnp_history.pdf), snippet).
HMC804x supplies: their driver history says to use it with firmware 1.400 or newer
([rshmc804x VXIpnp history](https://cdn.rohde-schwarz.com.cn/pws/dl_downloads/dl_driver/powersupplies/rshm804x/doc_2/rshmc804x_VXIpnp_history.pdf), snippet).
These suggest a family-wide firmware line at 1.300–1.400, but no shared-fix list was found (**unconfirmed**).
The three PDFs above returned 404 to the fetch tool on 2026-12-11, so they may have moved.

## What each version changes

**Nothing is documented in a source that could be read.** No release notes or change list for any HMC8012 version was
found: not on R&S pages (gated), not in the manual (the [SCPI Programmers Manual](https://www.rohde-schwarz.com/fr/file/HMC8012_SCPI_ProgrammersManual_en_01.pdf)
is "Version 01", dated 2016-01-20, with no revision history; the user manual is dated 2022-02-28), not in the
HMExplorer notes (a separate PC program, v1.7.9, 2021-04-19, per a search snippet of the
[R&S software page](https://www.rohde-schwarz.com/tw/software/hmc8012/); its notes did not open), and not on
EEVblog. The topics asked about, one by one:

| Topic | What is known | Status |
| --- | --- | --- |
| `DATA:DEL`, the `-257` stuck state, `DATA:LIST? INT` slow when empty, stick writes held in memory | No source mentions any of it for any version. | **Unconfirmed** whether a newer version fixes it |
| Logging rate and interval (whole seconds only) | No source says a newer version changes them (the manual's own limits were not re-checked here). | **Unconfirmed** |
| `DATA:STREAM {0\|1}` (undocumented) | An R&S FAQ ([measurement of data stream](https://www.rohde-schwarz.com/es/faqs/hmc8012-measurement-of-data-stream-faqs_78704-949184.html)) says it "will start or stop a data stream with all ADC samples (up to 200 Sa/s) on the first function", is "not SCPI-compliant" and "not described in the manual", and was tested with V1.400. The response-time FAQ ([link](https://www.rohde-schwarz.com/fi/faq/response-time-of-the-device-faq_78704-1404354.html)) calls it the much faster way, and says normal SCPI queries answer in about 28 to 30 ms. The FAQ's own words on the speed are not in the snippets seen. Not tested on 01.207 (not in hmc8012.md); **it may need a newer firmware, or may already work on 01.207** (**unconfirmed**) | Worth one test, see below |
| `DATA:DATA?` on the stick | An R&S FAQ ([HMC series: DATA:DATA? does not work](https://www.rohde-schwarz.com/us/faq/hmc-series-data-data-does-not-work-file-not-found-faq_78704-1201280.html), written for the HMC8015) says `DATA:DATA? "LOGFILE.CSV"` reads only from the stick's root, also when logging went to a sub folder; the fix is to set the log directory back to the root (USB Front) in the menu. Not a firmware change. | Matches the owner's `/USB_FRONT/` root files; no conflict |
| Logging over remote | An R&S FAQ ([HMC8012: remote controlled logging and save the log file to the local PC](https://www.rohde-schwarz.com/us/faq/hmc8012-remote-controlled-logging-and-save-the-log-file-to-the-local-pc-faq_78704-1010754.html)) gives a PyVISA script and uses `DATA:POIN?` for the line count (snippet; the script was not seen). Same flow as the harness's. | No conflict |
| LAN, LXI, VXI-11, mDNS name, one session at a time | The user manual says the meter is LXI certified (class 1.4, LXI Core 2011, per a search snippet of the [German-English manual](https://www.tme.eu/Document/bf877e92167da506afebb01d893c595b/HAMEG_MAN_DE_EN_HMC8012.pdf)). Nothing on changes between versions. | **Unconfirmed** |
| USB VCP / TMC, screenshots, clock | No version-specific information. | **Unconfirmed** |
| Second function, statistics, input impedance | R&S has an FAQ "How can I use the 2nd function to measure DCI and DCV in one setup via remote control?" ([FAQ list](https://rohde-schwarz.com/faq/hmc8012)); a snippet quotes a `FETCH2?` query for the second value (answer text not read, firmware not named). The driver 1.7.0 (2024) added "Fetch Second Function Measurement". The owner's meters answer `FUNC2?` with -114, but `FETC2?` was **not** tried. No input-impedance command found in any source. | `FETC2?` **untested on 01.207**; the rest **unconfirmed** |
| Known-issues list | None found. EEVblog (2015, an early unit) reports slow menus, USB sticks not always recognised, and trigger, statistics and logging settings not saved with the instrument settings (reply #1 and #4). That was far older firmware. | No current list |

## How an update is done

- Unpack the firmware ZIP into the **root of a USB stick**, put it in the meter, open SETUP, then the update soft key; the
  menu shows the installed and the new version. Source: the
  [user manual](https://www.batronix.com/files/Rohde-&-Schwarz/Digital-Multimeter/HMC/HMC8012_UserManual_DE_EN.pdf)
  (chapter 8.1, already cited in research-rs.md as [S2 s.8.1]).
- The sibling HMC8015 manual adds: restart afterwards so every parameter takes effect, and do not power off during the
  update, which can damage the meter ([manualshive, HMC8015 manual page 4](https://manualshive.com/ru/manual/rands/hmc8015/3139599?page=4)).
  That text is about the HMC8015; the HMC8012 manual's wording was not re-read here.
- **Settings:** research-rs.md §1.6 records that "saved settings of an old firmware cannot be loaded after an update"
  [S2 s.7.1]. Whether the update resets the *current* settings (range, null, log settings) is **not stated in any source
  found**. Plan for it to.
- R&S gives no rollback procedure; older files cannot be fetched without the login. Keep the current file if one can
  be had: the owner's meters have no way back otherwise (**unconfirmed**; nothing says a downgrade is blocked).

## What this means for the owner's meters

- **Update or not: not now, on this evidence.** No source says 01.207 has a fault the owner needs fixed; the known
  sticking `DATA:DEL` state is avoidable (rule 0) and clears on a restart. No change list can be read, the file
  cannot be downloaded without an R&S login, and the product is discontinued. An update is a risk with no
  documented gain. Reasons to update later: the owner wants `DATA:STREAM`, or `FETC2?` turns out to need it.
- **If the owner does get the firmware** (it needs an R&S login; whether the login is free was not checked): first note the range, null offset, ADC
  rate and logging settings, copy the stick's files to the PC, and update one meter only. Keep the other on 01.207 as
  the reference.
- **Cheap tests on 01.207 before deciding** (read-only, safe; errors only land in the queue): `DATA:STREAM 1` then `DATA:STREAM 0`
  (it has no documented reply format, so read with a timeout, then close the session and drain the error queue); `FETC2?` after `CALC:FUNC POW`; `FUNC2?`
  is already known to fail. If both work, the main reason to update is gone.
- **What to re-test after an update** (the harness in `scripts/harness/bench/probe/` already covers most of it):
  1. `*IDN?` and `SYST:VERS?` (new version string recorded in hmc8012.md).
  2. Rule 0: three `DATA:DEL` in a row on a *throwaway* stick and internal memory; does `-257` still appear?
     Do this last, and have the restart ready.
  3. `DATA:LIST? INT` when empty (time), `DATA:LIST? EXT`, `DATA:POIN?`, `DATA:DATA?` of an internal and a stick file
     (30 kB/s over the stick).
  4. `DATA:LOG:INT` values 0.005 to 0.5 (still 0 or whole seconds?) and the FAST DCV-only rate (every 4 to 5 ms).
  5. Rules 1 to 3 (one query at a time, no reply to unknown queries, settle time after settings) and the timing table
     (41 ms per LAN query, 200 ms connect, 2 to 3 ms over VCP).
  6. Rules 5 to 7 (remote lock, `CONF` resets null, `CALC:FUNC POW`), the power-cycle state and the `*RST` state.
  7. Screenshot PNG and BMP (size, time), the clock, and the mDNS name and serial on LAN.
  8. `DATA:STREAM` and `FETC2?` if they were new.
  Then update the notes and `lib/` or driver code that depends on any changed rule.
- **Nothing is blocked by this.** The bench tool should read `SYST:VERS?` on connect, show it, and treat the rules in
  hmc8012.md as measured on 01.207 only; a different version string should show a short "not measured on this
  firmware" note, never refuse to work.

## Not found / to check by the owner

- The real list of firmware on R&S's gated page (needs an R&S login): versions, dates, release notes PDF.
- The text of the R&S FAQs and driver histories above; only search snippets were read.
- Whether `01.400` is the true string for "1.400", and whether it is newer than 01.207 at all (a smaller build number
  such as 01.3xx could sit between).
- Any R&S or distributor note on HMC8012 firmware dates (none found).

## Sources (all fetched or searched 2026-12-11)

[R&S HMC8012 firmware page (login)](https://www.rohde-schwarz.com/us/firmware/hmc8012/) ·
[R&S HMC8012 manuals page](https://www.rohde-schwarz.com/us/manual/hmc8012/) ·
[R&S HMC8012 FAQ page](https://www.rohde-schwarz.com/us/faq/hmc8012/) ·
[R&S HMC8012 FAQ list](https://rohde-schwarz.com/faq/hmc8012) ·
[EEVblog thread](https://www.eevblog.com/forum/testgear/hameg-hmc8012-issues/) ·
[SCPI Programmers Manual](https://www.rohde-schwarz.com/fr/file/HMC8012_SCPI_ProgrammersManual_en_01.pdf) ·
[User manual (Batronix copy)](https://www.batronix.com/files/Rohde-&-Schwarz/Digital-Multimeter/HMC/HMC8012_UserManual_DE_EN.pdf) ·
driver histories and FAQs linked in the tables above.

## Tested on 01.207 afterwards (2026-12-11, hmc8012.md)

- `DATA:STREAM 1` / `0` **works on 01.207**: every reading, about 200/s at FAST over LAN and VCP. No update is needed
  for it.
- `FETC2?` and `FETCH2?` **do not exist on 01.207** (`-114`), with and without a second function. If the owner wants
  the second function's value remotely, that is a reason to look at a newer firmware.

