function mkmat73(outdir)
% MAT files for the plotter harness's HDF5 check (N1c-1): the same variables saved with -v7 and with -v7.3, so the
% reading of v7.3 (HDF5) can be compared with the reading of v7, itself checked against scipy (check-mat5.mjs).
n = 500;
k = (0:n-1)';
t = k * 1e-5;
d = sin(2*pi*1e3*t) * 3 + 1/3;
d_unit = 'mV';
i8 = int8(mod(k, 256) - 128);
u16 = uint16(mod(k * 40503, 65536));
i32 = int32((k - 250) * 1e6);
i64 = -int64(2)^60 + int64(k) * int64(1e12);
u64 = uint64(2)^63 + uint64(k);
sg = single(cos(k / 5) * 12.5);
z = complex(d, -d / 2);
zs = single(z);
lg = mod(k, 7) < 3;
M = [d, 2 * d, -d];
W = [d'; 3 * d'];
label = 'scope run';
chm = ['ab'; 'cd'];
s.v = d; s.unit = 'V'; s.gain = 3;
sa(1).ch = d; sa(2).ch = -d;
c = {d, 2 * d, 'txt'};
nest.inner.deep.x = d;
sp = sparse([1 0; 0 2]);
fh = @sin;
st = "a string";
tb = table((1:3)');
e = [];
fs = 1e5;
vars = {'t', 'd', 'd_unit', 'i8', 'u16', 'i32', 'i64', 'u64', 'sg', 'z', 'zs', 'lg', 'M', 'W', 'label', 'chm', 's', 'sa', 'c', 'nest', 'sp', 'fh', 'st', 'tb', 'e', 'fs'};
save(fullfile(outdir, 'rich_v7.mat'), vars{:}, '-v7');
save(fullfile(outdir, 'rich_v73.mat'), vars{:}, '-v7.3');
end
