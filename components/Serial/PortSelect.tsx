// The Port field's list (U2b, D395; V2a, D564): open ports, kept profiles and examples, grouped, for the logger editor
// and Inspector › Tile, so a logger or a tile chooses its port the same way, before or after it opens.
import type { PortChoice, PortGroup } from '../../lib/serial/page/portChoices';
import type { TFunc } from '../../lib/ui/i18n';
import { deviceShort, simPortName } from '../../lib/serial/simPorts';

const GROUPS: readonly PortGroup[] = ['other', 'open', 'kept', 'example'];

export default function PortSelect({ t, choices, value, onChange, autoFocus, testId, otherLabel, className }: {
  t: TFunc;
  /** The group of the subject's own port when it is none of the others (default: the logger's words). */
  otherLabel?: string;
  choices: readonly PortChoice[];
  value: string;
  onChange: (c: PortChoice) => void;
  autoFocus?: boolean;
  testId: string;
  /** For a place whose sheet does not style its lists itself (Inspector › Tile). */
  className?: string;
}) {
  return (
    <select className={className} value={value} autoFocus={autoFocus} onChange={(ev) => {
      const c = choices.find((x) => x.key === ev.target.value);
      if (c) onChange(c);
    }} data-testid={testId}>
      {GROUPS.map((g) => {
        const list = choices.filter((c) => c.group === g);
        return list.length === 0 ? null : (
          <optgroup key={g} label={g === 'other' && otherLabel ? otherLabel : t(`serialLoggers.ed.portGroup.${g}`)}>
            {list.map((c) => <option key={c.key} value={c.key}>{c.key.startsWith('device:') ? `${simPortName(c.key.slice(7))} · ${deviceShort(t, c.key.slice(7))}` : c.name}</option>)}
          </optgroup>
        );
      })}
    </select>
  );
}
