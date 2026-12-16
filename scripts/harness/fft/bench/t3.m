function t3(file, out)
% T3 (research.md §6): a 1.25 GS/s capture of a 50 kHz tone (WAV): find a coherent setup by hand (f0 from thd's
% fundamental, M cycles in N samples with gcd(M, N) = 1), measure its SNR, and compare with a non-coherent 2^20-sample
% record. MATLAB's snr uses a Kaiser window (β = 38) on both. No decimation, as the tool today.
% Run: matlab -batch "cd('<bench>'); t3('<file.wav>', '<out dir>')". Lines marked "% bench" are not counted.
T1 = tic; % bench
[x, fs] = audioread(file);
[~, ~, hf] = thd(x, fs);                               % hf(1): the fundamental's frequency
f0 = hf(1);
M = floor(2^20 * f0 / fs);                             % most cycles in at most 2^20 samples
while gcd(M, round(M * fs / f0)) ~= 1, M = M - 1; end
N = round(M * fs / f0);
snr_coh = snr(x(1:N), fs);
snr_nc = snr(x(1:2^20), fs);
fprintf('f0 %.2f Hz; coherent M = %d, N = %d: SNR %.2f dB; non-coherent N = 2^20: SNR %.2f dB\n', f0, M, N, snr_coh, snr_nc);
fprintf('BENCH {"f0": %.6f, "m": %d, "n": %d, "snr_coh": %.6f, "snr_nc": %.6f, "work_s": %.6f, "version": "%s"}\n', f0, M, N, snr_coh, snr_nc, toc(T1), version); % bench
end
