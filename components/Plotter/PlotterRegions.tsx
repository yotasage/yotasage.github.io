import { resolvePlotTheme } from '../../lib/plotter/types';
import studio from '../../styles/PlotterStudio.module.css';
import PlotCanvasStage from './PlotCanvasStage';
import PlotStageFooter from './PlotStageFooter';
import PlotStageToolbar from './PlotStageToolbar';
import RightInspectorPanel from './RightInspectorPanel';
import TracesAndInspectorPanel from './TracesAndInspectorPanel';
import { AnalysisPanel, CommandPalette, CsvImportModal, DataTableDrawer, ExportModal, LoadPanel, ShortcutsModal, StyleAndAxesPanel } from './lazy';
import type { PlotterController } from './usePlotterController';

/*
 * The plotter's regions (U1a): each takes the controller (usePlotterController) and wires one region's panels to it, so
 * the studio shell (PlotterShell.tsx, U1b, design.md §3) places them: toolbar row; left panel | stage (canvas and footer,
 * the load card over it) | right Inspector; the dock; the status line; then the dialogs and toasts.
 */

interface RegionProps {
  c: PlotterController;
}

/** Left panel: data, traces and the left Inspector tab. */
export function PlotterLeftRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  return (
    <TracesAndInspectorPanel
      datasets={sess.datasets}
      traces={sess.traces}
      figure={sess.figure}
      cursors={sess.cursors}
      xUnit={c.primaryXUnit}
      isSiteDark={c.isSiteDark}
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
      onSoloTrace={edits.handleSoloTrace}
      onReorderTraces={edits.handleReorderTraces}
      onReevaluateDerivedTrace={data.handleReevaluateDerivedTrace}
      onRemoveTrace={edits.handleRemoveTrace}
      onUpdateFigure={sess.updateFigure}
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

/** Toolbar: tools, mode, theme, snap, undo/redo, view history, export, fullscreen. */
export function PlotterToolbarRegion({ c }: RegionProps) {
  const { sess, ui, edits } = c;
  const { figure, cursors, stage: history } = sess;
  return (
    <PlotStageToolbar
      figure={figure}
      cursors={cursors}
      tool={ui.tool}
      snapMode={cursors.snapMode ?? 'free'}
      isPaperPreview={edits.isPaperPreview}
      isFullscreen={ui.isFullscreen}
      leftCollapsed={ui.leftCollapsed}
      rightCollapsed={ui.rightCollapsed}
      totalPinsAndNotes={figure.markers.length + figure.annotations.length + figure.spans.length}
      canUndo={history.canUndo}
      canRedo={history.canRedo}
      undoTitle={history.undoTitle}
      redoTitle={history.redoTitle}
      canZoomBack={history.canZoomBack}
      canZoomForward={history.canZoomForward}
      copiedPng={ui.copiedPng}
      onToolChange={ui.setTool}
      onTogglePaperPreview={edits.togglePaperPreview}
      onToggleFullscreen={() => ui.setIsFullscreen((v) => !v)}
      onToggleLeftDrawer={() => ui.setLeftCollapsed((v) => !v)}
      onToggleRightDrawer={() => ui.setRightCollapsed((v) => !v)}
      onOpenCommandPalette={() => ui.setPaletteOpen(true)}
      onUpdateFigure={sess.updateFigure}
      onUpdateCursors={sess.updateCursors}
      onClearSelection={() => ui.handleSelectCanvasItem(null)}
      onUndo={history.onUndo}
      onRedo={history.onRedo}
      onZoomBack={history.onZoomBack}
      onZoomForward={history.onZoomForward}
      onResetZoom={sess.resetView}
      onCopyPng={edits.handleCopyPng}
      onOpenExport={() => ui.setExportOpen(true)}
      onOpenShortcuts={() => ui.setShortcutsOpen(true)}
    />
  );
}

/** Footer below the canvas: the inline annotation bar and the readout bar (the status line's place in U3). */
export function PlotterFooterRegion({ c }: RegionProps) {
  const { sess, ui, edits } = c;
  const { figure, cursors } = sess;
  const item = ui.selectedItem;
  return (
    <PlotStageFooter
      plotHost={c.plotHost}
      traces={c.resolvedTraces}
      activeTrace={c.activeTrace}
      figure={figure}
      cursors={cursors}
      snapMode={cursors.snapMode ?? 'free'}
      xUnit={c.primaryXUnit}
      selectedMarker={item?.kind === 'marker' ? figure.markers.find((m) => m.id === item.id) ?? null : null}
      selectedAnnotation={item?.kind === 'annotation' ? figure.annotations.find((a) => a.id === item.id) ?? null : null}
      selectedSpan={item?.kind === 'span' ? figure.spans.find((s) => s.id === item.id) ?? null : null}
      itemTextInputRef={ui.itemTextInputRef}
      hoveredTraceLabel={null}
      hoverReadout={null}
      fftStatus={ui.fftStatus}
      onSelectTrace={c.selectTraceOnly}
      onUpdateFigure={sess.updateFigure}
      onResetZoom={sess.resetView}
      onClearHomeLimits={sess.clearHomeLimits}
      onClearSelection={() => ui.handleSelectCanvasItem(null)}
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

/** Dock: the analysis panel (Measurements, Matrix, Stats, Calc, Style); loaded after the first frame (P5). */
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
      onResetZoom={sess.resetView}
      onClearHomeLimits={sess.clearHomeLimits}
      onAddDerivedTrace={data.handleAddDerivedTrace}
      onReevaluateDerivedTrace={data.handleReevaluateDerivedTrace}
      onPinPeaks={edits.handlePinPeaks}
      onShadeAB={edits.handleShadeAB}
      hasFollowShade={edits.hasFollowShade}
      onToggleFollowShade={edits.handleToggleFollowShade}
      onSelectSpan={(id) => ui.handleSelectCanvasItem({ kind: 'span', id })}
      onAnnotateRiseTime={edits.handleAnnotateRiseTime}
    />
  );
}

/** Right Inspector: the selection's properties and the Style tab. */
export function PlotterRightRegion({ c }: RegionProps) {
  const { sess, ui, data, edits } = c;
  const { figure, updateFigure } = sess;
  const clear = () => ui.setSelectedItems([]);
  return (
    <RightInspectorPanel
      collapsed={ui.rightCollapsed}
      onToggleCollapse={() => ui.setRightCollapsed((v) => !v)}
      activeTab={ui.rightTab}
      onChangeTab={ui.setRightTab}
      traces={c.resolvedTraces}
      selectedTraceId={sess.selectedTraceId}
      selectedItem={ui.selectedItem}
      figure={figure}
      cursors={sess.cursors}
      isSiteDark={c.isSiteDark}
      xUnit={c.primaryXUnit}
      onUpdateTrace={edits.handleUpdateTrace}
      onUpdateCursors={sess.updateCursors}
      onRemoveCursor={edits.handleRemoveCursor}
      onUpdateMarker={(id, p) => updateFigure({ markers: figure.markers.map((m) => (m.id === id ? { ...m, ...p } : m)) })}
      onRemoveMarker={(id) => { updateFigure({ markers: figure.markers.filter((m) => m.id !== id) }); clear(); }}
      onJumpMarkerExtremum={edits.handleJumpMarkerExtremum}
      onUpdateAnnotation={(id, p) => updateFigure({ annotations: figure.annotations.map((a) => (a.id === id ? { ...a, ...p } : a)) })}
      onRemoveAnnotation={(id) => { updateFigure({ annotations: figure.annotations.filter((a) => a.id !== id) }); clear(); }}
      onUpdateSpan={(id, p) => updateFigure({ spans: figure.spans.map((s) => (s.id === id ? { ...s, ...p } : s)) })}
      onRemoveSpan={(id) => { updateFigure({ spans: figure.spans.filter((s) => s.id !== id) }); clear(); }}
      onSliceAnalogToDigital={data.handleSliceAnalogToDigital}
      stylePanelNode={
        <StyleAndAxesPanel
          traces={c.resolvedTraces}
          figure={figure}
          cursors={sess.cursors}
          xUnit={c.primaryXUnit}
          onUpdateFigure={updateFigure}
          onSelectSpan={(id) => ui.handleSelectCanvasItem({ kind: 'span', id })}
          onResetZoom={sess.resetView}
          onClearHomeLimits={sess.clearHomeLimits}
          hideCode
        />
      }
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
