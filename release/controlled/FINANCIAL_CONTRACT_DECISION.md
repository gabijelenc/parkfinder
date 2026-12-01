# Financial contract decision — Product Owner approval pending

**Recommendation: use post09 semantics for the hosted academic beta, after explicit PO approval, effective-target rehearsal and release-window authorization.** Keep the accepted main/local baseline pre09 until that decision. No automatic09 application or historical repair is introduced by this candidate.

| Topic | Accepted principal pre09 | Reviewed post09 |
|---|---|---|
| Cancel pending/pay-at-garage | Cancels booking/pending payment and revokes QR; amounts preserved | Same purpose; exact one pending transition event |
| Cancel approved internal demo payment | Booking cancels, approved payment remains approved; this is NOT a refund | Approved is_demo/is_test provider becomes refunded with explicit reversed+retained breakdown |
| Reversal amount | Projected booking cancellation values are not proof of a payment reversal | Original payment.amount unchanged; full/partial internal breakdown recorded/audited |
| Prototype fee R06 | Existing policy may calculate a fee | >=2h before start0%; <2h20%, subject to PO approval; never a commercial/provider refund claim |
| Unknown/non-test/provider ambiguity | No new verified reversal claim | Refuse inconsistent/non-test/unverified states rather than invent provider confirmation |
| UUID extension | Current native client accepts quote_id UUID | Same UUID overload byte-for-byte unchanged |
| Legacy timestamp client | Old overload may still operate without the accepted-UUID contract | Explicit CLIENT_UPDATE_REQUIRED without booking mutation |
| Audit/replay | ALREADY_CANCELLED is explicit no-op rejection | Same replay semantics; one reversal event/audit only |
| Existing history | Preserve amounts/statuses | New breakdown columns NULL; no inferred/backfilled reversal or status rewrite; analytics labels unresolved histories |

Why post09: it closes legacy-client consent ambiguity and makes approved internal payment cancellation explainable without claiming a refund that never happened. It remains an internal simulation, not Mercado Pago Test, external settlement or commercial readiness. If PO declines this contract, the hosted window remains blocked until an alternative explicit reviewed financial/legacy-client decision; do not silently publish pre09 as equivalent.

The original09 file SHA256 is913a4347d1e6b01ef6f073fb7b9eafe83806427bd8b1e97d57a1fb0cc1298390. The independent baseline contains21/21 separate legacy09 checks; those are reference evidence, not new tests. This engagement explicitly rehearsed09 in a different fresh local instance: all2267 existing synthetic booking/payment old fields preserved, UUID function definition unchanged, full/partial internal reversals conserved amounts and generated one event, old timestamp client received CLIENT_UPDATE_REQUIRED without mutation, updated UUID extended3600+1800=5400, and a revoked JWT remained denied after09. The primary pre09 cancellation MD5 stayed unchanged. No provider was called.

Frontend runtime/origin/CSP changes do not alter quote request fields. The native client uses p_quote_id and existing status mappings. Actual hosted/cached-client integration and owner approval of labels/fee/reversal scope still require M02. Future target-bound09 execution is a separate approved artifact after live preflight; the source file's local-review status is not removed or treated as permission to run it on cloud.
