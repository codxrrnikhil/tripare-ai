# Architecture

```mermaid
flowchart LR
  UI[React / Vite] --> API[Express API]
  API --> T[Temporal server]
  T --> W[Worker / deterministic workflow]
  W --> A[Supplier A activity]
  W --> B[Supplier B activity]
  A --> M[Mock supplier HTTP service]
  B --> M
  W --> C[Pure rate comparator]
  C --> T
  T --> API --> UI
```

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as Express
  participant T as Temporal
  participant W as Worker
  participant S as Supplier endpoints
  U->>A: POST /api/search-hotels?async=true
  A->>T: start(workflowId)
  A-->>U: 202 + workflowId
  par Supplier A
    T->>W: activity A (retry policy)
    W->>S: HTTP A (abortable)
  and Supplier B
    T->>W: activity B (retry policy)
    W->>S: HTTP B (abortable)
  end
  loop until terminal
    U->>A: GET /api/search-hotels/:id
    A->>T: describe + query
    A-->>U: actual status
  end
  opt User cancels
    U->>A: DELETE /api/search-hotels/:id
    A->>T: cancel
    T->>W: cancellations via heartbeat
    W->>S: abort requests
  end
  T-->>A: result / cancelled
  A-->>U: result or recovery message
```

The required POST defaults to blocking for the outcome. Async is opt-in and durable (no process-local job store). UUIDs are generated per intentional search, with optional client-generated idempotency keys for safe network retries. Each supplier gets a child cancellation scope and five-second durable timer. Both branches start without waiting for each other; expiry explicitly cancels the relevant activity and waits for its acknowledgement. A cancellation from the parent is rethrown. Temporal retries transient errors (max 3 attempts; 200ms initial, factor 2) inside the five-second budget. Worker heartbeats make activity cancellation observable; activity abort signals reach fetch and the mock server clears timers on disconnect. Domain outcomes are explicit, not exceptions; infrastructure failures remain exceptions.
