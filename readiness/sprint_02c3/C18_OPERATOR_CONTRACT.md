# C18 — minimum native operator contract

Two operators are explicitly assigned one facility each; two distinct drivers have individual genuine local GoTrue accounts. profiles, user_roles and operator_assignments are server authority. Editable metadata deliberately contains an untrusted admin label during provisioning; it confers no privilege. No shared team credential is included or created remotely.

Endpoints: pf_operator_context(), pf_operator_list_bookings(uuid), pf_operator_validate_qr(uuid,text), pf_operator_check_in(uuid,text), pf_operator_check_out(uuid,text). Operation wrappers use SECURITY INVOKER and narrow EXECUTE grants. Private pf_beta_private.operator_action uses SECURITY DEFINER because operator table-wide writes would defeat least privilege. It checks auth.uid(), an existing unexpired auth.sessions record, SQL operator role and facility assignment derived from the booking. Assignment/role are rechecked after acquiring the same facility/booking lock order used by reservations. Null/unknown actions fail closed. Private schema is absent from PostgREST exposed schemas.

Reads return only assigned facility identifiers, booking code/state/interval/plate/amount/currency/payment method, without raw QR, payment credentials or cross-facility data. Drivers cannot invoke operator operations. Anonymous callers lack EXECUTE. Native pre-request session checks also reject logged-out JWTs on existing driver RPCs.

Validation does not transition a booking. Check-in confirmed→checked_in, check-out checked_in→completed. Single audit/event per effective transition; replays are explicit no-ops. Checkout preserves all historical amounts and payment state; it is not external cash collection. Financial proofs and negative authorization cases are in operator-api.json and native browser evidence.

Academic limit: no physical barrier or early-arrival enforcement is introduced; future-dated synthetic confirmed bookings may be checked in for demonstration. Operator listing is an academic scoped projection without commercial pagination/load guarantees.
