function inl_matlab(fa, fb)
% INL and DNL of an HMC8012 DAC staircase log, written as a quick engineer's script (L15 benchmark).
% matlab -batch "inl_matlab('A0.CSV','B0.CSV')"   (two files: also the differential A - B, B mirrored onto A's codes)
t = tic;
a = levels(fa); report('A', a);
if nargin > 1
    b = levels(fb); report('B', b);
    if numel(a) == numel(b), report('A-B', a - flipud(b)); end   % A at code k while B is at code N-1-k
end
fprintf('# work %.3f s\n', toc(t));
end

function lv = levels(f)
fid = fopen(f);
c = textscan(fid, '%f%s%s', 'Delimiter', ';', 'HeaderLines', 21);
fclose(fid);
v = c{1}(cellfun(@isempty, strtrim(c{2})));        % drop Overrange / Clipped readings
e = [0; find(abs(diff(v)) > 0.02); numel(v)];      % a first difference above 20 mV is a step
m = []; n = [];
for i = 1:numel(e) - 1
    s = v(e(i) + 2 : e(i + 1) - 1);                 % first and last reading may span the edge
    if numel(s) >= 5, m(end + 1, 1) = mean(s); n(end + 1, 1) = numel(s); end %#ok<AGROW>
end
[m, o] = sort(m); n = n(o);
code = cumsum([1; diff(m) > 0.02]);                 % visit means 20 mV apart are different codes
lv = accumarray(code, m .* n) ./ accumarray(code, n);
end

function report(name, lv)
N = numel(lv);
lsb = (lv(end) - lv(1)) / (N - 1);                  % terminal (end-point) line
inl = (lv - lv(1)) / lsb - (0:N - 1)';
dnl = [NaN; diff(lv) / lsb - 1];
[~, k] = max(abs(dnl)); [~, j] = max(abs(inl));
fprintf('== %s\n%d codes, LSB %.4f mV\n', name, N, lsb * 1e3);
fprintf('max |DNL| %+.4f LSB at code %d (step %d -> %d)\n', dnl(k), k - 1, k - 2, k - 1);
fprintf('max |INL| %+.4f LSB at code %d\n', inl(j), j - 1);
fprintf('code INL DNL\n');
fprintf('%d %.6f %.6f\n', [(0:N - 1); inl'; dnl']);
end
