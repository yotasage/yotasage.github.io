# Lab bench: how a github.io page can reach instruments

Research for the lab bench tool, written 2026-12-11. Desk research only: no instrument, no network test, nothing
installed. Every claim has a source link. **Unconfirmed** marks what no source settled.

Facts measured on the owner's LAN earlier today (input, not re-checked here): the HMC8012 speaks SCPI on raw TCP
5025 and VXI-11 (portmapper 111, core port 1024). It takes **one** TCP connection on 5025 at a time. Its port 80
serves only an LXI info page with no CORS headers. It uses link-local 169.254.x.x and announces `_lxi._tcp` and
`_http._tcp` over mDNS.

## Summary

| # | Path | Works from the https page alone? | What it costs | Rule "no server, ever" |
|---|---|---|---|---|
| 1 | Web Serial (USB VCP, RS-232 adapters) | Yes, Chrome/Edge desktop; Chrome Android 148+; Firefox 151+ with an add-on prompt | Set the instrument to VCP; vendor VCP driver or inbox CDC | Kept |
| 2 | WebUSB + USBTMC | Yes, Chrome/Edge, Chrome Android | On Windows the instrument must use **WinUSB** (Zadig), which takes it away from VISA | Kept (but changes a Windows driver) |
| 3 | Local bridge on 127.0.0.1 (WebSocket) | No: a program on the PC | One script or binary; a permission prompt in Chrome/Edge | **Bends it: owner decides** |
| 4 | Extension + Native Messaging host | No: an extension and a program | Two installs, registry key | **Bends it: owner decides** |
| 5 | Direct Sockets (raw TCP) | No: Isolated Web Apps only, managed ChromeOS only | Not available on Windows | n/a |
| 6 | Instrument's own web pages | Only as a link that opens a new tab | Nothing | Kept |
| 7 | fetch / WebSocket straight to the instrument | No: cannot speak raw SCPI | n/a | n/a |

## 1. Web Serial

The serial monitor already researched Web Serial in depth: see
[../serial-monitor/research-platform.md](../serial-monitor/research-platform.md) §1 (support table, `open()`
options, errors, worker use, grant persistence). Reuse its code (`lib/serial/`) rather than starting again.

New facts for the bench:

