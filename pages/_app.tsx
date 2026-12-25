import type { AppProps } from 'next/app';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import React, { useEffect, useState } from 'react';

import '../styles/design-system.css';
import '../styles/ui-fields.css';
import '../styles/ui-kit.css';
import type ShareModalComponent from '../components/Share/ShareModal';
import SiteFooter from '../components/SiteFooter';
import type CommandPaletteComponent from '../components/UI/CommandPalette';
import type SettingsModalComponent from '../components/UI/SettingsModal';
import { CommandPaletteProvider, useCommandPalette } from '../lib/ui/commandPalette';
import { I18nProvider } from '../lib/ui/i18n';
import { LayoutProvider } from '../lib/ui/layout';
import { MathSettingsProvider } from '../lib/ui/mathSettings';
import { ModeProvider } from '../lib/ui/mode';
import { SettingsModalProvider, useSettingsModal } from '../lib/ui/settingsModal';
import { ShareModalProvider, useShareModal } from '../lib/ui/shareModal';
import { ThemeProvider } from '../lib/ui/theme';
import type * as ToolCatalogModule from '../lib/ui/toolCatalog';
import type * as ToolPrefsModule from '../lib/ui/toolPrefs';

const ShareModal = dynamic(
  // @ts-expect-error TS2835: node16 expects an extension that Next bundler does not resolve to .tsx.
  () => import('../components/Share/ShareModal') as Promise<{ default: typeof ShareModalComponent }>,
  { ssr: false },
);
const SettingsModal = dynamic(
  // @ts-expect-error TS2835: node16 expects an extension that Next bundler does not resolve to .tsx.
  () => import('../components/UI/SettingsModal') as Promise<{ default: typeof SettingsModalComponent }>,
  { ssr: false },
);
const CommandPalette = dynamic(
  // @ts-expect-error TS2835: node16 expects an extension that Next bundler does not resolve to .tsx.
  () => import('../components/UI/CommandPalette') as Promise<{ default: typeof CommandPaletteComponent }>,
  { ssr: false },
);

function AppOverlays() {
  const { pathname } = useRouter();
  const { open: shareOpen } = useShareModal();
  const { open: settingsOpen } = useSettingsModal();
  const { open: paletteOpen } = useCommandPalette();

  const [shareLoaded, setShareLoaded] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [paletteLoaded, setPaletteLoaded] = useState(false);

  useEffect(() => {
    if (shareOpen) setShareLoaded(true);
  }, [shareOpen]);

  useEffect(() => {
    if (settingsOpen) setSettingsLoaded(true);
  }, [settingsOpen]);

  useEffect(() => {
    if (paletteOpen) setPaletteLoaded(true);
  }, [paletteOpen]);

  // The tool catalog (every tool's card data and the PDF tool list) loads after first paint, so it is not part of every
  // page's first load (P5b).
  useEffect(() => {
    let live = true;
    Promise.all([
      // @ts-expect-error TS2835: node16 expects an extension that Next bundler does not resolve to .ts.
      import('../lib/ui/toolCatalog') as Promise<typeof ToolCatalogModule>,
      // @ts-expect-error TS2835: node16 expects an extension that Next bundler does not resolve to .ts.
      import('../lib/ui/toolPrefs') as Promise<typeof ToolPrefsModule>,
    ]).then(
      ([catalog, prefs]) => {
        if (!live) return;
        const tool = catalog.findToolByPath(pathname);
        if (tool) prefs.recordRecentToolVisit(tool.id);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [pathname]);

  return (
    <>
      <SiteFooter />
      {shareLoaded && <ShareModal />}
      {settingsLoaded && <SettingsModal />}
      {paletteLoaded && <CommandPalette />}
    </>
  );
}

export default function App({ Component, pageProps }: AppProps) {
  return (
    <ThemeProvider>
      <LayoutProvider>
        <ModeProvider>
          <MathSettingsProvider>
            <I18nProvider>
              <ShareModalProvider>
                <SettingsModalProvider>
                  <CommandPaletteProvider>
                    <Component {...pageProps} />
                    <AppOverlays />
                  </CommandPaletteProvider>
                </SettingsModalProvider>
              </ShareModalProvider>
            </I18nProvider>
          </MathSettingsProvider>
        </ModeProvider>
      </LayoutProvider>
    </ThemeProvider>
  );
}
