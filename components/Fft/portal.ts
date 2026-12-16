// U1c-1: a part of a panel shown in another region of the FFT studio shell (the plot's tabs in the toolbar row, the
// tables in the dock, the readout on the status line), or where it is when the shell has no place for it.
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** `node` into `host` through a portal, or `node` itself when there is no host. */
export const into = (host: HTMLElement | null | undefined, node: ReactNode): ReactNode => (host ? createPortal(node, host) : node);
