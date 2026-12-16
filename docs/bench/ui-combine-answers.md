# Instrument control's combined UI: the owner's later answers

Answers given in the chat after [ui-combine.md](ui-combine.md) was written (2026-12-16).

## C5: the HMC8042's Standard look

Confirmed: each channel is a row, CH1 above CH2, volts and amps side by side, as in the Screen look (Fable's base has
two columns with V over mA).

## C6: Remove an instrument

- **Remove hides** the instrument: the page keeps its own list of removed instruments (by model and serial number);
  the browser keeps its permission for the port. A removed instrument is never listed or connected: Connect all and
  Connect on load skip it. Remove is on each card's menu, in the inspector and in the rail's roster; it works on a
  connected instrument (disconnects first, behind the long-run question) and on a simulated one.
- **Forget the port's permission is an option in Remove's dialog** (`SerialPort.forget()`), for an instrument taken
  away for good; the dialog says the serial monitor on this site loses the port too, and that it comes back only
  through Add instrument and the browser's list.
- **A list of every hidden instrument in the Settings tab**, shown also while they are not connected, where each can
  be shown again or forgotten completely (dropped from the page's lists; the port's permission forgotten when the
  browser still holds it and the port is present).
- What the owner was told and accepted: the browser tells a granted port only by USB vendor and product, so two
  HMC8012s look alike; after a reload the page opens a port it does not recognise for a moment and asks `*IDN?` (as
  it does today), then closes it at once if the serial number is hidden, with nothing shown or logged. Within one
  visit a port once identified is not asked again. The meter stays in Local for a query over USB (hmc8012.md); the
  supply may show Remote for a moment, and the page sends `SYST:LOC` as it does when a session ends. Nothing else is
  ever sent to a hidden instrument.