- Browser support (MDN browser-compat-data,
  [api/Serial.json](https://github.com/mdn/browser-compat-data/blob/main/api/Serial.json)): Chrome and Edge 89+,
  Firefox 151+ desktop, **Chrome Android 148+** (138 to 147 only Bluetooth RFCOMM ports), no Safari, no Firefox
  Android. So the owner's phone (if Android with Chrome) can reach a VCP instrument over a USB OTG cable.
  **Unconfirmed:** that an Android phone gets a USB CDC port of an R&S instrument; not tested.
- The HMC8012's USB port is either **VCP** or **USB TMC**, chosen on the instrument (SETUP → INTERFACE), not both at
  once ([HMC8012 manual excerpt, ManualsLib](https://www.manualslib.de/manual/821029/Rands-Hmc8012.html?page=63);
  [Hameg manual, General Instrument Settings](https://www.manualslib.com/manual/889665/Hameg-Hmc8012.html?page=13)).
  VCP needs R&S's HMC USB driver on Windows ([R&S HMC8012 driver page](https://rohde-schwarz.com/driver/hmc8012),
  listed for Windows XP to 10; **unconfirmed** on Windows 11, and **unconfirmed** whether Windows 11's inbox
  `usbser.sys` takes the port without it).
- The manual itself notes that over VCP the software must do its own polling and checking, while TMC has status
  registers to tell when a command is done (same ManualsLib excerpt). Over VCP the bench must send `*OPC?` or
  `SYST:ERR?` itself.
- The HMC8042 has the same HMC family interface board (**unconfirmed**; same R&S driver family `hmdmm`/HMC). The
  HMF2525 takes the HO720 (USB/RS-232) or HO732 (USB/LAN) module (**unconfirmed**, from general knowledge of the HMF
  series). Aim-TTi EX752M and EL302RT: no source found for a remote interface; Aim-TTi's bus-interfaced models carry
  a "P" suffix ([search summary of Aim-TTi catalogues](https://issuu.com/tti-test/docs/aimtti-catalog_v9-web)).
  **Unconfirmed: these two may have no remote interface at all.** Check the rear panels.

Cost: nothing new to install for the owner if the R&S VCP driver is already present. Fully within "no server".

## 2. WebUSB with USBTMC (USB488)

**Browser support.** Chrome 61+, Edge and Opera (Chromium), Chrome Android; **not** Firefox or Safari
([MDN BCD api/USB.json](https://github.com/mdn/browser-compat-data/blob/main/api/USB.json)). Secure context only,
available in workers ([MDN WebUSB API](https://developer.mozilla.org/en-US/docs/Web/API/WebUSB_API)).

**Class codes.** USBTMC is application-specific class 0xFE, subclass 3, protocol 0 (plain USBTMC) or 1 (USB488): the
Linux driver matches exactly these ([linux `drivers/usb/class/usbtmc.c`](https://raw.githubusercontent.com/torvalds/linux/master/drivers/usb/class/usbtmc.c)).
0xFE is **not** on WebUSB's protected-class list (Audio, HID, Mass Storage, Hub, Smart Card, Video, A/V, Wireless
Controller) ([WebUSB spec source](https://raw.githubusercontent.com/WICG/webusb/main/index.bs)), so a page may claim a
USBTMC interface. **Unconfirmed:** which protocol (0 or 1) each of the owner's instruments reports; read it from
`USBDevice.configuration` once connected.

**Windows driver problem (the real cost).**
- Chrome on Windows reaches a device only through the **WinUSB** driver; a device with another driver bound is not
  usable, and Zadig is the usual way to bind WinUSB
  ([Chrome: Building a device for WebUSB](https://developer.chrome.com/docs/capabilities/build-for-webusb)).
- Installed VISA stacks bind USBTMC instruments to the IVI shared driver `ausbtmc.sys`, shown as "USB Test and
  Measurement Device (IVI)" ([Siglent USB checklist](https://siglentna.com/operating-tip/usb-connectivity-checklist/);
  [NI KB](https://digital.ni.com/public.nsf/allkb/1D6138F4D1898906862577A80059D9D9)). Keysight IO Libraries use the
  same class driver (same Siglent and NI sources). NI can also bind `NiUsbTmc.sys`
  ([EPICS tech-talk](https://epics.anl.gov/tech-talk/2021/msg02061.php)).
- So WebUSB and VISA cannot share an instrument: Zadig swaps the driver per device, and then NI MAX, R&S VISA and
  Keysight Connection Expert no longer see it until the swap is undone
  ([webusbtmc README](https://github.com/ananswer/webusbtmc): "replace the usbtmc driver to the WinUSB driver using
  Zadig", undo by removing WinUSB with "Delete the driver software"). Windows Update may roll the driver back
  ([Zadig wiki](https://github.com/pbatard/libwdi/wiki/Zadig)).
- pyvisa-py has the same need for a generic libusb/WinUSB driver on Windows
  ([pyvisa-py install docs](https://pyvisa.readthedocs.io/projects/pyvisa-py/en/latest/installation.html)).
- A Zadig driver swap is not "installing software" in the usual sense, but it changes the Windows driver for that
  instrument: by the repo's rule it needs the owner's yes.

**Linux and macOS.** On Linux the kernel `usbtmc` module claims the interface; unbind it or blacklist the module, and
add a udev rule for write access ([webusbtmc README](https://github.com/ananswer/webusbtmc);
[Chrome WebUSB article](https://developer.chrome.com/docs/capabilities/usb)). macOS needs nothing; Android needs an
OTG cable (webusbtmc README).

**Existing code.** [ananswer/webusbtmc](https://github.com/ananswer/webusbtmc), **Apache-2.0**, a USBTMC driver on
WebUSB, actively developed (last commits 2026-10-21 to 2026-11-22). Fine under the site's licence rules. The
USBTMC/USB488 framing (Bulk-OUT DEV_DEP_MSG_OUT header, REQUEST_DEV_DEP_MSG_IN, bTag, transfer size, EOM, abort and
clear control requests) is small; writing our own from the [IVI-6.2 USBTMC spec](https://ivifoundation.org/downloads/Architecture%20Specifications/Ivi-6%202_USBTMC_2018-11-01.pdf)
is also realistic. `visa-ts` (MIT) has USB-TMC for **Node** via the `usb` package, not for the browser
([jvanderberg/visa-ts](https://github.com/jvanderberg/visa-ts)).

**Which instruments.** USBTMC is the USB path for the HMC8012/HMC8042 in TMC mode (manual excerpt above), and most
LAN+USB SCPI instruments (**unconfirmed** per model for the ZNB8, SMB100A, N9322C). The PicoVNA 108 and the RSA306B
are **not** USBTMC instruments: the RSA306B is driven by Tektronix's RSA API DLL or by SignalVu-PC's SCPI server
([Tek app note](https://www.tek.com/en/documents/application-note/programmatic-control-tektronix-usb-real-time-spectrum-analyzers));
the PicoVNA through Pico's API/COM server or the PicoVNA software's SCPI server on TCP 5025
([pylablib PicoVNA](https://pylablib.readthedocs.io/en/latest/devices/PicoTech.html);
[Pico VNA programmer's guide](https://res.cloudinary.com/iwh/image/upload/q_auto,g_center/assets/1/26/Pico_VNA_Series_-_Programmers_Guide.pdf)).
Both need vendor software on the PC, so from a page they are reachable only through a bridge (§4) to that software's
TCP server.

## 3. Raw TCP from the page

**Why fetch and WebSocket cannot do it.** `fetch` sends HTTP requests only. A WebSocket opens with an HTTP/1.1
`GET` Upgrade handshake, and the client masks every frame ([RFC 6455 §1.3, §4.1, §5.3](https://www.rfc-editor.org/rfc/rfc6455)).
An instrument on port 5025 expects bare SCPI lines, so it would read the HTTP text as bad commands and never answer a
handshake. VXI-11 is ONC RPC over TCP and HiSLIP is its own binary protocol; neither is HTTP. (General protocol
knowledge; no source needed beyond RFC 6455 for the WebSocket side.)

**Direct Sockets API** (`TCPSocket`, `UDPSocket`) gives raw TCP, but **only in Isolated Web Apps**
([Chrome docs: Direct Sockets](https://developer.chrome.com/docs/iwa/direct-sockets)). In June 2026 the Chrome team
wrote that IWAs and so Direct Sockets ship on **ChromeOS only**, and that IWAs are in **enterprise-only mode**
([blink-dev PSA, June 2026](https://groups.google.com/a/chromium.org/g/blink-dev/c/5cSZjgnJelk)). IWAs install on
admin-managed ChromeOS, or for developers with `chrome://flags/#enable-isolated-web-app-dev-mode` and
`chrome://web-app-internals` ([chromeos.dev: Isolated Web Apps](https://chromeos.dev/en/web/isolated-web-apps)).
An IWA is a signed web bundle, not a github.io page, so it could not be "distributed alongside the site" for a
Windows laptop in any supported way. **Unconfirmed:** whether the developer-mode flag lets Direct Sockets work on
Windows Chrome or Edge today; even if it does, it is a developer setting, not a product path. **Not usable.**

## 4. A local bridge on 127.0.0.1

A small program on the laptop opens the instruments (TCP 5025, VXI-11, HiSLIP, USBTMC via VISA, serial, mDNS
discovery, vendor DLLs) and offers a WebSocket on `127.0.0.1`. The page talks to it.

**Mixed content.**
- The Secure Contexts rules treat `http://127.0.0.1` and `http://localhost` as potentially trustworthy, so an https
  page may load them ([MDN Mixed content](https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content)).
  Chrome, Edge and Firefox follow this.
- **Safari blocks** loopback from https pages; WebKit bug 171934 is still open and Safari 18 tightened mixed-content
  blocking ([WebKit bug 171934](https://bugs.webkit.org/show_bug.cgi?id=171934);
  [bug 281149](https://bugs.webkit.org/show_bug.cgi?id=281149)). Safari users (an iPhone) cannot use a bridge.

**Chrome/Edge Local Network Access (LNA), the successor of Private Network Access.**
- A public https site reaching a loopback or private address asks the visitor for permission. The prompt shipped in
  **Chrome 142** for fetch, subresources and subframes
  ([Chrome blog: LNA](https://developer.chrome.com/blog/local-network-access);
  [Intent to Ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/cwu_RUmBpzY)).
- In **Chrome 145** the one permission split into `local-network` (private ranges, incl. IPv4 link-local
  169.254/16) and `loopback-network` (127/8, ::1)
  ([Intent to Ship: split permissions](https://groups.google.com/a/chromium.org/g/blink-dev/c/Zl3P6NHhMBw);
  [Chrome LNA guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)).
- **WebSockets** to local and loopback addresses come under the same prompt, targeted at **Chrome 147** after
  delays ([Intent to Ship: LNA for WebSockets](https://groups.google.com/a/chromium.org/g/blink-dev/c/O6GMKt44Ups)).
  The current guide says LNA "also govern[s] WebSocket and WebTransport connections" and that `ws://` from an https
  page is exempt from mixed-content blocking once the permission is granted (same guide). **Unconfirmed:** the exact
  milestone in which the WebSocket gate reached stable.
- Permission-gated requests to **private IP literals** and `.local` names are exempt from mixed-content blocking, and
  `fetch(url, { targetAddressSpace: 'local' })` declares the target (Chrome blog and Intent to Ship above). CORS
  still applies when reading responses (Chrome LNA guide).
- Edge follows Chromium and has admin policies to pre-grant or block per site, e.g.
  `LocalNetworkAccessAllowedForUrls` (Edge 140+), `LoopbackNetworkAllowedForUrls`
  ([Edge policy docs](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/LocalNetworkAccessAllowedForUrls)).
  The owner could pre-grant `https://yotasage.github.io` with one registry value instead of answering the prompt.
- Firefox rolls out its own local-network prompt from Firefox 151, with an enterprise policy `LocalNetworkAccess`
  ([Mozilla support](https://support.mozilla.org/en-US/kb/control-personal-device-local-network-permissions-firefox);
  [Firefox policy docs](https://firefox-admin-docs.mozilla.org/reference/policies/localnetworkaccess/)).

So for the owner on Edge or Chrome: one permission prompt (loopback) the first time, then the bridge works.

**The phone.** A bridge on the laptop bound to its LAN address (not loopback) could serve the phone too: Chrome on
Android has LNA (Edge policy page lists Android 144+), and private IP literals are exempt from mixed content after the
prompt (sources above). **Unconfirmed** that `ws://192.168.x.y` from https works on Chrome Android today, and it never
works on iPhone Safari. Binding beyond loopback exposes the instruments to the LAN, so it needs a token.

**Origin checks are essential.** WebSocket servers are not protected by CORS; RFC 6455 §10.2 says a server meant only
for certain sites should check the `Origin` header ([RFC 6455](https://www.rfc-editor.org/rfc/rfc6455#section-10.2)).
The bridge must accept only `Origin: https://yotasage.github.io` (and `http://localhost:3000` for development), check
the `Host` header against DNS rebinding, listen on 127.0.0.1 only, and ideally ask for a token the owner pastes once.
SCPI-Instrument-Control's gateway does the same kind of Host/Origin check and tokens (below).

**How to ship a bridge.**

| Form | Needs on the laptop | Libraries and licences |
|---|---|---|
| One Python script | Python 3.10+ (the repo already uses Python for numpy references) | PyVISA MIT, 1.16.2, 2026-02-27 ([PyPI](https://pypi.org/project/PyVISA/)); pyvisa-py MIT, 0.8.1 ([PyPI](https://pypi.org/project/PyVISA-py/)): TCPIP INSTR (VXI-11), HiSLIP, SOCKET with stdlib only, serial via PySerial, USB via PyUSB + libusb/WinUSB ([docs](https://pyvisa.readthedocs.io/projects/pyvisa-py/en/latest/installation.html)); `websockets` BSD-3-Clause, 17.4, Python 3.11+ ([PyPI](https://pypi.org/project/websockets/)) |
| One Node script | Node (already installed for the repo) | `ws` MIT ([GitHub](https://github.com/websockets/ws)); raw TCP with `node:net`; `visa-ts` MIT for serial/USBTMC ([GitHub](https://github.com/jvanderberg/visa-ts)) |
| Go or Rust binary | Nothing, one .exe | Unsigned .exe files get Windows SmartScreen warnings (**unconfirmed**, general knowledge); needs a build and a release channel |
| With a vendor VISA | NI-VISA or R&S VISA installed | PyVISA can use them. NI-VISA is proprietary; redistribution terms are tied to NI products, so do not bundle it ([NI forum](https://forums.ni.com/t5/Instrument-Control-GPIB-Serial/VISA-Licensing-in-application-development/m-p/4201508), **unconfirmed** current terms). R&S VISA is royalty-free to use, terms in [R&S VISA T&C](https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_application/application_notes/1dc02___rs_v/RS_VISA_Terms_and_Conditions.pdf); redistribution **unconfirmed**. The owner installs either one; the bridge only calls it. |

The easiest bridge covers the LAN instruments with plain TCP and needs no VISA at all: raw SCPI on 5025 (HMC8012),
and HiSLIP or VXI-11 where needed (pyvisa-py has both in pure Python). Keep in mind that the HMC8012 allows one
connection on 5025, so the bridge must own the single connection and share it, and close it when idle so other tools
can connect.

**Existing projects to reuse or study.**
- [SCPI-Instrument-Control](https://pypi.org/project/SCPI-Instrument-Control/7.0.0/) (MIT, 7.3.0 on 2026-08-30):
  `scpi-web` is a REST + WebSocket gateway on 127.0.0.1 with tokens and Host/Origin checks, through PyVISA. Its own
  instrument list is Siglent/Tek/LeCroy/Keysight DAQ, none of the owner's. Beta.
- [SDGRemote](https://github.com/penfold42/SDGRemote/): a Python websockets proxy to PyVISA for a Siglent generator
  (licence not checked).
- [websockify](https://github.com/novnc/websockify): a generic WebSocket-to-TCP proxy, **LGPL-3.0** (needs the
  owner's decision under the licence rule; the page side would only need a WebSocket, not its JS).
- No project was found that speaks VXI-11 or HiSLIP **in the browser** over a generic TCP-over-WebSocket tunnel;
  the bridge can tunnel bytes and the page can implement the protocols, or the bridge can run pyvisa-py and pass
  SCPI strings. The second is far simpler.

**Rule.** A bridge is a local program, not a web server on the internet: the site stays static and no data leaves
the laptop. But it is "a backend service" the tool needs, which the CLAUDE.md rule forbade. **Decided 2026-12-11:**
the owner allows an optional local helper for this tool, beside Web Serial and WebUSB ([plan.md](plan.md) D1, D2). A compromise that keeps the rule's spirit: the tool works fully without
it (Web Serial, WebUSB), and the helper is an optional extra the page detects.

## 5. The instruments' own web servers

- An https page cannot fetch or embed `http://` content from the instrument: `fetch`, XHR and `<iframe>` are
  blockable mixed content ([MDN Mixed content](https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content)).
- Since Chrome 142 a permission-gated request to a **private IP literal** (169.254.x.x counts as local) is exempt from
  mixed content ([Chrome blog: LNA](https://developer.chrome.com/blog/local-network-access)). But reading the reply
  still needs CORS headers, and the HMC8012 sends none (measured), so the page would get only an opaque response.
  And its port 80 has no SCPI or data anyway (measured).
- Subframe navigations are covered by LNA (Intent to Ship above). **Unconfirmed:** whether an `http://169.254.x.x`
  iframe in an https page is shown after the permission. Even if it is, it is cross-origin: the page cannot read it.
- The SMB100A offers "Web control": remote operation over VNC in an HTML5 browser at the instrument's IP
  ([SMB100A manual, ManualsLib](https://www.manualslib.com/manual/1181170/RAnds-Smb100a.html?page=65)). The ZNB8
  runs Windows, so Remote Desktop/VNC are its usual live-screen routes (**unconfirmed** for this unit).
- **What does work:** a plain link that opens `http://<ip>/` in a new tab. Top-level navigation is not mixed content
  (MDN, same page, lists only subresources and frames as mixed content). The bench can offer "Open the instrument's
  own page" buttons.
- Live screen views are better taken by SCPI screenshot commands through whichever channel carries SCPI
  (**unconfirmed** per model; to be checked in the instrument research).
- Browsers have no mDNS discovery API, so `_lxi._tcp` discovery needs the bridge (pyvisa-py's HiSLIP discovery uses
  `zeroconf`, [docs](https://pyvisa.readthedocs.io/projects/pyvisa-py/en/latest/installation.html)) or the owner
  types the IP. LNA exempts `.local` names from mixed content (Chrome blog), but that does not help raw SCPI.

## 6. Browser extension with a Native Messaging host

- An extension's service worker or pages can start a native program with `runtime.connectNative()`. Messages are JSON
  with a 32-bit length prefix over stdin/stdout; max 1 MB from the host, 64 MiB to it in Chrome (4 GB in Edge's
  docs); the host is registered by a registry key pointing to a manifest whose `allowed_origins` lists the extension
  IDs ([Chrome native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging);
  [Edge native messaging](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging),
  `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\<name>`).
- The github.io page reaches the extension through `externally_connectable` with a `matches` pattern for
  `https://yotasage.github.io/*` ([Chrome externally_connectable](https://developer.chrome.com/docs/extensions/reference/manifest/externally-connectable)),
  or through a content script.
- Extensions themselves have no raw sockets: `chrome.sockets.tcp` was a Chrome Apps API, and Chrome is removing Chrome
  Apps on all platforms ([Chrome Apps networking](https://developer.chrome.com/docs/apps/app_network)). So the native
  host still does the instrument I/O; the extension only replaces the WebSocket.
- Gains over §4: no listening port, so no Origin/DNS-rebinding exposure and no LNA prompt. Costs: an extension (store
  listing, or unpacked in developer mode on each browser), a registry key, a native program, and JSON-only 1 MB
  messages (binary screenshots and traces must be base64 and chunked). No phone support (no extensions in Chrome
  Android). **Bends the rule the same way as §4.**

## 7. Recommendation for this site and owner

Ranked for a Windows 11 laptop with Edge/Chrome, a phone on the side, and "no server, ever":

1. **Web Serial first** (fully within the rule). Reuse `lib/serial/`. Covers the HMC8012/HMC8042 in VCP mode, the
   HMF2525 if it has the USB/RS-232 module, any RS-232 supply through a USB adapter, and Android phones with
   Chrome 148+ and OTG. Cost: SCPI completion by polling.
2. **WebUSB + USBTMC second** (within the rule, but each instrument needs a Zadig driver swap on Windows, which locks
   VISA out of it, so **ask the owner** before suggesting it). Good for instruments with USB TMC and no VCP, and for
   the phone. Study or reuse `webusbtmc` (Apache-2.0).
3. **Local bridge on 127.0.0.1** (**owner's decision: bends "no server"**). The only way to reach the LAN
   instruments (ZNB8, SMB100A, N9322C, HMC8012 over LAN), the PicoVNA and RSA306B vendor servers, VXI-11/HiSLIP and
   mDNS discovery. One permission prompt in Chrome/Edge; no Safari. Best form: one Python script on pyvisa-py +
   `websockets` (all MIT/BSD), strict Origin/Host checks, loopback only, optional token, and the page works
   without it.
4. **Extension + Native Messaging** (**owner's decision**). Safer than a port, but two installs per browser and no
   phone. Only if the owner dislikes a listening port.
5. **Instrument web pages**: links that open in a new tab only.
6. **Direct Sockets / IWA**: not available on Windows (ChromeOS enterprise only). Revisit if Chrome opens IWAs to
   unmanaged desktops.

The cheapest useful start: Web Serial for the HMC8012/HMC8042 now; ask the owner about the bridge for everything on
the LAN.
