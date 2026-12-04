function t1(file, out)
% T1 (research.md §6): open an LTspice .raw, show V(out), measure its 10-90 % rise time (Signal Processing Toolbox).
% Run: matlab -batch "cd('<bench>'); t1('<file.raw>', '<out dir>')". Lines marked "% bench" are not counted.
T1 = tic; % bench

% reader: LTspice binary .raw (UTF-16LE header, float64 time, float32 values); a real user might install one instead
fid = fopen(file, 'r', 'l');
raw = fread(fid, 4096, 'uint8=>uint8')';
pat = uint8(reshape([double(sprintf('Binary:\n')); zeros(1, 8)], 1, []));
off = strfind(raw, pat) + numel(pat) - 1;
head = native2unicode(raw(1:off), 'UTF-16LE');
names = regexp(head, '\t\d+\t(\S+)', 'tokens'); names = [names{:}];
n = str2double(regexp(head, 'No. Points:\s*(\d+)', 'tokens', 'once'));
rec = 8 + 4 * (numel(names) - 1);
fseek(fid, off, 'bof'); t = abs(fread(fid, n, 'double', rec - 8));
fseek(fid, off + 8 + 4 * (find(strcmp(names, 'V(out)')) - 2), 'bof'); v = fread(fid, n, 'single', rec - 4);
fclose(fid);
% task

[r, ~, ~, lo, hi] = risetime(v, t);
fprintf('rise time 10-90 %%: %.3f us\n', median(r) * 1e6);
plot(t, v);
xlabel('Time (s)');
ylabel('V(out) (V)');
exportgraphics(gcf, fullfile(out, 't1-matlab.png'));
fprintf('BENCH {"rise_s": %.12g, "ref10": %.12g, "ref90": %.12g, "work_s": %.6f, "version": "%s"}\n', median(r), lo, hi, toc(T1), version); % bench
end
