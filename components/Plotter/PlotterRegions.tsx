import { resolvePlotTheme } from '../../lib/plotter/types';
import studio from '../../styles/PlotterStudio.module.css';
import PlotCanvasStage from './PlotCanvasStage';
import PlotStageToolbar from './PlotStageToolbar';
import Inspector, { focusInspector, openInspectorColor } from './Inspector';
import TracesPanel from './TracesPanel';
import { AlignDialog, AlignNote, AnalysisPanel, CsvImportModal, DataTableDrawer, DatasetInfoModal, ExportModal, LoadPanel, PhoneTopBar, SendFftDialog, ShortcutsModal } from './lazy';
import type { PlotterController } from './usePlotterController';

/*
 * The plotter's regions (U1a): each takes the controller (usePlotterController) and wires one region's panels to it, so
 * the studio shell (PlotterShell.tsx, U1b, design.md §3) places them: toolbar row; left panel | stage (canvas and minimap,
 * the load card over it) | right Inspector; the dock; then the dialogs and toasts (the status line is PlotterStatusLine.tsx).
 */

interface RegionProps {
  c: PlotterController;
}

/** Left panel: Data & Layers (the Data and Traces tabs). On a phone (U5a) a trace picked here opens its Inspector sheet. */
export function PlotterLeftRegion({ c, phone }: RegionProps & { phone: boolean }) {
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
      onSelectTrace={(id) => { c.selectTraceOnly(id); if (phone) ui.setRightCollapsed(false); }}
      onSelectItem={(item) => { ui.handleSelectCanvasItem(item, false); if (phone && item) ui.setRightCollapsed(false); }}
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
      join={c.sweep.joinable.length >= 2 ? { n: c.sweep.joinable.length, run: () => void c.sweep.joinFamily() } : undefined}
      onShowDatasetInfo={ui.setInfoDatasetId}
    />
  );
}

/** Toolbar: the one row of design.md §4 (U3a): File, View, Tools, Cursors and grid, Scale and the right end; on a phone (U5a) the compact top bar with the rest in its More panel. */
export function PlotterToolbarRegion({ c, phone }: RegionProps & { phone: boolean }) {
  return phone ? <PhoneTopBar c={c} /> : <PlotStageToolbar c={c} />;
}

/** Stage: the load card over the canvas card with the minimap under the canvas (the toolbar is the shell's row, U1b; the readout bar's contents are on the status line, U3b). */
export function PlotterStageRegion({ c, onOpenMeasure, onPacketHit, phone }: RegionProps & { onOpenMeasure: (meas: string) => void; onPacketHit?: (hit: { decoderId: string; t: number; tol: number }) => void; phone: boolean }) {
  const { sess, ui, data, edits } = c;
  return (
    <>
      <LoadPanel loader={data.loader} colors={resolvePlotTheme(sess.figure.theme, c.isSiteDark).palette} />
      {data.ownView && <AlignNote view={data.ownView} onBack={data.showTimeTraces} />}
      <PlotCanvasStage
        plotHost={c.plotHost}
        traces={c.resolvedTraces}
        activeTrace={c.activeTrace}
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
        onOpenInspector={phone ? () => ui.setRightCollapsed(false) : undefined}
        onInspectSelection={() => { ui.setRightCollapsed(false); focusInspector(); }}
        onHideTrace={(id) => edits.handleUpdateTrace(id, { visible: false })}
        onResetZoom={sess.resetView}
        onCopyPng={edits.handleCopyPng}
        onOpenShortcuts={() => ui.setShortcutsOpen(true)}
        actions={c.actions}
        onWheelHint={() => ui.showNotice(c.t('plotter.status.wheelHint'))}
        onNotice={(key) => ui.showNotice(c.t(key as Parameters<typeof c.t>[0]))}
        onDropFiles={data.handleUploadFiles}
        onPinPeaks={edits.handlePinPeaks}
        onShadeAB={edits.handleShadeAB}
        hasFollowShade={edits.hasFollowShade}
        onToggleFollowShade={edits.handleToggleFollowShade}
        onAnnotateRiseTime={edits.handleAnnotateRiseTime}
        sendFft={c.sendFft}
        rangeScope={ui.rangeScope}
        onOpenMeasure={onOpenMeasure}
        onAmendFigure={sess.amendFigure}
        onPacketHit={onPacketHit}
        clock={c.clock}
        layoutChoice={c.layoutChoice}
        align={c.align}
      />
    </>
  );
}

/** Dock: the analysis panel (Measurements, Matrix, Stats, Calc, Python code); loaded after the first frame (P5). */
export function PlotterDockRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  return (
    <AnalysisPanel
      sweep={c.sweep}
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
      tab={ui.dockTab}
      onTabChange={ui.setDockTab}
      rangeScope={ui.rangeScope}
      onRangeScope={ui.setRangeScope}
      packetFocus={ui.packetFocus}
      onZoomPacket={(t0, t1) => sess.setView({ xLim: [t0, t1] })}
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
      plotHost={c.plotHost}
      clock={c.clock}
      align={c.align}
      sweep={c.sweep}
    />
  );
}

/** Dialogs (each mounted from its first opening on, P5) and the toasts. */
export function PlotterOverlays({ c }: RegionProps) {
  const { sess, ui, data, mounted } = c;
  return (
    <>
      {mounted.export && <ExportModal
        open={ui.exportOpen}
        traces={c.resolvedTraces}
        figure={sess.figure}
        cursors={sess.cursors}
        isSiteDark={!!c.isSiteDark}
        plotHost={c.plotHost}
        workspace={{ datasets: sess.datasets, json: sess.workspaceJson }}
        onUpdateFigure={sess.updateFigure}
        onClose={() => ui.setExportOpen(false)}
      />}
      {mounted.shortcuts && <ShortcutsModal open={ui.shortcutsOpen} onClose={() => ui.setShortcutsOpen(false)} />}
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
      {mounted.info && <DatasetInfoModal
        dataset={ui.infoDatasetId === null ? null : (sess.datasets.find((d) => d.id === ui.infoDatasetId) ?? null)}
        traces={sess.traces}
        plotHost={c.plotHost}
        onClose={() => ui.setInfoDatasetId(null)}
        clock={c.clock.shown && c.clock.axis === 'clock'}
      />}
      {mounted.send && <SendFftDialog send={c.sendFft} />}
      {mounted.align && <AlignDialog c={c} />}

      {ui.toasts.length > 0 && (
        <div className={studio.toastStack} role="status" aria-live="polite">
          {ui.toasts.map((tm) => (
            <div key={tm.id} className={`${studio.toastItem} ${tm.warn ? studio.toastItemWarn : ''}`} data-leaving={tm.leaving ? '' : undefined}>
              {tm.text}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
