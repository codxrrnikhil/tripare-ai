import { useEffect, useRef, useState } from "react";
import type {
  SearchFields,
  SearchResult,
  Simulation,
  WorkflowProgress,
} from "@staysync/contracts";

export type SearchStatus =
  | "idle"
  | "running"
  | "cancelling"
  | "success"
  | "empty"
  | "error"
  | "cancelled";
export function useSearch() {
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [progress, setProgress] = useState<WorkflowProgress | null>(null);
  const [error, setError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [id, setId] = useState("");
  const current = useRef("");
  const controller = useRef<AbortController | null>(null);
  const busy = status === "running" || status === "cancelling";

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!id || !busy) return;
    const abort = new AbortController();
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/search-hotels/" + id, {
          signal: abort.signal,
        });
        if (response.ok) {
          const state = (await response.json()) as WorkflowProgress;
          if (active && current.current === id) setProgress(state);
        }
      } catch {
        /* progress is best effort; the search response is authoritative */
      }
      if (active)
        timer = setTimeout(() => {
          void poll();
        }, 300);
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [id, busy]);

  async function run(fields: SearchFields, simulation?: Simulation) {
    controller.current?.abort();
    const searchId = crypto.randomUUID();
    const abort = new AbortController();
    controller.current = abort;
    current.current = searchId;
    setId(searchId);
    setResult(null);
    setProgress(null);
    setError("");
    setCancelError("");
    setStatus("running");
    try {
      const response = await fetch("/api/search-hotels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fields,
          searchId,
          ...(simulation ? { simulation } : {}),
        }),
        signal: abort.signal,
      });
      const body = await response.json();
      if (current.current !== searchId) return;
      if (
        body.status === "success" ||
        body.status === "no_hotels" ||
        body.status === "error"
      ) {
        const data = body as SearchResult;
        setResult(data);
        setProgress(data.progress);
        setStatus(
          data.status === "success"
            ? "success"
            : data.status === "no_hotels"
              ? "empty"
              : "error",
        );
        if (data.status === "error") setError(data.message);
      } else if (body.code === "SEARCH_CANCELLED") {
        setStatus("cancelled");
        try {
          const final = await fetch("/api/search-hotels/" + searchId);
          if (final.ok && current.current === searchId)
            setProgress((await final.json()) as WorkflowProgress);
        } catch {
          /* status is already confirmed by the API */
        }
      } else {
        setError(
          typeof body.message === "string"
            ? body.message
            : "Unable to search. Please try again.",
        );
        setStatus("error");
      }
    } catch (e) {
      if (current.current !== searchId || abort.signal.aborted) return;
      setError(
        e instanceof Error
          ? "Unable to reach the search service. Check the API and try again."
          : "Unexpected search error.",
      );
      setStatus("error");
    }
  }

  async function cancel() {
    if (!busy || !id || status === "cancelling") return;
    const target = id;
    setStatus("cancelling");
    setCancelError("");
    try {
      const response = await fetch("/api/search-hotels/" + target, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Cancellation failed");
      // Wait for the POST's confirmed cancelled result; do not optimistically report cancellation.
    } catch {
      if (current.current === target) {
        setCancelError(
          "Cancellation could not be confirmed. The search may still be running.",
        );
        setStatus((s) => (s === "cancelling" ? "running" : s));
      }
    }
  }
  function reset() {
    if (busy) return;
    controller.current?.abort();
    current.current = "";
    setId("");
    setResult(null);
    setProgress(null);
    setStatus("idle");
    setError("");
    setCancelError("");
  }
  return {
    status,
    result,
    progress,
    error,
    cancelError,
    id,
    busy,
    run,
    cancel,
    reset,
  };
}
