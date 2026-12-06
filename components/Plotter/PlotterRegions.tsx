import { resolvePlotTheme } from '../../lib/plotter/types';
import studio from '../../styles/PlotterStudio.module.css';
import PlotCanvasStage from './PlotCanvasStage';
import PlotStageFooter from './PlotStageFooter';
import PlotStageToolbar from './PlotStageToolbar';
import Inspector, { openInspectorColor } from './Inspector';
import TracesPanel from './TracesPanel';
import { AnalysisPanel, CommandPalette, CsvImportModal, DataTableDrawer, ExportModal, LoadPanel, ShortcutsModal } from './lazy';
import type { PlotterController } from './usePlotterController';

/*
 * The plotter's regions (U1a): each takes the controller (usePlotterController) and wires one region's panels to it, so
 * the studio shell (PlotterShell.tsx, U1b, design.md §3) places them: toolbar row; left panel | stage (canvas and footer,
 * the load card over it) | right Inspector; the dock; the status line; then the dialogs and toasts.
 */

interface RegionProps {
  c: PlotterController;
}

/** Left panel: Data & Layers (the Data and Traces tabs). */
export function PlotterLeftRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  return (
    <TracesPanel
      datasets={sess.datasets}
      traces={sess.traces}
      figure={sess.figure}
      isBusy={ui.isBusy}
      parseError={ui.parseError}
      loader={data.loader}
      activeTab={ui.sidebarTab}
      selectedTraceId={sess.selectedTraceId}
      selectedItem={ui.selectedItem}
      collapsed={ui.leftCollapsed}
      onTabChange={ui.setSidebarTab}
      onToggleCollapse={() => ui.setLeftCollapsed((v) => !v)}
      onSelectTrace={c.selectTraceOnly}
      onSelectItem={(item) => ui.handleSelectCanvasItem(item, false)}
      onUpdateTrace={edits.handleUpdateTrace}
      onInspectTrace={(id) => { c.selectTraceOnly(id); ui.setRightCollapsed(false); }}
      onSoloTrace={edits.handleSoloTrace}
      onReorderTraces={edits.handleReorderTraces}
      onUploadFiles={data.handleUploadFiles}
      onOpenCsvMapper={(rawText, filename) => ui.setCsvModal({ open: true, rawText, filename })}
      onPasteData={data.handlePasteData}
      onToggleSignal={data.handleToggleSignal}
      onAddAllFromDataset={data.handleAddAllFromDataset}
      onRemoveDataset={data.handleRemoveDataset}
      onLoadPreset={data.loadPresetById}
      onSaveWorkspace={data.handleSaveWorkspace}
      onLoadWorkspaceFile={data.handleLoadWorkspaceFile}
      onOpenDataTable={() => ui.setDataTableOpen(true)}
    />
  );
}

/** Toolbar: the one row of design.md §4 (U3a): File, View, Tools, Cursors and grid, Scale and the right end. */
export function PlotterToolbarRegion({ c }: RegionProps) {
  return <PlotStageToolbar c={c} />;
}

/** Footer below the canvas: the readout bar with Send to FFT (Fit is the toolbar's, U3a) (the status line's place in U3); the selection's fields are in the Inspector (U2b). */
export function PlotterFooterRegion({ c }: RegionProps) {
  const { sess, ui, edits } = c;
  return (
    <PlotStageFooter
      plotHost={c.plotHost}
      traces={c.resolvedTraces}
      activeTrace={c.activeTrace}
      cursors={sess.cursors}
      snapMode={sess.cursors.snapMode ?? 'free'}
      xUnit={c.primaryXUnit}
      hoveredTraceLabel={null}
      hoverReadout={null}
      fftStatus={ui.fftStatus}
      onSendToFft={edits.handleSendToFft}
    />
  );
}

/** Stage: the load card over the canvas card, which holds the footer region below the canvas (the toolbar is the shell's row, U1b). */
export function PlotterStageRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  return (
    <>
      <LoadPanel loader={data.loader} colors={resolvePlotTheme(sess.figure.theme, c.isSiteDark).palette} />
      <PlotCanvasStage
        plotHost={c.plotHost}
        traces={c.resolvedTraces}
        activeTrace={c.activeTrace}
        selectedTraceId={sess.selectedTraceId}
        selectedItem={ui.selectedItem}
        selectedItems={ui.selectedItems}
        figure={sess.figure}
        cursors={sess.cursors}
        xUnit={c.primaryXUnit}
        isSiteDark={c.isSiteDark}
        history={sess.stage}
        tool={ui.tool}
        onToolChange={ui.setTool}
        isFullscreen={ui.isFullscreen}
        onFullscreenChange={ui.setIsFullscreen}
        itemTextInputRef={ui.itemTextInputRef}
        toolbar={null}
        footer={<PlotterFooterRegion c={c} />}
        onSelectTrace={c.selectTraceOnly}
        onToggleTraceVisibility={edits.handleToggleTraceVisibility}
        onSelectItem={ui.handleSelectCanvasItem}
        onDeleteSelectedItems={edits.handleDeleteSelectedItems}
        onDuplicateSelected={edits.handleDuplicateSelected}
        onJumpMarkerExtremum={edits.handleJumpMarkerExtremum}
        onMoveTraceToSubplot={edits.handleMoveTraceToSubplot}
        onUpdateFigure={sess.updateFigure}
        onUpdateCursors={sess.updateCursors}
        onOpenInspectorColor={() => { ui.setRightCollapsed(false); openInspectorColor(); }}
        onHideTrace={(id) => edits.handleUpdateTrace(id, { visible: false })}
        onResetZoom={sess.resetView}
        onCopyPng={edits.handleCopyPng}
        onOpenShortcuts={() => ui.setShortcutsOpen(true)}
        onOpenCommandPalette={() => ui.setPaletteOpen(true)}
        onDropFiles={data.handleUploadFiles}
        onPinPeaks={edits.handlePinPeaks}
        onShadeAB={edits.handleShadeAB}
        hasFollowShade={edits.hasFollowShade}
        onToggleFollowShade={edits.handleToggleFollowShade}
        onAnnotateRiseTime={edits.handleAnnotateRiseTime}
        onSendToFft={edits.handleSendToFft}
      />
    </>
  );
}

