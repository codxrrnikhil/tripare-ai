# Architecture

## Boundaries

- Web: search form, workflow query polling, cancellation, demo controls. No price calculation besides displaying stay-total and savings returned by core.
- API: validation, simulation enablement, Temporal client connection, start/query/request cancel, error mapping, mock HTTP supplier endpoints.
- Worker: Temporal durable workflow; activity execution and registration with independent task queue.
- Shared contracts: Zod data validation and cross-workspace models.
- Shared core: deterministic comparator, no IO, no random values or nondeterministic time.

```mermaid
sequenceDiagram
  participant U as React
  participant API as Express
  participant T as Temporal
  participant W as Worker
  participant A as Supplier A
  participant B as Supplier B
  U->>API: POST /api/search-hotels (UUID)
  API->>T: start workflow and await result
  T->>W: workflow task
  par independent activities
    W->>A: HTTP GET
    A-->>W: valid rates or error
  and
    W->>B: HTTP GET
    B-->>W: valid rates or error
  end
  opt status polling
    U->>API: GET /api/search-hotels/:id
    API->>T: query + pending activity description
    T-->>API: observed status
    API-->>U: workflow progress
  end
  opt cancel during request
    U->>API: DELETE /api/search-hotels/:id
    API->>T: request workflow cancellation
    T->>W: cancellation and heartbeat acknowledgement
    W->>A: abort active HTTP
    W->>B: abort active HTTP
  end
  W->>T: compare available rates and complete, or cancel
  T-->>API: result or cancellation
  API-->>U: actual terminal outcome
```

## Temporal policies

Each independent supplier activity uses a cancellable scope with 5,000 ms timeout, start-to-close 7 seconds, schedule-to-close 8 seconds, heartbeat timeout 1 second, 3 SDK attempts, initial backoff 150 ms (the service may enforce its own scheduling granularity), maximum configured backoff 300 ms, coefficient 2. Workflow execution timeout 20 seconds is a safety net. The supplier scope bounds the _total_ attempt window. WAIT_CANCELLATION_COMPLETED ensures the workflow waits for activity acknowledgement. Activity fetch uses the Temporal cancellation signal, with regular heartbeats and timer cleanup.

Workflow queries expose deterministic state updated on workflow tasks; Date.now is Temporal workflow time. GET status adds sampled pending attempt metadata from actual execution description. No synthetic attempt metrics. All HTTP I/O lives in activities; workflow comparison uses plain pure logic.

References:

- https://docs.temporal.io/develop/typescript/workflows/cancellation
- https://docs.temporal.io/develop/typescript/workflows/cancellation-scopes
- https://docs.temporal.io/cli/command-reference/server
