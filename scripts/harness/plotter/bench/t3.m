function t3(fileA, fileB, out)
% T3 (research.md §6): compare two captures of the same signal: align them on the rising edge, show the difference.
% Run: matlab -batch "cd('<bench>'); t3('<a.csv>', '<b.csv>', '<out dir>')". Lines marked "% bench" are not counted.
T1 = tic; % bench
A = readmatrix(fileA);
B = readmatrix(fileB);
dt = edge(B(:, 1), B(:, 2)) - edge(A(:, 1), A(:, 2));
fprintf('B is %.2f ns later than A\n', dt * 1e9);
bAligned = interp1(B(:, 1) - dt, B(:, 2), A(:, 1));
tiledlayout(2, 1);
nexttile; plot(A(:, 1) * 1e6, A(:, 2), A(:, 1) * 1e6, bAligned);
ylabel('v (V)'); legend('A', 'B, aligned');
nexttile; plot(A(:, 1) * 1e6, bAligned - A(:, 2));
ylabel('B - A (V)'); xlabel('Time (\mus)');
exportgraphics(gcf, fullfile(out, 't3-matlab.png'));
d = bAligned - A(:, 2); % bench
fprintf('BENCH {"offset_s": %.12g, "diff_rms": %.6g, "work_s": %.6f}\n', dt, sqrt(mean(d(~isnan(d)) .^ 2)), toc(T1)); % bench
end

function te = edge(t, v) % time of the first rising crossing of the 50 % level, interpolated
level = (median(v(1:200)) + median(v(end-199:end))) / 2;
i = find(v(1:end-1) < level & v(2:end) >= level, 1);
te = t(i) + (level - v(i)) * (t(i+1) - t(i)) / (v(i+1) - v(i));
end
