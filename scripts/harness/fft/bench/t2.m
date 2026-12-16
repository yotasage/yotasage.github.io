function t2(file, out)
% T2 (research.md §6): a 10 M-sample noise capture (WAV): the noise density in nV/√Hz by Welch, the integrated noise
% from 10 Hz to 100 kHz, and the frequency and level of the largest spur.
% Run: matlab -batch "cd('<bench>'); t2('<file.wav>', '<out dir>')". Lines marked "% bench" are not counted.
T1 = tic; % bench
[x, fs] = audioread(file);
[p, f] = pwelch(x, hann(2^18, 'periodic'), 2^17, 2^18, fs);   % Hann, 50 % overlap, 3.8 Hz bins
df = f(2) - f(1);
band = f >= 10 & f <= 100e3;
asd = sqrt(mean(p(band)));                             % white: the mean density over the band
vint = sqrt(sum(p(band)) * df);
[~, k] = max(p(2:end)); k = k + 1;                     % the largest spur
vspur = sqrt(sum(p(k-3:k+3)) * df);                    % its bins (Hann: ±2 bins) summed, V rms
fprintf('%.1f nV/rtHz, %.2f uV rms in 10 Hz-100 kHz, spur %.1f Hz at %.2f dBV\n', asd*1e9, vint*1e6, f(k), 20*log10(vspur));
fprintf('BENCH {"asd": %.9g, "vint": %.9g, "spur_hz": %.6f, "spur_dbv": %.6f, "work_s": %.6f, "version": "%s"}\n', asd, vint, f(k), 20*log10(vspur), toc(T1), version); % bench
end
