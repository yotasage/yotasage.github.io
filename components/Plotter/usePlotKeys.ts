import { useEffect, useRef, type MutableRefObject } from 'react';
import { keyAction, type KeyActionId } from '../../lib/plotter/keys';
import { isTextEntry } from './useFieldCommits';

/**
 * What each action of the key table does (X3a). The parts of the page that own an action register it here (the
 * controller: undo, redo, zoom history, save, export; the stage: tools, cursors, markers, view; the toolbar: open), and
 * the one key handler below and the site palette's Plotter group (usePlotterCommands.ts) run the same function, so a
 * key, a palette command and the pointer's place can never disagree. An action returns false when it did nothing
 * (the key is then left to the browser). `tool.spacePan` takes whether Space is held.
 */
export type PlotAction = (e?: KeyboardEvent) => boolean | void;
export type PlotActions = Partial<Record<KeyActionId, PlotAction>> & { 'tool.spacePan'?: (held: boolean) => void };
export type PlotActionsRef = MutableRefObject<PlotActions>;

/** The page's one registry (made by the controller). */
export function usePlotActionsRef(): PlotActionsRef {
  return useRef<PlotActions>({});
}

/** Registers (and refreshes after every render) the given actions. */
export function useRegisterActions(ref: PlotActionsRef, actions: PlotActions): void {
  useEffect(() => {
    Object.assign(ref.current, actions);
  });
}

/** Elements whose own Space or letter keys win: text entry, selects, buttons, links, menus, options, tabs. */
const OWN_SPACE = 'button,a[href],select,summary,[role=button],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=option],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=slider],input';
/** A dialog, menu, list or open select keeps its own keys (type-ahead, Escape) (U6a). */
const OWN_KEYS = '[role=dialog],[role=menu],[role=listbox],[role=combobox][aria-expanded=true]';

/**
 * The plotter's one key handler (X3a, ux.md §3, D28): every key is looked up in the key table and runs its registered
 * action, wherever the pointer is. It listens on `window` in the bubble phase, so the focused plot's own keys
 * (useCanvasKeyboard.ts: Tab, Enter, arrows) and any dialog's keys come first; text fields keep every key.
 */
export function usePlotKeys(ref: PlotActionsRef): void {
  useEffect(() => {
    let spaceHeld = false;
    const release = () => {
      if (!spaceHeld) return;
      spaceHeld = false;
      ref.current['tool.spacePan']?.(false);
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as Element | null;
      if (isTextEntry(target) || target?.tagName === 'SELECT') return;
      const plain = !(e.ctrlKey || e.metaKey || e.altKey);
      if (e.key === ' ' && plain && !e.shiftKey) {
        if (target?.closest?.(OWN_SPACE) || target?.closest?.(OWN_KEYS)) return;
        e.preventDefault(); // no page scroll while Space pans
        if (!spaceHeld && !e.repeat) {
          spaceHeld = true;
          ref.current['tool.spacePan']?.(true);
        }
        return;
      }
      const act = keyAction(e);
      if (!act || act === 'tool.spacePan') return;
      if (plain && target?.closest?.(OWN_KEYS)) return;
      const run = ref.current[act] as PlotAction | undefined;
      if (run && run(e) !== false) e.preventDefault();
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === ' ') release();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', release);
    };
  }, [ref]);
}
