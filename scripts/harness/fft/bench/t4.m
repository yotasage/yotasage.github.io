function t4(before, after, out)
% T4 (research.md §6): two captures (before and after a change, CSV time,v): their spectra overlaid with the same
% setup and the difference in the largest spur's level (sfdr: the tone over the largest spur, harmonics included).
% Run: matlab -batch "cd('<bench>'); t4('<before.csv>', '<after.csv>', '<out dir>')". Lines marked "% bench" are not counted.
T1 = tic; % bench
a = readmatrix(before); b = readmatrix(after);
fs = 1 / (a(2,1) - a(1,1));
[ra, ~, sfa] = sfdr(a(:,2), fs);                      % tone over the largest spur (dB), its frequency
rb = sfdr(b(:,2), fs);
la = -ra; lb = -rb;                                    % the spur in dBc
fprintf('spur at %.1f Hz: %.2f dBc before, %.2f dBc after, difference %.2f dB\n', sfa, la, lb, la - lb);
periodogram([a(:,2) b(:,2)], kaiser(size(a,1), 38), [], fs, 'power');
legend('before', 'after');
saveas(gcf, fullfile(out, 't4-matlab.png'));
fprintf('BENCH {"before": %.6f, "after": %.6f, "delta": %.6f, "spur_hz": %.6f, "work_s": %.6f, "version": "%s"}\n', la, lb, la - lb, sfa, toc(T1), version); % bench
end
