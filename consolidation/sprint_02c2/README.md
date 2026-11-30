# ParkFinder Sprint 2C.2 — Synthetic Data Consolidation

Local-only engineering/QA candidate based on academic CABA beta `29091b5`. Original data commit `b91e1d0` and fallback `62c1c2d` preserved. This directory adds isolated import/provisioning/validation tooling and evidence; no application functionality is replaced.

Start with EXECUTIVE_SUMMARY.md, SCHEMA_COMPATIBILITY_REPORT.md, QA_matrix.csv and handoff/REPRODUCTION_GUIDE.md. Read DECISION_LOG.md for all failed iterations and their measured reconciliation. Do not treat historical acceptance as a new test run.

The private transfer ZIP includes source.zip, source-SHA256SUMS.txt, the portable patch against the full base commit, original verified source archives, original logs, exact inserted-record manifest, canonical baseline fingerprints, schema/ACL/function inventory and independent-QA instructions. The outer release manifest supplies the exact final local SHA and hashes. Source evidence uses a self-reference placeholder before freeze; the external frozen package stamps the exact SHA without rewriting Git history.

Local catalog and occupancy validation do not authorize hosted execution. Exact cloud fingerprint parity, operator operation, real recovery, independent acceptance and human window authorization are outstanding. **Remote release: NO-GO.** EV OFF; Mercado Pago deferred. No push, merge, PR changes, deployment or cloud database modification.
