import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import { brl, dateBR, useSystemScope } from "@/lib/systems";
import { EmptyRow, PageHeader, StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar, PersonAvatar } from "@/components/ClientAvatar";
import { useReps } from "@/lib/lookups";
import ExportMenu from "@/components/ExportMenu";
import EditSubscriptionDialog from "@/components/EditSubscriptionDialog";
import ClientSheet from "@/components/ClientSheet";
import type { Client } from "@/lib/types";

const STATUS_OPTS: Record<string, string> = { todos: "Todos os status", ativo: "Ativo", atrasado: "Em atraso", cancelado: "Inativo" };

export default function Clients() {
  const [scope] = useSystemScope();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("todos");
  const [rep, setRep] = useState("todos");
  const reps = useReps();
  const [editing, setEditing] = useState<Client | null>(null);
  const [viewing, setViewing] = useState<Client | null>(null);

  const params = new URLSearchParams();
  if (scope) params.set("system", scope);
  if (status !== "todos") params.set("status", status);
  if (q.trim()) params.set("q", q.trim());
  if (rep !== "todos") params.set("rep_id", rep);
  const qs = params.toString();

  const { data, isError, isLoading } = useQuery({
    queryKey: ["clients", qs],
    queryFn: () => apiGet<Client[]>(`/clients${qs ? `?${qs}` : ""}`),
  });
  const rows = isError ? [] : (data ?? []);
  const mrr = rows.filter((c) => c.status !== "cancelado").reduce((a, c) => a + c.amount, 0);
  // keep the open sheet in sync after an edit
  const viewingFresh = viewing ? (rows.find((c) => c.id === viewing.id) ?? viewing) : null;

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title={scope ? `Cadastros · ${scope}` : "Cadastros & Planos"}
        subtitle="Clientes assinantes, planos, valores e dias de vencimento."
        actions={<ExportMenu system={scope} datasets={["clientes"]} />}
      />

      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input data-testid="clients-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou CNPJ…" className="h-9 pl-9" />
        </div>
        <Select value={status} onValueChange={(v: string) => setStatus(v)}>
          <SelectTrigger data-testid="clients-status-filter" className="h-9 w-full md:w-48">
            <SelectValue>{(v) => STATUS_OPTS[v as string]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(STATUS_OPTS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={rep} onValueChange={(v: string) => setRep(v)}>
          <SelectTrigger data-testid="clients-rep-filter" className="h-9 w-full md:w-52">
            <SelectValue>{(v) => (v === "todos" ? "Todos os representantes" : (reps.byId[v as string]?.name ?? "—"))}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os representantes</SelectItem>
            {reps.list.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex gap-4 px-2 text-sm whitespace-nowrap text-muted-foreground">
          <span data-testid="clients-count"><b className="text-foreground">{rows.length}</b> clientes</span>
          <span data-testid="clients-mrr">MRR <b className="tnum text-foreground">{brl(mrr)}</b></span>
        </div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr className="h-10 text-left">
                <th className="px-5 font-medium">Cliente</th>
                <th className="px-3 font-medium">Sistema</th>
                <th className="px-3 font-medium">Plano</th>
                <th className="px-3 text-right font-medium">Mensalidade</th>
                <th className="px-3 text-center font-medium">Vencimento</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-3 font-medium">Licença até</th>
                <th className="px-3 font-medium">Representante</th>
                <th className="px-5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading && <EmptyRow cols={9} text="Carregando cadastros…" />}
              {!isLoading && rows.length === 0 && <EmptyRow cols={9} text="Nenhum cliente encontrado." />}
              {rows.map((c) => (
                <tr
                  key={c.id}
                  data-testid={`client-row-${c.id}`}
                  onClick={() => setViewing(c)}
                  className="h-12 cursor-pointer transition-colors hover:bg-slate-50"
                                  >
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-3">
                      <ClientAvatar name={c.name} size={38} />
                      <div>
                        <p className="font-medium text-slate-900">{c.name}{c.internal && <span data-testid={`client-internal-${c.id}`} className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">INTERNA</span>}</p>
                        <p className="text-xs text-slate-500">{c.document} · {c.city}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3"><SystemPill system={c.system} /></td>
                  <td className="px-3">{c.plan}</td>
                  <td className="tnum px-3 text-right font-semibold" data-testid={`client-amount-${c.id}`}>{brl(c.amount)}</td>
                  <td className="px-3 text-center"><span className="tnum rounded-md bg-muted px-2 py-0.5 text-xs font-medium" data-testid={`client-due-${c.id}`}>dia {c.due_day}</span></td>
                  <td className="px-3"><StatusBadge status={c.status} /></td>
                  <td className="tnum px-3 whitespace-nowrap text-slate-600" data-testid={`client-license-${c.id}`}>{dateBR(c.valid_until)}</td>
                  <td className="px-3">
                    {c.rep_id && reps.byId[c.rep_id] ? (
                      <span className="flex items-center gap-2 whitespace-nowrap text-slate-700"><PersonAvatar name={reps.byId[c.rep_id].name} size={26} />{reps.byId[c.rep_id].name.split(" ")[0]}</span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-5 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid={`client-edit-${c.id}`}
                      onClick={(e) => { e.stopPropagation(); setEditing(c); }}
                    >
                      <Pencil className="size-3.5" /> Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ClientSheet client={viewingFresh} onClose={() => setViewing(null)} onEdit={(c) => setEditing(c)} />
      <EditSubscriptionDialog client={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
