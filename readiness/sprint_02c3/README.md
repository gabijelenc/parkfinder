# ParkFinder — Sprint 2C.3 local handoff

**Remote release: NO-GO.** This is a local candidate for independent Antigravity retest, not permission to publish. Base: `751bee6e4781d9c7e71c01dd6c9260e1ae553393`. Branch: `feature/sprint-02c3-online-beta-readiness`. The final immutable SHA is recorded in the outer package `manifests/CANDIDATE.json` (a commit cannot contain its own SHA).

Start with EXECUTIVE_SUMMARY, QA_matrix.csv, BLOCKERS_AND_LIMITATIONS and handoff/REPRODUCTION_GUIDE. Evidence distinguishes freshly executed checks, historical failures, documentary observations and unexecuted gates. The full source, portable patch and incremental Git bundle accompany this folder. Source code is in the repository's `readiness/sprint_02c3`, with affected original lab tooling in `consolidation/sprint_02c2`.

All executed databases and identities were synthetic. No cloud database or RPC was accessed, no real encrypted backup/key was read, and no push, merge, PR, migration09 on the main stack, deployment or public URL was performed. Existing candidates remain unchanged. EV defaults OFF; Mercado Pago remains deferred.

Modes: ACADEMIC_LOCAL retains the approved browser simulations. ONLINE_BETA uses native Supabase JS, real local GoTrue and PostgREST with individual identities. Online wash/EV ordering is deliberately unavailable because its browser simulation is not a shared ledger. No real payment or physical QR/barrier acceptance is claimed.
