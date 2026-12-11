% MATLAB's numbers for A-MATLAB (docs/fft/accuracy.md 4): snr, sinad, thd and sfdr (Signal Processing Toolbox, their
% defaults: a modified periodogram with a Kaiser window of beta 38; snr and thd with 6 harmonics counting the
% fundamental) on the single-tone fixtures, also with 'aliased' (harmonics past Nyquist folded, as the tool does), and
% toi on the two-tone fixture. Reads fixtures/out/ (generate.mjs) and
% writes ref/matlab.json. A script without functions, so refs.mjs runs it with eval(fileread(...)) (its name is not
% a MATLAB identifier):
%   matlab -batch "FFT_HARNESS='<this folder>'; eval(fileread(fullfile(FFT_HARNESS,'ref-matlab.m')))"
if ~exist('FFT_HARNESS', 'var'), FFT_HARNESS = pwd; end
outDir = fullfile(FFT_HARNESS, 'fixtures', 'out');
index = jsondecode(fileread(fullfile(outDir, 'index.json')));
families = {'tone-coh', 'tone-nc', 'tone-harm', 'tone-overlap', 'two-tone', 'adc-codes'};
entries = {};
for i = 1:numel(index.fixtures)
  name = index.fixtures{i};
  meta = jsondecode(fileread(fullfile(outDir, [name '.json'])));
  if ~any(strcmp(meta.family, families)), continue; end
  fid = fopen(fullfile(outDir, meta.files.samples), 'r', 'ieee-le');
  x = fread(fid, Inf, 'double');
  fclose(fid);
  e = struct('name', name);
  if strcmp(meta.family, 'two-tone')
    e.toi = toi(x, meta.fs);
  else
    e.snr = snr(x, meta.fs, 6);
    e.sinad = sinad(x, meta.fs);
    e.thd = thd(x, meta.fs, 6);
    e.snrAliased = snr(x, meta.fs, 6, 'aliased');
    e.thdAliased = thd(x, meta.fs, 6, 'aliased');
    e.sfdr = sfdr(x, meta.fs);
  end
  entries{end + 1} = e; %#ok<SAGROW>
  fprintf('%s done\n', name);
end
v = ver('signal');
made = struct('matlab', version, 'signal', v.Version);
fid = fopen(fullfile(FFT_HARNESS, 'ref', 'matlab.json'), 'w');
fprintf(fid, '%s\n', jsonencode(struct('made', made, 'fixtures', {entries})));
fclose(fid);
fprintf('ref/matlab.json: %d fixtures\n', numel(entries));
