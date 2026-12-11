function t1(file, out)
% T1 (research.md §6): a 16-bit ADC capture (one column of codes, 10 MS/s): SNR, SINAD, ENOB, SFDR and THD (H2-H6), and
% a spectrum for an IEEE single column (3.5 in, 8 pt) with the harmonics marked, as PDF.
% Run: matlab -batch "cd('<bench>'); t1('<file.csv>', '<out dir>')". Lines marked "% bench" are not counted.
T1 = tic; % bench
fs = 10e6; FS = 65536;                                 % sample rate, full scale (codes p-p)
x = readmatrix(file);
r_snr = snr(x, fs, 6);                                 % Kaiser 38; DC, the tone and H2-H6 left out
r_sinad = sinad(x, fs);
[r_thd, hp, hf] = thd(x, fs, 6);                       % H2-H6; hp(1) is the tone's power in dB
r_sfdr = sfdr(x, fs);
enob = (r_sinad - 1.76 + 20*log10(FS / (2*sqrt(2*10^(hp(1)/10))))) / 6.02;
fprintf('SNR %.2f dB, SINAD %.2f dB, ENOB %.2f, SFDR %.2f dBc, THD %.2f dBc\n', r_snr, r_sinad, enob, r_sfdr, r_thd);
[p, f] = periodogram(x, kaiser(numel(x), 38), [], fs, 'power');
fig = figure('Units', 'inches', 'Position', [1 1 3.5 2.4]);
plot(f/1e3, 10*log10(p / (FS/2)^2 * 2), 'LineWidth', 0.5); hold on
text(hf(2:end)/1e3, hp(2:end) - 10*log10((FS/2)^2/2) + 4, compose('H%d', 2:6), 'HorizontalAlignment', 'center', 'FontSize', 8);
xlabel('Frequency (kHz)'); ylabel('Power (dBFS)'); ylim([-160 5]);
ax = gca; ax.FontSize = 8; ax.LabelFontSizeMultiplier = 1;
fig.PaperUnits = 'inches'; fig.PaperSize = [3.5 2.4]; fig.PaperPosition = [0 0 3.5 2.4];
print(fig, fullfile(out, 't1-matlab.pdf'), '-dpdf', '-vector');
fprintf('BENCH {"snr": %.6f, "sinad": %.6f, "enob": %.6f, "sfdr": %.6f, "thd": %.6f, "pdf": "%s", "work_s": %.6f, "version": "%s"}\n', r_snr, r_sinad, enob, r_sfdr, r_thd, strrep(fullfile(out, 't1-matlab.pdf'), '\', '/'), toc(T1), version); % bench
end
