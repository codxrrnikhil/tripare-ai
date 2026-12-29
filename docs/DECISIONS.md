# Engineering decisions

- **ADR-001** npm workspaces, separate app processes, shared compiled contracts and business logic; strict TypeScript. Backend is CommonJS to simplify Temporal worker bundling, Vite resolves the shared TypeScript source directly for browser ESM tree shaking.
- **ADR-002** local real Temporal development server via official SDK downloader by default; optional CLI or Docker Compose. No database or production deployment required.
- **ADR-003** integer fictional INR nightly rates; equal prices favor supplier A, then hotelId and name using deterministic lexical comparisons. No currency conversion. Same hotelId in fixtures represents an equivalent mock accommodation.
- **ADR-004** empty vs unavailable: both suppliers explicitly empty means no hotels found; mixed failure and empty is inconclusive, so error.
- **ADR-005** one independent cancellation scope per supplier, server retry policy, heartbeat-based fetch abort; root cancellation is separate and propagates after both activities acknowledge. No swallowed cancellations.
- **ADR-006** POST remains synchronous per assessment; UUID permits a concurrent GET/DELETE for status and cancellation. Disconnect requests cancellation of the owned execution only.
- **ADR-007** live workflow query + sampled pending activity attempt from describe. Polling is simpler than a durable telemetry stream and does not invent events; final timeline carried by workflow result.
- **ADR-008** deterministic simulation values passed request-scoped through workflow into activity. The supplier mocks read the actual Temporal activity attempt; no mutable/global retry state. Demo mode gates simulation settings.
- **ADR-009** original responsive CSS and Lucide, rather than extra component/animation frameworks. No dependency on external fonts. Local licensed travel image. UI explicitly fictional inventory.
- **ADR-010** real local workflow tests (not time-skipped) because real HTTP delays and cancellation acknowledgement must be verified. Test runtime is intentionally seconds rather than mocked timers.
- **ADR-011** local demo only; bind to loopback. No auth; UUID is traceability, not an access-control mechanism. Public exposure would require auth, rate-limiting, production Temporal service, and isolation.
- **ADR-012** destination-specific fictional hotel inventory is configured only in the mock supplier layer. Normal nightly rates depend on the city, not dates. Both suppliers share hotel identity per city; explicit low/high/equal profiles stay fixed for reproducible Chaos Lab cases. Unknown cities keep the previous generic fallback.
