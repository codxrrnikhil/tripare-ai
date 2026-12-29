# API reference

Base URL: http://127.0.0.1:3001

## POST /api/search-hotels

```json
{
  "city": "Goa",
  "checkIn": "2030-06-01",
  "checkOut": "2030-06-04",
  "searchId": "45fa335f-0d64-47e3-a6b9-28a4612c9d2b"
}
```

searchId is optional UUID; the API generates one if absent. A browser generates it in advance so it can poll or cancel while the POST is still open. Duplicate workflow IDs are rejected. The response is a SearchResult: searchId, currency INR, supplier outcomes, workflow progress, and one of:

- status success, best offer (hotelId, name, price, supplier), sorted offers, same-hotel savings or null.
- status no_hotels, message "No hotels found".
- status error, message with no usable-availability explanation.

HTTP 200 success or no_hotels, 502 both unavailable/inconclusive, 400 invalid input, 403 demo disabled, 409 duplicate or confirmed cancellation, 503 Temporal unavailable. Error-only responses include code and message.

Optional simulation property (demo-only):

```json
{
  "A": { "behavior": "retry", "delayMs": 100, "profile": "low" },
  "B": { "behavior": "normal", "delayMs": 300, "profile": "high" }
}
```

Supported behaviors: normal, delay, timeout (at least 7000 ms), empty, error, retry. Profiles default/low/high/equal. Delay 0 to 10000 ms. Every search has its own configuration. Retry behavior uses the actual Temporal activity attempt header, not global mutable counters.

## GET /api/search-hotels/:id

Return workflow query: searchId, status, startedAt, optional finishedAt, suppliers A/B with state and observed attempts/count where available, events with timestamps and optional supplier. While running, the API enriches attempted counts from Temporal pending activity descriptions. 404 if not found/not ready; 503 if query unavailable. Timing is not inferred client-side.

## DELETE /api/search-hotels/:id

202 means a cancellation request was submitted to Temporal, _not_ that execution has stopped. The pending POST returns 409 SEARCH_CANCELLED after Temporal confirms cancellation. HTTP client disconnection also requests cancellation of the workflow started by that request.

## Mock supplier endpoints

GET /supplierA/hotels and GET /supplierB/hotels require city, checkIn, checkOut query parameters; optional validated behavior, delayMs, profile are accepted only in demo mode when different from defaults. Internal activities provide x-search-id and x-attempt. The endpoint returns an array of exactly hotelId, name and price. Invalid requests return 400; intentional failures return 500. Timer cleanup happens on response close.

## Other

GET /api/health returns process liveness (not readiness of Temporal). GET /api/config returns demoEnabled. Local development only; no multi-tenant authentication.

### Destination-specific inventory

The default profile returns deterministic nightly rates and city-specific fictional names for Mumbai, Delhi, Pune, Banglore (also Bangalore or Bengaluru), Goa, Chennai, Hyderabad, Jaipur, Udaipur and Bathinda. City matching is case-insensitive. The same city and supplier always produce the same nightly rates, irrespective of valid travel dates. Both suppliers share the same hotel IDs for a given location. Other destinations retain the generic fallback, and explicit low/high/equal simulation profiles retain their fixed pricing. Response contracts and Temporal workflow inputs are unchanged.