/** Status line (U1b: the hint strip that was under the minimap and the readout bar's mouse hint; U3 gives it its content): the undo status, else the gesture hints. */
export function PlotterStatusRegion({ c }: RegionProps) {
  const { status, flashed } = c.sess.stage;
  return status ? (
    <span role="status" data-testid="plotter-undo-status" data-flashed={flashed}>{status}</span>
  ) : (
    <>
      <span>{c.t('plotter.studio.middlePanHint')}</span>
      <span>{c.t('plotter.hint.mouse')} · {c.t('plotter.studio.cursorHint')}</span>
    </>
  );
}

/** Dock: the analysis panel (Measurements, Matrix, Stats, Calc, Python code); loaded after the first frame (P5). */
export function PlotterDockRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  return (
    <AnalysisPanel
      plotHost={c.plotHost}
      traces={c.resolvedTraces}
      activeTrace={c.activeTrace}
      figure={sess.figure}
      cursors={sess.cursors}
      xUnit={c.primaryXUnit}
      signalNames={data.signalNameList}
      calcError={ui.calcError}
      onSelectActiveTrace={sess.selectTrace}
      onUpdateCursors={sess.updateCursors}
      onUpdateFigure={sess.updateFigure}
      onAddDerivedTrace={data.handleAddDerivedTrace}
      onReevaluateDerivedTrace={data.handleReevaluateDerivedTrace}
      onPinPeaks={edits.handlePinPeaks}
      onShadeAB={edits.handleShadeAB}
      hasFollowShade={edits.hasFollowShade}
      onToggleFollowShade={edits.handleToggleFollowShade}
      onAnnotateRiseTime={edits.handleAnnotateRiseTime}
    />
  );
}

/** The one Inspector (U2a): the selection's sections, or the Figure with nothing selected. */
export function PlotterRightRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  return (
    <Inspector
      collapsed={ui.rightCollapsed}
      onToggleCollapse={() => ui.setRightCollapsed((v) => !v)}
      traces={c.resolvedTraces}
      datasets={sess.datasets}
      selectedTraceId={sess.selectedTraceId}
      traceInspected={ui.traceInspected}
      selectedItems={ui.selectedItems}
      figure={sess.figure}
      cursors={sess.cursors}
      isSiteDark={c.isSiteDark}
      xUnit={c.primaryXUnit}
      onUpdateTrace={edits.handleUpdateTrace}
      onRemoveTrace={edits.handleRemoveTrace}
      onReevaluateDerivedTrace={data.handleReevaluateDerivedTrace}
      onSliceAnalogToDigital={data.handleSliceAnalogToDigital}
      onUpdateFigure={sess.updateFigure}
      onUpdateCursors={sess.updateCursors}
      onRemoveCursor={edits.handleRemoveCursor}
      onJumpMarkerExtremum={edits.handleJumpMarkerExtremum}
      onDeleteSelected={edits.handleDeleteSelectedItems}
      onClearSelection={() => ui.setSelectedItems([])}
      onSelectSpan={(id) => ui.handleSelectCanvasItem({ kind: 'span', id })}
      onResetZoom={sess.resetView}
      onClearHomeLimits={sess.clearHomeLimits}
      itemTextRef={ui.itemTextInputRef}
    />
  );
}

/** Dialogs (each mounted from its first opening on, P5) and the toasts. */
export function PlotterOverlays({ c }: RegionProps) {
  const { sess, ui, data, edits, mounted } = c;
  return (
    <>
      {mounted.export && <ExportModal
        open={ui.exportOpen}
        traces={c.resolvedTraces}
        figure={sess.figure}
        cursors={sess.cursors}
        isSiteDark={c.isSiteDark}
        plotHost={c.plotHost}
        workspace={{ datasets: sess.datasets, json: sess.workspaceJson }}
        onUpdateFigure={sess.updateFigure}
        onClose={() => ui.setExportOpen(false)}
      />}
      {mounted.shortcuts && <ShortcutsModal open={ui.shortcutsOpen} onClose={() => ui.setShortcutsOpen(false)} />}
      {mounted.palette && <CommandPalette open={ui.paletteOpen} commands={edits.studioCommands} onClose={() => ui.setPaletteOpen(false)} />}
      {mounted.dataTable && <DataTableDrawer
        open={ui.dataTableOpen}
        traces={c.resolvedTraces}
        plotHost={c.plotHost}
        xUnit={c.primaryXUnit}
        onClose={() => ui.setDataTableOpen(false)}
        onNotify={(msg) => ui.pushToast(msg)}
      />}
      {mounted.csv && <CsvImportModal
        open={ui.csvModal.open}
        rawText={ui.csvModal.rawText}
        filename={ui.csvModal.filename}
        onImport={data.handleImportMappedCsv}
        onClose={() => ui.setCsvModal((prev) => ({ ...prev, open: false }))}
      />}

      {ui.toasts.length > 0 && (
        <div className={studio.toastStack} role="status" aria-live="polite">
          {ui.toasts.map((tm) => (
            <div key={tm.id} className={`${studio.toastItem} ${tm.warn ? studio.toastItemWarn : ''}`}>
              {tm.text}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
