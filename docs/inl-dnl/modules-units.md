# INL & DNL analyser: module map (units and datasheet limits, K15)

Part of the module map ([modules.md](modules.md)). Step K15 (BL264, BL273; [notes-K15.md](notes-K15.md)) added the
value units (LSB, V, % FS) and the datasheet limits in more than one ± number. The page's parts are in
[modules-page-results.md](modules-page-results.md), the charts' in [modules-charts.md](modules-charts.md), the checks
in [modules-harness.md](modules-harness.md).

## lib/inl/

- [units.ts](../../lib/inl/units.ts) (BL264): `ValueUnit`, `VALUE_UNITS`, `unitText`, `unitFactor` (V = |LSB|,
  % FS = 100·|LSB|/FS; never a sign change), `unitDecimals`, `voltPrefix`.
- [limits.ts](../../lib/inl/limits.ts) (BL273): `LimitUnit`, `LimitRow`, `LimitForm`, `Limits.inlForm`/`dnlForm`/`check`,
  `formOf`, `limitHasRows`, `limitSet`, `anyLimit`, `toLsb`, `limitAt` (ranges, curve), `limitLsbAt`, `limitNumbers`,
  `LimitPath`, `LimitGuides`; `checkLimits` on each code's own limit, the value alone with `check: 'value'` (else its
  whole 95 % interval), `checked` the codes a limit applies to. Test limits.test.ts.
- [limitPath.ts](../../lib/inl/limitPath.ts): `limitPath`, `limitGuides`, the path's `draw` (loaded with the part
  `more`, not in the first load).
- [limitRows.ts](../../lib/inl/limitRows.ts): `parseLimitRows`, `limitRowsText`, `rowsSpan`, `LIMIT_ROWS_MAX` (64); the
  rows typed or pasted one per line.

## Words

- [lib/ui/i18n/inlUnits.ts](../../lib/ui/i18n/inlUnits.ts) / `inlUnitsNb.ts` (first load: `inl.unit.label`,
  `inl.lim.perRange`, `asCurve`, `formElse`, `tile2`, `titleValue`); `inlUnits2.ts` / `inlUnits2Nb.ts` (the limits
  editor's, registered by lib/ui/i18nRegister/inlUnits2.ts). `inl.head.limitEach` is "Limit {v} at every code" (the
  unit in `v`).
- K26a (BL886): `inl.unit.pctSpan` (inlUnits.ts, first load); lib/inl/headline/view.ts adds it to the INL/DNL limit words for a % FS limit when the rail's LSB row has `data-fs="measured"` (ResultTiles.tsx). BL895: the comparison charts in the unit (compareData.ts `compareUnitOf`).
