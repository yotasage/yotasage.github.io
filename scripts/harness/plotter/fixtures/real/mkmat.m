function mkmat(outdir)
% MAT files for the plotter harness: v5 uncompressed (-v6), v5 compressed (-v7), HDF5 (-v7.3).
t = (0:999)' * 1e-6;
v = sin(2 * pi * 1e3 * t);
vs = single(v);
s.t = t; s.v = v; s.name = 'rc'; s.fs = 1e6;
save(fullfile(outdir, 'matlab_v6.mat'), 't', 'v', 'vs', 's', '-v6');
save(fullfile(outdir, 'matlab_v7.mat'), 't', 'v', 'vs', 's', '-v7');
save(fullfile(outdir, 'matlab_v73.mat'), 't', 'v', 'vs', 's', '-v7.3');
end
