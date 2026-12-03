import { useEffect, useRef, useState } from "react";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";

/**
 * Thin bar at the very top while anything loads (queries, saves). Appears only after 120 ms so
 * instant cache hits never blink, and eases out to 100% before fading when work ends.
 */
export function TopProgress() {
  const busy = useIsFetching() + useIsMutating() > 0;
  const [state, setState] = useState<"idle" | "run" | "done">("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (busy) {
      timer.current = window.setTimeout(() => setState("run"), 120);
    } else {
      setState((s) => (s === "run" ? "done" : s));
      timer.current = window.setTimeout(() => setState("idle"), 450);
    }
    return () => window.clearTimeout(timer.current);
  }, [busy]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]">
      <div data-testid="top-progress" data-state={state} className="top-progress h-full origin-left" />
    </div>
  );
}

/** Placeholder shown while a page's code chunk downloads (first visit only). */
export function PageSkeleton() {
  return (
    <div className="fade-in space-y-5" aria-busy="true" aria-label="Carregando">
      <div className="space-y-2">
        <div className="shimmer h-8 w-56 rounded-xl" />
        <div className="shimmer h-4 w-80 max-w-full rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="shimmer h-28 rounded-2xl" style={{ animationDelay: `${i * 80}ms` }} />)}
      </div>
      <div className="shimmer h-72 rounded-2xl" />
    </div>
  );
}
