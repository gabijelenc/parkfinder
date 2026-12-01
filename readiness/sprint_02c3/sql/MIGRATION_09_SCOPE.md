# Migration 09 scope boundary

The ONLINE_BETA candidate and its representative native lab remain pre-09. Migration 09 is not included in the native bootstrap and no hosted execution is permitted.

The approved legacy academic beta `29091b5` previously used 09. Its existing DEF regression expects an approved simulated payment to become `refunded`; the observed pre-09 cancellation deliberately leaves that payment approved. The initial academic pre-09 retest therefore records a contract mismatch, not a reason to rewrite expected financial history or silently install 09 in the online candidate.

A separate, disposable **ACADEMIC_LOCAL compatibility scenario** (`pf-s02c3-academic-09`, loopback 3333) explicitly exercises the previously approved 09 file, unchanged and hash-verified, to revalidate the retained academic frontend/bridge under its accepted historical contract. This is a local regression scenario authorized by the local testing scope, not the online release baseline, not a new cloud migration and not approval to promote 09. No real payment or Mercado Pago is used. Ordinary S03 academic initialization also skips 09 unless the owner explicitly selects this separate scenario.

Future incorporation of 09 into ONLINE_BETA requires an explicit release-scope decision, its financial-specific regression and real recovery gate. Source/base candidates, original failed expectations and pre-09 results are preserved.
