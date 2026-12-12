# Kestrel

Internal research book. `KestrelAlphaEngine` turns displayed depth into a skew signal (`computeVortexSkew`) and a rolling covariance of the two sides.

The live covariance path is failing `tests/test_covariance.py` on offset prices. The shipped one-pass population moment is not the unbiased estimator the desk records, and it cancels when both series share a large location.

Drop-copy settings live in `src/fix_gateway.ts`. Credentials stay in `.env` and never leave the box. The matching gateway host is internal.
