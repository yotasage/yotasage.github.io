function t2(file, out)
% T2 (research.md §6): from a CSV with two channels, a figure for an IEEE single column (3.5 in, 8 pt text, both axes
% labelled with units) as PDF. Run: matlab -batch "cd('<bench>'); t2('<file.csv>', '<out dir>')".
T1 = tic; % bench
T = readtable(file, 'VariableNamingRule', 'preserve');
f = figure('Units', 'inches', 'Position', [1 1 3.5 2.4]);
plot(T{:, 1}, T{:, 2:3});
ax = gca;
ax.FontSize = 8;
ax.LabelFontSizeMultiplier = 1; % labels are 1.1 x the axes font otherwise
xlabel('Time (ms)');
ylabel('Voltage (V)');
legend('v_in', 'v_out', 'Interpreter', 'none', 'FontSize', 8); % a legend is 0.9 x the axes font otherwise
f.PaperUnits = 'inches';
f.PaperSize = [3.5 2.4];
f.PaperPosition = [0 0 3.5 2.4];
print(f, fullfile(out, 't2-matlab.pdf'), '-dpdf', '-vector');
fprintf('BENCH {"pdf": "%s", "work_s": %.6f}\n', strrep(fullfile(out, 't2-matlab.pdf'), '\', '/'), toc(T1)); % bench
end
