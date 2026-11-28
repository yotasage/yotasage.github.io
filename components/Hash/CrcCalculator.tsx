import React from 'react';

import {
  checkFrameResidue,
  computeCrcBitString,
  computeCrcBitwise,
  computeCrcTableDriven,
  CRC_CHECK_BYTES,
  CRC_CHECK_MESSAGE,
  CRC_PRESETS,
  type CrcInputMode,
  type CrcParams,
  type CrcPolyNotation,
  type CrcPreset,
  type CrcTableLang,
  findMatchingPreset,
  formatCrcResult,
  formatLookupTableCode,
  formatPolyNotations,
  normalizeCrcParams,
  parseCrcMessage,
  parseHexRegister,
  parsePolyInput,
} from '../../lib/hash/crc';
import type { CrcExamplePreset } from '../../lib/hash/crcExamples';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/CrcCalculator.module.css';

interface CrcCalculatorProps {
  quickMode: boolean;
  exampleRequest?: { preset: CrcExamplePreset; seq: number } | null;
}

type PresetGroupFilter = 'all' | CrcPreset['group'];

const DEFAULT_PRESET = CRC_PRESETS.find((p) => p.id === 'crc16-modbus') ?? CRC_PRESETS[0];

export default function CrcCalculator({
  quickMode,
  exampleRequest = null,
}: CrcCalculatorProps) {
  const { t } = useI18n();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [params, setParams] = React.useState<CrcParams>({
    width: DEFAULT_PRESET.width,
    poly: DEFAULT_PRESET.poly,
    init: DEFAULT_PRESET.init,
    refIn: DEFAULT_PRESET.refIn,
    refOut: DEFAULT_PRESET.refOut,
    xorOut: DEFAULT_PRESET.xorOut,
  });

  const [polyNotation, setPolyNotation] = React.useState<CrcPolyNotation>('normal');
  const [polyText, setPolyText] = React.useState(
    () => formatPolyNotations(DEFAULT_PRESET.poly, DEFAULT_PRESET.width).normalHex,
  );
  const [initText, setInitText] = React.useState('0xFFFF');
  const [xorText, setXorText] = React.useState('0x0000');
  const [polyError, setPolyError] = React.useState<string | null>(null);
  const [initError, setInitError] = React.useState<string | null>(null);
  const [xorError, setXorError] = React.useState<string | null>(null);

  const [groupFilter, setGroupFilter] = React.useState<PresetGroupFilter>('all');
  const [presetSearch, setPresetSearch] = React.useState('');

  const [inputMode, setInputMode] = React.useState<CrcInputMode>('utf8');
  const [messageText, setMessageText] = React.useState(CRC_CHECK_MESSAGE);
  const [fileData, setFileData] = React.useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [expectedHex, setExpectedHex] = React.useState('');

  const [showTable, setShowTable] = React.useState(false);
  const [tableLang, setTableLang] = React.useState<CrcTableLang>('c');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const applyParams = React.useCallback(
    (nextRaw: CrcParams, notation: CrcPolyNotation = polyNotation) => {
      const p = normalizeCrcParams(nextRaw);
      const hexDigits = Math.ceil(p.width / 4);
      const notes = formatPolyNotations(p.poly, p.width);
      setParams(p);
      setPolyText(
        notation === 'normal'
          ? notes.normalHex
          : notation === 'reversed'
            ? notes.reversedHex
            : notation === 'koopman'
              ? notes.koopmanHex
              : notes.algebraic,
      );
      setInitText(`0x${p.init.toString(16).toUpperCase().padStart(hexDigits, '0')}`);
      setXorText(`0x${p.xorOut.toString(16).toUpperCase().padStart(hexDigits, '0')}`);
      setPolyError(null);
      setInitError(null);
      setXorError(null);
    },
    [polyNotation],
  );

  const lastSeqRef = React.useRef(0);
  React.useEffect(() => {
    if (!exampleRequest || exampleRequest.seq === lastSeqRef.current) return;
    lastSeqRef.current = exampleRequest.seq;
    const { preset } = exampleRequest;
    setPolyNotation('normal');
    applyParams(preset.params, 'normal');
    setInputMode(preset.inputMode);
    setFileData(null);
    setMessageText(preset.message);
    setExpectedHex(preset.expectedCrc ?? '');
  }, [exampleRequest, applyParams]);

  const matchedPreset = React.useMemo(() => findMatchingPreset(params), [params]);
  const polyNotations = React.useMemo(
    () => formatPolyNotations(params.poly, params.width),
    [params.poly, params.width],
  );

  const checkVectorHex = React.useMemo(() => {
    const val = computeCrcTableDriven(CRC_CHECK_BYTES, params);
    const hexDigits = Math.ceil(params.width / 4);
    return `0x${val.toString(16).toUpperCase().padStart(hexDigits, '0')}`;
  }, [params]);

  const filteredPresets = React.useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    return CRC_PRESETS.filter((p) => {
      if (groupFilter !== 'all' && p.group !== groupFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.aliases?.toLowerCase().includes(q) ?? false) ||
        formatPolyNotations(p.poly, p.width).normalHex.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, presetSearch]);

  const parsedPayload = React.useMemo(() => {
    if (fileData) {
      return { bytes: fileData.bytes, bitLength: fileData.bytes.length * 8, error: null };
    }
    return parseCrcMessage(messageText, inputMode);
  }, [fileData, messageText, inputMode]);

  const computed = React.useMemo(() => {
    if (parsedPayload.error) return null;
    let val: bigint;
    if (!fileData && inputMode === 'binary' && parsedPayload.bitString !== undefined) {
      val = computeCrcBitString(parsedPayload.bitString, params);
    } else if (params.width >= 8) {
      val = computeCrcTableDriven(parsedPayload.bytes, params);
    } else {
      val = computeCrcBitwise(parsedPayload.bytes, params);
    }
    return formatCrcResult(val, params.width, parsedPayload.bitLength);
  }, [parsedPayload, fileData, inputMode, params]);

  const frameResidue = React.useMemo(() => {
    if (!computed || parsedPayload.error) return null;
    if (!fileData && inputMode === 'binary' && parsedPayload.bitLength % 8 !== 0) return null;
    return checkFrameResidue(parsedPayload.bytes, computed.value, params);
  }, [computed, parsedPayload, fileData, inputMode, params]);

  const verifyState = React.useMemo(() => {
    const cleaned = expectedHex.trim().replace(/^0[xX]/, '').replace(/[\s_-]/g, '');
    if (!cleaned || !computed) return null;
    if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
      return { valid: false, expected: cleaned.toUpperCase() };
    }
    const expVal = BigInt(`0x${cleaned}`);
    const hexDigits = Math.ceil(params.width / 4);
    return {
      valid: expVal === computed.value,
      expected: `0x${expVal.toString(16).toUpperCase().padStart(hexDigits, '0')}`,
    };
  }, [expectedHex, computed, params.width]);

  const tableCode = React.useMemo(() => {
    if (!showTable) return '';
    return formatLookupTableCode(params, tableLang, matchedPreset?.name ?? `CRC-${params.width}/CUSTOM`);
  }, [showTable, params, tableLang, matchedPreset]);

  const handleNotationChange = (nextNotation: CrcPolyNotation) => {
    setPolyNotation(nextNotation);
    const notes = formatPolyNotations(params.poly, params.width);
    setPolyText(
      nextNotation === 'normal'
        ? notes.normalHex
        : nextNotation === 'reversed'
          ? notes.reversedHex
          : nextNotation === 'koopman'
            ? notes.koopmanHex
            : notes.algebraic,
    );
    setPolyError(null);
  };

  const handlePolyInputChange = (val: string) => {
    setPolyText(val);
    const parsed = parsePolyInput(val, params.width, polyNotation);
    if (parsed.error) {
      setPolyError(parsed.error);
      return;
    }
    setPolyError(null);
    const nextWidth = parsed.inferredWidth ?? params.width;
    setParams((prev) => normalizeCrcParams({ ...prev, width: nextWidth, poly: parsed.poly }));
  };

  const handleInitInputChange = (val: string) => {
    setInitText(val);
    const parsed = parseHexRegister(val, params.width);
    if (parsed.error) {
      setInitError(parsed.error);
      return;
    }
    setInitError(null);
    setParams((prev) => normalizeCrcParams({ ...prev, init: parsed.value }));
  };

  const handleXorInputChange = (val: string) => {
    setXorText(val);
    const parsed = parseHexRegister(val, params.width);
    if (parsed.error) {
      setXorError(parsed.error);
      return;
    }
    setXorError(null);
    setParams((prev) => normalizeCrcParams({ ...prev, xorOut: parsed.value }));
  };

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    file
      .arrayBuffer()
      .then((buf) => setFileData({ name: file.name, bytes: new Uint8Array(buf) }))
      .catch(() => {});
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1400);
  };

  const handleDownloadTable = () => {
    if (!tableCode) return;
    const ext = tableLang === 'c' ? 'h' : tableLang === 'rust' ? 'rs' : tableLang === 'python' ? 'py' : 'ts';
    const blob = new Blob([tableCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crc${params.width}_table.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={styles.stack}>
      {/* Preset catalog */}
      <section className={styles.card} aria-label={t('crc.presets.title')}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>{t('crc.presets.title')}</h2>
            <p className={styles.cardSub}>
              {matchedPreset
                ? `${matchedPreset.name}${matchedPreset.aliases ? ` · ${matchedPreset.aliases}` : ''}`
                : t('crc.presets.customBadge')}
            </p>
          </div>

          <span
            className={[
              styles.badge,
              matchedPreset ? styles.badgeGood : styles.badgeAccent,
            ].join(' ')}
            data-testid="crc-check-badge"
          >
            {t('crc.params.checkVector')}: {checkVectorHex}
          </span>
        </div>

        <div className={styles.presetFilterBar}>
          <div className={styles.segmented} role="group" aria-label={t('crc.presets.title')}>
            {(
              [
                { id: 'all', label: t('crc.presets.groupAll') },
                { id: 'crc8', label: 'CRC-8' },
                { id: 'crc16', label: 'CRC-16' },
                { id: 'crc24', label: 'CRC-24' },
                { id: 'crc32', label: 'CRC-32' },
                { id: 'crc64', label: 'CRC-64' },
              ] as const
            ).map((grp) => (
              <button
                key={grp.id}
                type="button"
                className={[styles.segBtn, groupFilter === grp.id ? styles.segBtnActive : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setGroupFilter(grp.id)}
              >
                {grp.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            className={styles.searchInput}
            value={presetSearch}
            onChange={(e) => setPresetSearch(e.target.value)}
            placeholder={t('crc.presets.searchPlaceholder')}
            aria-label={t('crc.presets.searchPlaceholder')}
          />
        </div>

        <div className={styles.presetGrid} role="listbox" aria-label={t('crc.presets.title')}>
          {filteredPresets.map((preset) => {
            const active = matchedPreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="option"
                aria-selected={active}
                className={[styles.presetChip, active ? styles.presetChipActive : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => applyParams(preset)}
                data-testid={`crc-preset-${preset.id}`}
              >
                <span className={styles.presetChipName}>{preset.name}</span>
                <span className={styles.presetChipMeta}>
                  poly {formatPolyNotations(preset.poly, preset.width).normalHex}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Rocksoft custom parameters */}
      <section className={styles.card} aria-label={t('crc.params.title')}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{t('crc.params.title')}</h2>
          <div className={styles.inlineRow}>
            <span className={styles.fieldLabel}>{t('crc.params.polyNotation')}:</span>
            <select
              className={styles.selectInput}
              style={{ width: 'auto', minHeight: 32, padding: '4px 10px' }}
              value={polyNotation}
              onChange={(e) => handleNotationChange(e.target.value as CrcPolyNotation)}
              aria-label={t('crc.params.polyNotation')}
            >
              <option value="normal">{t('crc.params.notationNormal')}</option>
              <option value="reversed">{t('crc.params.notationReversed')}</option>
              <option value="koopman">{t('crc.params.notationKoopman')}</option>
              <option value="algebraic">{t('crc.params.notationAlgebraic')}</option>
            </select>
          </div>
        </div>

        <div className={styles.paramsGrid}>
          <div className={styles.field}>
            <label htmlFor="crc-width" className={styles.fieldLabel}>
              <span>{t('crc.params.width')}</span>
              <span>1–64</span>
            </label>
            <input
              id="crc-width"
              type="number"
              min={1}
              max={64}
              className={styles.monoInput}
              value={params.width}
              onChange={(e) => {
                const w = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(w) && w >= 1 && w <= 64) {
                  applyParams({ ...params, width: w });
                }
              }}
              data-testid="crc-width-input"
            />
          </div>

          <div className={`${styles.field} ${styles.polyFieldSpan}`}>
            <label htmlFor="crc-poly" className={styles.fieldLabel}>
              <span>{t('crc.params.poly')}</span>
            </label>
            <input
              id="crc-poly"
              type="text"
              className={[styles.monoInput, polyError ? styles.inputError : ''].filter(Boolean).join(' ')}
              value={polyText}
              onChange={(e) => handlePolyInputChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              data-testid="crc-poly-input"
            />
            {polyError && <span className={styles.errorText}>{polyError}</span>}
          </div>

          <div className={styles.field}>
            <label htmlFor="crc-init" className={styles.fieldLabel}>
              <span>{t('crc.params.init')}</span>
            </label>
            <input
              id="crc-init"
              type="text"
              className={[styles.monoInput, initError ? styles.inputError : ''].filter(Boolean).join(' ')}
              value={initText}
              onChange={(e) => handleInitInputChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            {initError && <span className={styles.errorText}>{initError}</span>}
          </div>

          <div className={styles.field}>
            <label htmlFor="crc-xorout" className={styles.fieldLabel}>
              <span>{t('crc.params.xorOut')}</span>
            </label>
            <input
              id="crc-xorout"
              type="text"
              className={[styles.monoInput, xorError ? styles.inputError : ''].filter(Boolean).join(' ')}
              value={xorText}
              onChange={(e) => handleXorInputChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            {xorError && <span className={styles.errorText}>{xorError}</span>}
          </div>
        </div>

        <div className={styles.checkboxRow}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={params.refIn}
              onChange={(e) => setParams((p) => ({ ...p, refIn: e.target.checked }))}
            />
            <span>{t('crc.params.refIn')}</span>
          </label>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={params.refOut}
              onChange={(e) => setParams((p) => ({ ...p, refOut: e.target.checked }))}
            />
            <span>{t('crc.params.refOut')}</span>
          </label>
        </div>

        {!quickMode && (
          <div className={styles.polyFormsGrid} aria-label={t('crc.params.polyForms')}>
            <div className={styles.polyFormItem}>
              <span className={styles.polyFormLabel}>{t('crc.params.normal')}</span>
              <span className={styles.polyFormVal}>{polyNotations.normalHex}</span>
            </div>
            <div className={styles.polyFormItem}>
              <span className={styles.polyFormLabel}>{t('crc.params.reversed')}</span>
              <span className={styles.polyFormVal}>{polyNotations.reversedHex}</span>
            </div>
            <div className={styles.polyFormItem}>
              <span className={styles.polyFormLabel}>{t('crc.params.koopman')}</span>
              <span className={styles.polyFormVal}>{polyNotations.koopmanHex}</span>
            </div>
            <div className={styles.polyFormItem}>
              <span className={styles.polyFormLabel}>{t('crc.params.algebraic')}</span>
              <span className={styles.polyFormVal}>{polyNotations.algebraic}</span>
            </div>
          </div>
        )}
      </section>

      {/* Payload input */}
      <section className={styles.card} aria-label={t('crc.input.title')}>
        <div className={styles.cardHeader}>
          <div className={styles.inlineRow}>
            <h2 className={styles.cardTitle}>{t('crc.input.title')}</h2>
            <div className={styles.segmented} role="group" aria-label={t('crc.input.title')}>
              {(
                [
                  { id: 'utf8', label: t('crc.input.modeUtf8') },
                  { id: 'hex', label: t('crc.input.modeHex') },
                  { id: 'binary', label: t('crc.input.modeBinary') },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={[styles.segBtn, inputMode === m.id && !fileData ? styles.segBtnActive : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => {
                    setFileData(null);
                    setInputMode(m.id);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.inlineRow}>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => {
                setFileData(null);
                setInputMode('utf8');
                setMessageText(CRC_CHECK_MESSAGE);
              }}
            >
              {t('crc.input.loadCheck')}
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => {
                setFileData(null);
                setInputMode('hex');
                setMessageText('01 03 00 00 00 0A');
              }}
            >
              {t('crc.input.loadModbus')}
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('crc.input.uploadFile')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className={styles.hiddenInput}
              onChange={(e) => {
                handleFileChange(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {fileData ? (
          <div className={styles.inlineRow}>
            <span className={styles.filePill}>
              {t('crc.input.fileMeta', { name: fileData.name, bytes: fileData.bytes.length })}
            </span>
            <button type="button" className={styles.buttonSmall} onClick={() => setFileData(null)}>
              {t('crc.input.clearFile')}
            </button>
          </div>
        ) : (
          <div className={styles.field}>
            <textarea
              className={[styles.textarea, parsedPayload.error ? styles.inputError : '']
                .filter(Boolean)
                .join(' ')}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder={
                inputMode === 'utf8'
                  ? t('crc.input.placeholderUtf8')
                  : inputMode === 'hex'
                    ? t('crc.input.placeholderHex')
                    : t('crc.input.placeholderBinary')
              }
              spellCheck={false}
              data-testid="crc-payload-input"
            />
            {parsedPayload.error ? (
              <span className={styles.errorText}>{parsedPayload.error}</span>
            ) : (
              <span className={styles.cardSub}>
                {t('crc.input.lengthBits', {
                  bits: parsedPayload.bitLength,
                  bytes: Math.ceil(parsedPayload.bitLength / 8),
                })}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Computed CRC output & verification */}
      {computed && (
        <section className={styles.card} aria-label={t('crc.result.title')}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>{t('crc.result.title')}</h2>
            <div className={styles.inlineRow}>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('hex', `0x${computed.hexUpper}`)}
              >
                {copiedKey === 'hex' ? t('crc.result.copied') : `${t('crc.result.copy')} 0x${computed.hexUpper}`}
              </button>
            </div>
          </div>

          <div className={styles.resultHero}>
            <div className={styles.resultValue} data-testid="crc-result-hex">
              0x{computed.hexUpper}
            </div>
            <div className={styles.inlineRow}>
              <span className={`${styles.badge} ${styles.badgeAccent}`}>{params.width}-bit</span>
              {frameResidue && (
                <span className={`${styles.badge} ${styles.badgeGood}`}>
                  {t('crc.result.residueNatural', { order: frameResidue.wireOrder })}
                </span>
              )}
            </div>
          </div>

          <div className={styles.metricsGrid}>
            <div className={styles.metricBox}>
              <span className={styles.metricLabel}>{t('crc.result.hexLower')}</span>
              <span className={styles.metricVal}>{computed.hexLower}</span>
            </div>
            <div className={styles.metricBox}>
              <span className={styles.metricLabel}>{t('crc.result.decimal')}</span>
              <span className={styles.metricVal}>{computed.decimal}</span>
            </div>
            <div className={styles.metricBox}>
              <span className={styles.metricLabel}>{t('crc.result.wireBE')}</span>
              <span className={styles.metricVal}>{computed.bytesBE.join(' ')}</span>
            </div>
            <div className={styles.metricBox}>
              <span className={styles.metricLabel}>{t('crc.result.wireLE')}</span>
              <span className={styles.metricVal}>{computed.bytesLE.join(' ')}</span>
            </div>
            <div className={styles.metricBox} style={{ gridColumn: '1 / -1' }}>
              <span className={styles.metricLabel}>{t('crc.result.binary')}</span>
              <span className={styles.metricVal}>{computed.binary}</span>
            </div>
          </div>

          {/* Expected CRC Verifier */}
          <div className={styles.field}>
            <label htmlFor="crc-verify" className={styles.fieldLabel}>
              <span>{t('crc.result.verifyLabel')}</span>
            </label>
            <input
              id="crc-verify"
              type="text"
              className={styles.monoInput}
              value={expectedHex}
              onChange={(e) => setExpectedHex(e.target.value)}
              placeholder={t('crc.result.verifyPlaceholder')}
              spellCheck={false}
              autoComplete="off"
            />
            {verifyState && (
              <div
                className={verifyState.valid ? styles.verifyBannerGood : styles.verifyBannerBad}
                data-testid="crc-verify-status"
              >
                {verifyState.valid
                  ? t('crc.result.verifyMatch')
                  : t('crc.result.verifyMismatch', {
                      expected: verifyState.expected,
                      actual: `0x${computed.hexUpper}`,
                    })}
              </div>
            )}
          </div>

          {/* Frame residue check */}
          {!quickMode && frameResidue && (
            <div className={styles.polyFormsGrid} aria-label={t('crc.result.residueTitle')}>
              <div className={styles.polyFormItem}>
                <span className={styles.polyFormLabel}>{t('crc.result.residueExpected')}</span>
                <span className={styles.polyFormVal}>
                  0x
                  {frameResidue.expectedResidue
                    .toString(16)
                    .toUpperCase()
                    .padStart(Math.ceil(params.width / 4), '0')}
                </span>
              </div>
              <div className={styles.polyFormItem}>
                <span className={styles.polyFormLabel}>Payload + BE ({frameResidue.appendedHexBE})</span>
                <span className={styles.polyFormVal}>
                  0x
                  {frameResidue.residueFromBE
                    .toString(16)
                    .toUpperCase()
                    .padStart(Math.ceil(params.width / 4), '0')}
                  {frameResidue.beMatchesResidue ? ` · ${t('crc.result.residueValid')}` : ''}
                </span>
              </div>
              <div className={styles.polyFormItem}>
                <span className={styles.polyFormLabel}>Payload + LE ({frameResidue.appendedHexLE})</span>
                <span className={styles.polyFormVal}>
                  0x
                  {frameResidue.residueFromLE
                    .toString(16)
                    .toUpperCase()
                    .padStart(Math.ceil(params.width / 4), '0')}
                  {frameResidue.leMatchesResidue ? ` · ${t('crc.result.residueValid')}` : ''}
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 256-entry lookup table generator */}
      {!quickMode && (
        <section className={styles.card} aria-label={t('crc.table.title')}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>{t('crc.table.title')}</h2>
            <div className={styles.inlineRow}>
              {showTable && params.width >= 8 && (
                <>
                  <div className={styles.segmented} role="group" aria-label={t('crc.table.title')}>
                    {(
                      [
                        { id: 'c', label: 'C' },
                        { id: 'rust', label: 'Rust' },
                        { id: 'python', label: 'Python' },
                        { id: 'ts', label: 'TypeScript' },
                      ] as const
                    ).map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        className={[styles.segBtn, tableLang === lang.id ? styles.segBtnActive : '']
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => setTableLang(lang.id)}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={styles.buttonSmall}
                    onClick={() => handleCopy('table', tableCode)}
                  >
                    {copiedKey === 'table' ? t('crc.result.copied') : t('crc.result.copy')}
                  </button>
                  <button
                    type="button"
                    className={styles.buttonSmall}
                    onClick={handleDownloadTable}
                  >
                    {t('crc.table.download')}
                  </button>
                </>
              )}
              <button
                type="button"
                className={styles.buttonSmall}
                disabled={params.width < 8}
                onClick={() => setShowTable((prev) => !prev)}
                data-testid="crc-table-toggle"
              >
                {showTable ? t('crc.table.toggleHide') : t('crc.table.toggleShow')}
              </button>
            </div>
          </div>

          {params.width < 8 ? (
            <p className={styles.cardSub}>{t('crc.table.widthNote')}</p>
          ) : showTable ? (
            <pre className={styles.codeBox} data-testid="crc-table-code">
              <code>{tableCode}</code>
            </pre>
          ) : null}
        </section>
      )}
    </div>
  );
}
