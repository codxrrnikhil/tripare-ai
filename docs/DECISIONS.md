# Decisions and assumptions

- React + Vite, Express and one lockfile: minimal services and fast local development. Tailwind and custom CSS rather than a heavy component framework.
- All prices are fictional INR nightly room rates, tax inclusion unspecified; date/city are search context and do not model availability. Total-stay estimates are not presented as booking quotes.
- A valid offer must have a nonempty identifier/name and finite positive price. A malformed supplier response is non-retryable; do not silently accept corrupt records. Equal prices favor A, then lexicographic hotel ID within the same supplier.
- Successful empty + failed or timed out means incomplete inventory, not "No hotels found"; return unavailable. Both empty returns precisely "No hotels found".
- Supplier deadline is measured by a workflow timer from scheduling, including retries and queueing; cancellation acknowledgement may add short latency. If no worker, the overall workflow execution timeout provides a failsafe.
- Retry HTTP 429/5xx/network errors; do not retry other 4xx or invalid data. Cancellation is not a failure to retry.
- Mock controls use a validated header, enabled in dev only; each configured attempt is based on Temporal's activity attempt, not shared counters.
- No live hotel inventory or booking. No authentication; intended for localhost/reviewer use, not a public multi-tenant deployment. Keep the API bound to loopback or add authentication and ownership checks before hosting.
- Workflow ID acts as the correlation ID; status query shows settled per-supplier results and actual attempts on success. Pending retry attempt counts/failed attempts are not inferred. Temporal UI history provides detailed retry/cancellation events.
- No credentials, remote publishing or read grant without authenticated access.
