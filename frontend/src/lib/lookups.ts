import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { AccountantWithClients, RepresentativeStats } from "@/lib/types";

/** Shared lookups for representative / accounting-office names and pickers. */
export function useReps() {
  const q = useQuery({ queryKey: ["representatives", null], queryFn: () => apiGet<RepresentativeStats[]>("/representatives") });
  const list = q.isError ? [] : (q.data ?? []);
  return { list, byId: Object.fromEntries(list.map((r) => [r.id, r])) as Record<string, RepresentativeStats> };
}

export function useAccountants() {
  const q = useQuery({ queryKey: ["accountants", null, ""], queryFn: () => apiGet<AccountantWithClients[]>("/accountants") });
  const list = q.isError ? [] : (q.data ?? []);
  return { list, byId: Object.fromEntries(list.map((a) => [a.id, a])) as Record<string, AccountantWithClients> };
}
