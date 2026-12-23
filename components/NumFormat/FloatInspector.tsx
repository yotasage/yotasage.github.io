import React from 'react';

import {
  decodeFloatBits,
  encodeDecimalToFloat,
  FLOAT_FORMAT_ORDER,
  FLOAT_FORMATS,
  generateFloatSnippets,
  getSpecialFloatBits,
  parseFloatBinary,
  parseFloatHex,
  toggleFloatBit,
} from '../../lib/numformat/ieee754';
import type { FloatFormatId } from '../../lib/numformat/types';
import { type TranslationKey, useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/NumberFormats.module.css';

export interface FloatInspectorRequest {
  format: FloatFormatId;
  input: string;
  mode?: 'decimal' | 'hex';
  seq: number;
}

interface FloatInspectorProps {
  quickMode: boolean;
  exampleRequest?: FloatInspectorRequest | null;
}

type SnippetLang = 'c' | 'rust' | 'python';

export default function FloatInspector({ quickMode, exampleRequest = null }: FloatInspectorProps) {
  const { t } = useI18n();
  const [formatId, setFormatId] = React.useState<FloatFormatId>('fp32');
  const [bits, setBits] = React.useState<bigint>(() => encodeDecimalToFloat('fp32', '0.1').bits);
  const [decText, setDecText] = React.useState('0.1');
  const [hexText, setHexText] = React.useState('3DCCCCCD');
  const [binText, setBinText] = React.useState(() => decodeFloatBits('fp32', encodeDecimalToFloat('fp32', '0.1').bits).binary);
  const [inputError, setInputError] = React.useState<string | null>(null);
  const [hexError, setHexError] = React.useState<string | null>(null);
  const [binError, setBinError] = React.useState<string | null>(null);
  const [quantError, setQuantError] = React.useState<string | null>(
    () => encodeDecimalToFloat('fp32', '0.1').quantizationError,
  );
  const [relError, setRelError] = React.useState<string | null>(
    () => encodeDecimalToFloat('fp32', '0.1').relativeErrorPct,
  );
  const [overflowed, setOverflowed] = React.useState(false);
  const [underflowed, setUnderflowed] = React.useState(false);
  const [snippetLang, setSnippetLang] = React.useState<SnippetLang>('c');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const decoded = React.useMemo(() => decodeFloatBits(formatId, bits), [formatId, bits]);
  const snippets = React.useMemo(() => generateFloatSnippets(decoded), [decoded]);

  const applyDecodedState = React.useCallback(
    (
      nextFormat: FloatFormatId,
      nextBits: bigint,
      opts?: {
        keepDecText?: string;
        quantError?: string | null;
        relError?: string | null;
        overflowed?: boolean;
        underflowed?: boolean;
      },
    ) => {
      const next = decodeFloatBits(nextFormat, nextBits);
      setFormatId(nextFormat);
      setBits(next.bits);
      setDecText(opts?.keepDecText ?? next.shortDecimal);
      setHexText(next.hex);
      setBinText(next.binary);
      setInputError(null);
      setHexError(null);
      setBinError(null);
      setQuantError(opts?.quantError ?? null);
      setRelError(opts?.relError ?? null);
      setOverflowed(Boolean(opts?.overflowed));
      setUnderflowed(Boolean(opts?.underflowed));
    },
    [],
  );

  const lastSeqRef = React.useRef(0);
  React.useEffect(() => {
    if (!exampleRequest || exampleRequest.seq === lastSeqRef.current) return;
    lastSeqRef.current = exampleRequest.seq;
    if (exampleRequest.mode === 'hex') {
      const parsed = parseFloatHex(exampleRequest.format, exampleRequest.input);
      if (!parsed.error) {
        applyDecodedState(exampleRequest.format, parsed.bits);
      }
      return;
    }
    const res = encodeDecimalToFloat(exampleRequest.format, exampleRequest.input);
    if (!res.error) {
      applyDecodedState(exampleRequest.format, res.bits, {
        keepDecText: exampleRequest.input,
        quantError: res.quantizationError,
        relError: res.relativeErrorPct,
        overflowed: res.overflowed,
        underflowed: res.underflowed,
      });
    }
  }, [exampleRequest, applyDecodedState]);

  const handleFormatChange = (nextFormat: FloatFormatId) => {
    if (nextFormat === formatId) return;
    // Re-encode the current decimal input (or exact value) into the new format
    const sourceText = inputError ? decoded.exactDecimal : decText.trim() || decoded.exactDecimal;
    const res = encodeDecimalToFloat(nextFormat, sourceText);
    if (!res.error) {
      applyDecodedState(nextFormat, res.bits, {
        keepDecText: sourceText,
        quantError: res.quantizationError,
        relError: res.relativeErrorPct,
        overflowed: res.overflowed,
        underflowed: res.underflowed,
      });
    } else {
      applyDecodedState(nextFormat, getSpecialFloatBits(nextFormat, 'one')!);
    }
  };

  const handleDecimalChange = (value: string) => {
    setDecText(value);
    if (!value.trim()) {
      setInputError(null);
      return;
    }
    const res = encodeDecimalToFloat(formatId, value);
    if (res.error) {
      setInputError(res.error);
      return;
    }
    setInputError(null);
    setHexError(null);
    setBinError(null);
    setBits(res.bits);
    setHexText(res.decoded.hex);
    setBinText(res.decoded.binary);
    setQuantError(res.quantizationError);
    setRelError(res.relativeErrorPct);
    setOverflowed(res.overflowed);
    setUnderflowed(res.underflowed);
  };

  const handleHexChange = (value: string) => {
    setHexText(value);
    if (!value.trim()) {
      setHexError(null);
      return;
    }
    const parsed = parseFloatHex(formatId, value);
    if (parsed.error) {
      setHexError(parsed.error);
      return;
    }
    setHexError(null);
    setInputError(null);
    setBinError(null);
    setBits(parsed.bits);
    setDecText(parsed.decoded.shortDecimal);
    setBinText(parsed.decoded.binary);
    setQuantError(null);
    setRelError(null);
    setOverflowed(false);
    setUnderflowed(false);
  };

  const handleBinChange = (value: string) => {
    setBinText(value);
    if (!value.trim()) {
      setBinError(null);
      return;
    }
    const parsed = parseFloatBinary(formatId, value);
    if (parsed.error) {
      setBinError(parsed.error);
      return;
    }
    setBinError(null);
    setInputError(null);
    setHexError(null);
    setBits(parsed.bits);
    setDecText(parsed.decoded.shortDecimal);
    setHexText(parsed.decoded.hex);
    setQuantError(null);
    setRelError(null);
    setOverflowed(false);
    setUnderflowed(false);
  };

  const handleBitToggle = (bitIndexFromLsb: number) => {
    const nextBits = toggleFloatBit(formatId, bits, bitIndexFromLsb);
    applyDecodedState(formatId, nextBits);
  };

  const handleSpecial = (
    kind:
      | 'zero'
      | 'negZero'
      | 'one'
      | 'minSubnormal'
      | 'minNormal'
      | 'maxFinite'
      | 'posInf'
      | 'negInf'
      | 'qNaN',
  ) => {
    const specialBits = getSpecialFloatBits(formatId, kind);
    if (specialBits === null) return;
    applyDecodedState(formatId, specialBits);
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1400);
  };

  const spec = decoded.format;
  const expStartIdx = spec.totalBits - 2; // bit index from LSB of MSB of exponent
  const mantStartIdx = spec.mantBits - 1;

  const categoryLabel =
    decoded.category === 'nan'
      ? decoded.isQuietNaN
        ? t('nf.float.qnan')
        : t('nf.float.snan')
      : t(`nf.float.category.${decoded.category}` as TranslationKey);

  const formulaString = React.useMemo(() => {
    if (decoded.category === 'zero') {
      return `${decoded.sign === 1 ? '−' : '+'}0 (E = 0, M = 0)`;
    }
    if (decoded.category === 'infinity') {
      return `${decoded.sign === 1 ? '−' : '+'}∞ (E = ${(1 << spec.expBits) - 1}, M = 0)`;
    }
    if (decoded.category === 'nan') {
      return `NaN (E = ${(1 << spec.expBits) - 1}, payload = 0x${decoded.mantBitsRaw.toString(16).toUpperCase()})`;
    }
    const signFactor = decoded.sign === 1 ? '−1' : '+1';
    if (decoded.category === 'subnormal') {
      return `(${signFactor}) × 2^(${decoded.unbiasedExp}) × (0 + ${decoded.mantBitsRaw.toString(10)} / 2^${spec.mantBits})`;
    }
    return `(${signFactor}) × 2^(${Number(decoded.expBitsRaw)} − ${spec.bias} = ${decoded.unbiasedExp}) × (1 + ${decoded.mantBitsRaw.toString(10)} / 2^${spec.mantBits})`;
  }, [decoded, spec.bias, spec.expBits, spec.mantBits]);

  const nextDownDecoded = React.useMemo(
    () => (decoded.nextDownBits !== null ? decodeFloatBits(formatId, decoded.nextDownBits) : null),
    [formatId, decoded.nextDownBits],
  );
  const nextUpDecoded = React.useMemo(
    () => (decoded.nextUpBits !== null ? decodeFloatBits(formatId, decoded.nextUpBits) : null),
    [formatId, decoded.nextUpBits],
  );

  return (
    <div className={styles.stack}>
      {/* Format selector */}
      <section className={styles.card} aria-label={t('nf.float.formatLabel')}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>{t('nf.float.formatLabel')}</h2>
            <p className={styles.cardSub}>
              {spec.name} · {spec.standard} · {t('nf.float.bias')} = {spec.bias}
            </p>
          </div>
        </div>

        <div className={styles.formatGrid} role="radiogroup" aria-label={t('nf.float.formatLabel')}>
          {FLOAT_FORMAT_ORDER.map((id) => {
            const f = FLOAT_FORMATS[id];
            const active = id === formatId;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                className={[styles.formatBtn, active ? styles.formatBtnActive : ''].filter(Boolean).join(' ')}
                onClick={() => handleFormatChange(id)}
              >
                <span className={styles.formatBtnName}>{f.shortLabel}</span>
                <span className={styles.formatBtnMeta}>
                  {f.totalBits}b · 1 / {f.expBits} / {f.mantBits}
                </span>
              </button>
            );
          })}
        </div>

        {!spec.hasInfinity && <div className={styles.alertInfo}>{t('nf.float.e4m3NoInf')}</div>}
      </section>

      {/* Value & bit inputs */}
      <section className={styles.card} aria-label={t('nf.float.decimalInput')}>
        <div className={styles.inputGrid}>
          <div className={styles.field}>
            <label htmlFor="nf-float-dec" className={styles.fieldLabel}>
              <span>{t('nf.float.decimalInput')}</span>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('exact', decoded.exactDecimal)}
              >
                {copiedKey === 'exact' ? t('nf.float.copied') : t('nf.float.copy')}
              </button>
            </label>
            <input
              id="nf-float-dec"
              type="text"
              className={[styles.monoInput, inputError ? styles.monoInputError : ''].filter(Boolean).join(' ')}
              value={decText}
              onChange={(e) => handleDecimalChange(e.target.value)}
              placeholder={t('nf.float.decimalPlaceholder')}
              spellCheck={false}
              autoComplete="off"
              data-testid="float-decimal-input"
            />
            {inputError && <span className={styles.fieldError}>{inputError}</span>}
          </div>

          <div className={styles.field}>
            <label htmlFor="nf-float-hex" className={styles.fieldLabel}>
              <span>{t('nf.float.hexInput')}</span>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('hex', `0x${decoded.hex}`)}
              >
                {copiedKey === 'hex' ? t('nf.float.copied') : `0x${decoded.hex}`}
              </button>
            </label>
            <input
              id="nf-float-hex"
              type="text"
              className={[styles.monoInput, hexError ? styles.monoInputError : ''].filter(Boolean).join(' ')}
              value={hexText}
              onChange={(e) => handleHexChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              data-testid="float-hex-input"
            />
            {hexError && <span className={styles.fieldError}>{hexError}</span>}
          </div>
        </div>

        {!quickMode && (
          <div className={styles.field}>
            <label htmlFor="nf-float-bin" className={styles.fieldLabel}>
              <span>{t('nf.float.binInput')} ({spec.totalBits} bits)</span>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('bin', decoded.binary)}
              >
                {copiedKey === 'bin' ? t('nf.float.copied') : t('nf.float.copy')}
              </button>
            </label>
            <input
              id="nf-float-bin"
              type="text"
              className={[styles.monoInput, binError ? styles.monoInputError : ''].filter(Boolean).join(' ')}
              value={binText}
              onChange={(e) => handleBinChange(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            {binError && <span className={styles.fieldError}>{binError}</span>}
          </div>
        )}

        <div className={styles.inlineRow} role="group" aria-label={t('nf.float.specials')}>
          <span className={styles.fieldLabel}>{t('nf.float.specials')}:</span>
          <button type="button" className={styles.buttonSmall} onClick={() => handleDecimalChange('0.1')}>0.1</button>
          <button type="button" className={styles.buttonSmall} onClick={() => handleDecimalChange('pi')}>π</button>
          <button type="button" className={styles.buttonSmall} onClick={() => handleSpecial('zero')}>+0</button>
          <button type="button" className={styles.buttonSmall} onClick={() => handleSpecial('negZero')}>−0</button>
          <button type="button" className={styles.buttonSmall} onClick={() => handleSpecial('one')}>1.0</button>
          <button type="button" className={styles.buttonSmall} title={t('nf.float.quick.minSubTitle')} onClick={() => handleSpecial('minSubnormal')}>{t('nf.float.quick.minSub')}</button>
          <button type="button" className={styles.buttonSmall} title={t('nf.float.quick.minNormTitle')} onClick={() => handleSpecial('minNormal')}>{t('nf.float.quick.minNorm')}</button>
          <button type="button" className={styles.buttonSmall} title={t('nf.float.quick.maxFiniteTitle')} onClick={() => handleSpecial('maxFinite')}>{t('nf.float.quick.maxFinite')}</button>
          {spec.hasInfinity && (
            <>
              <button type="button" className={styles.buttonSmall} onClick={() => handleSpecial('posInf')}>+Inf</button>
              <button type="button" className={styles.buttonSmall} onClick={() => handleSpecial('negInf')}>−Inf</button>
            </>
          )}
          <button type="button" className={styles.buttonSmall} onClick={() => handleSpecial('qNaN')}>qNaN</button>
        </div>

        {overflowed && <div className={styles.alertWarn}>{t('nf.float.overflowNote')}</div>}
        {underflowed && <div className={styles.alertWarn}>{t('nf.float.underflowNote')}</div>}
      </section>

      {/* Interactive bit layout */}
      <section className={styles.card} aria-label={t('nf.float.bitStripTitle')}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>{t('nf.float.bitStripTitle')}</h2>
            <div className={styles.bitLegendRow} style={{ marginTop: 6 }}>
              <span className={styles.legendItem}>
                <span className={`${styles.legendSwatch} ${styles.swatchSign}`} />
                {t('nf.float.sign')} (1b): {decoded.sign === 1 ? '−' : '+'}
              </span>
              <span className={styles.legendItem}>
                <span className={`${styles.legendSwatch} ${styles.swatchExp}`} />
                {t('nf.float.exponent')} ({spec.expBits}b): {decoded.expBitsRaw.toString(10)}
                {decoded.unbiasedExp !== null ? ` (${t('nf.float.unbiased')} ${decoded.unbiasedExp})` : ''}
              </span>
              <span className={styles.legendItem}>
                <span className={`${styles.legendSwatch} ${styles.swatchMant}`} />
                {t('nf.float.mantissa')} ({spec.mantBits}b): 0x{decoded.mantBitsRaw.toString(16).toUpperCase()}
              </span>
            </div>
          </div>

          <div className={styles.inlineRow}>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => handleBitToggle(spec.totalBits - 1)}
              data-testid="float-flip-sign"
            >
              {t('nf.float.flipSign')}
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              disabled={decoded.nextDownBits === null}
              onClick={() => decoded.nextDownBits !== null && applyDecodedState(formatId, decoded.nextDownBits)}
            >
              {t('nf.float.stepDown')}
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              disabled={decoded.nextUpBits === null}
              onClick={() => decoded.nextUpBits !== null && applyDecodedState(formatId, decoded.nextUpBits)}
            >
              {t('nf.float.stepUp')}
            </button>
            <button
              type="button"
              className={styles.buttonSmall}
              onClick={() => handleSpecial('zero')}
            >
              {t('nf.float.zero')}
            </button>
          </div>
        </div>

        <div className={styles.bitStripWrap} data-testid="float-bit-strip">
          {/* Sign group */}
          <div className={styles.bitGroup}>
            <div className={`${styles.bitGroupHeader} ${styles.bitGroupHeaderSign}`}>
              <span>{t('nf.float.sign')}</span>
              <span className={styles.bitGroupMeta}>b{spec.totalBits - 1}</span>
            </div>
            <div className={styles.bitCells}>
              <div className={styles.bitCellCol}>
                <button
                  type="button"
                  aria-pressed={decoded.sign === 1}
                  aria-label={`Sign bit ${spec.totalBits - 1}, currently ${decoded.sign}`}
                  className={[
                    styles.bitBtn,
                    styles.bitBtnSign,
                    decoded.sign === 1 ? styles.bitBtnSignOn : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => handleBitToggle(spec.totalBits - 1)}
                >
                  {decoded.sign}
                </button>
                <span className={styles.bitIdx}>{spec.totalBits - 1}</span>
              </div>
            </div>
          </div>

          {/* Exponent group */}
          <div className={styles.bitGroup}>
            <div className={`${styles.bitGroupHeader} ${styles.bitGroupHeaderExp}`}>
              <span>{t('nf.float.exponent')} ({spec.expBits})</span>
              <span className={styles.bitGroupMeta}>
                {t('nf.float.raw')} {decoded.expBitsRaw.toString(10)}
              </span>
            </div>
            <div className={styles.bitCells}>
              {decoded.binaryGrouped.exponent.split('').map((ch, idx) => {
                const bitIdx = expStartIdx - idx;
                const isOn = ch === '1';
                const showIdx = idx === 0 || idx === spec.expBits - 1 || bitIdx % 4 === 0;
                return (
                  <div
                    key={bitIdx}
                    className={[
                      styles.bitCellCol,
                      bitIdx % 4 === 0 && idx < spec.expBits - 1 ? styles.bitNibbleGap : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <button
                      type="button"
                      aria-pressed={isOn}
                      aria-label={`Exponent bit ${bitIdx}, currently ${ch}`}
                      className={[styles.bitBtn, styles.bitBtnExp, isOn ? styles.bitBtnExpOn : '']
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => handleBitToggle(bitIdx)}
                    >
                      {ch}
                    </button>
                    <span className={styles.bitIdx}>{showIdx ? bitIdx : ''}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mantissa group */}
          <div className={styles.bitGroup}>
            <div className={`${styles.bitGroupHeader} ${styles.bitGroupHeaderMant}`}>
              <span>{t('nf.float.mantissa')} ({spec.mantBits})</span>
              <span className={styles.bitGroupMeta}>
                0x{decoded.mantBitsRaw.toString(16).toUpperCase()}
              </span>
            </div>
            <div className={styles.bitCells}>
              {decoded.binaryGrouped.mantissa.split('').map((ch, idx) => {
                const bitIdx = mantStartIdx - idx;
                const isOn = ch === '1';
                const showIdx = idx === 0 || idx === spec.mantBits - 1 || bitIdx % 4 === 0;
                return (
                  <div
                    key={bitIdx}
                    className={[
                      styles.bitCellCol,
                      bitIdx % 4 === 0 && bitIdx > 0 ? styles.bitNibbleGap : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <button
                      type="button"
                      aria-pressed={isOn}
                      aria-label={`Mantissa bit ${bitIdx}, currently ${ch}`}
                      className={[styles.bitBtn, styles.bitBtnMant, isOn ? styles.bitBtnMantOn : '']
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => handleBitToggle(bitIdx)}
                    >
                      {ch}
                    </button>
                    <span className={styles.bitIdx}>{showIdx ? bitIdx : ''}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Hero exact decimal & formula */}
        <div className={styles.heroValueBox}>
          <div className={styles.heroTopRow}>
            <span className={styles.heroLabel}>{t('nf.float.exactDecimal')}</span>
            <span className={styles.categoryTag} data-testid="float-category">
              {categoryLabel}
            </span>
          </div>
          <div className={styles.heroNumber} data-testid="float-exact-decimal">
            {decoded.exactDecimal}
          </div>
          <div className={styles.formulaLine}>{formulaString}</div>
        </div>

        {/* Metrics grid */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>{t('nf.float.quantError')}</span>
            <span className={styles.metricVal}>
              {quantError === null
                ? '—'
                : quantError === '0'
                  ? t('nf.float.exactZeroErr')
                  : quantError}
            </span>
            {relError && <span className={styles.metricSub}>{t('nf.float.relError')}: {relError}</span>}
          </div>

          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>{t('nf.float.ulp')}</span>
            <span className={styles.metricVal}>{decoded.ulpShort ?? '—'}</span>
            {decoded.ulpExact && decoded.ulpExact !== decoded.ulpShort && (
              <span className={styles.metricSub}>{decoded.ulpExact}</span>
            )}
          </div>

          {!quickMode && (
            <>
              <div className={styles.metricBox}>
                <span className={styles.metricLabel}>{t('nf.float.bytesBE')}</span>
                <div className={styles.byteChips}>
                  {decoded.bytesBE.map((b, i) => (
                    <span key={i} className={styles.byteChip}>{b}</span>
                  ))}
                </div>
              </div>

              <div className={styles.metricBox}>
                <span className={styles.metricLabel}>{t('nf.float.bytesLE')}</span>
                <div className={styles.byteChips}>
                  {decoded.bytesLE.map((b, i) => (
                    <span key={i} className={styles.byteChip}>{b}</span>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Adjacent neighbors & code snippets in standard/teaching mode */}
        {!quickMode && (nextDownDecoded || nextUpDecoded) && (
          <div className={styles.inputGrid}>
            <div className={styles.metricBox}>
              <div className={styles.heroTopRow}>
                <span className={styles.metricLabel}>{t('nf.float.nextDown')}</span>
                {nextDownDecoded && (
                  <button
                    type="button"
                    className={styles.buttonSmall}
                    onClick={() => applyDecodedState(formatId, nextDownDecoded.bits)}
                  >
                    0x{nextDownDecoded.hex}
                  </button>
                )}
              </div>
              <span className={styles.metricVal}>{nextDownDecoded?.shortDecimal ?? '—'}</span>
            </div>

            <div className={styles.metricBox}>
              <div className={styles.heroTopRow}>
                <span className={styles.metricLabel}>{t('nf.float.nextUp')}</span>
                {nextUpDecoded && (
                  <button
                    type="button"
                    className={styles.buttonSmall}
                    onClick={() => applyDecodedState(formatId, nextUpDecoded.bits)}
                  >
                    0x{nextUpDecoded.hex}
                  </button>
                )}
              </div>
              <span className={styles.metricVal}>{nextUpDecoded?.shortDecimal ?? '—'}</span>
            </div>
          </div>
        )}
      </section>

      {!quickMode && (
        <section className={styles.card} aria-label={t('nf.float.snippetsTitle')}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>{t('nf.float.snippetsTitle')}</h2>
            <div className={styles.inlineRow}>
              <div className={styles.segmented} role="group" aria-label={t('nf.float.snippetsTitle')}>
                {(['c', 'rust', 'python'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    className={[styles.segBtn, snippetLang === lang ? styles.segBtnActive : '']
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => setSnippetLang(lang)}
                  >
                    {lang === 'c' ? 'C' : lang === 'rust' ? 'Rust' : 'Python'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={styles.buttonSmall}
                onClick={() => handleCopy('snippet', snippets[snippetLang])}
              >
                {copiedKey === 'snippet' ? t('nf.float.copied') : t('nf.float.copy')}
              </button>
            </div>
          </div>
          <pre className={styles.codeBox}>
            <code>{snippets[snippetLang]}</code>
          </pre>
        </section>
      )}
    </div>
  );
}
