// X2b-1b: the picker's file names, apart from ./open (the readers' dispatcher), so the page's file inputs need not load
// it: ./open is fetched with `await import` on the first file, paste or kept file read (B-JS).

/** The file names the picker offers: every format the plotter's readers read (the content decides, not the name). */
export const OPEN_ACCEPT =
  '.csv,.tsv,.txt,.dat,.raw,.log,.npy,.npz,.wav,.json,.bxm,.bin,.fxm,.flt,.tiq,.siq,.siqh,.siqd,.r3f,.r3h,.r3a,.wfm,.isf,.trc,.mat,.h5,.hdf5,.tdms,.parquet,.s1p,.s2p,.s3p,.s4p,.ts';
