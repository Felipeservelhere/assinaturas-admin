import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, Building, Pencil, Search } from "lucide-react";
import { useMostrarInternas } from "@/lib/internas";
import { cn } from "@/lib/utils";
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
import type { AbaCliente } from "@/components/EditSubscriptionDialog";
import type { Client } from "@/lib/types";

const STATUS_OPTS: Record<string, string> = { todos: "Todos os status", ativo: "Ativo", atrasado: "Em atraso", cancelado: "Inativo" };

type SortKey = "name" | "system" | "plan" | "amount" | "due" | "status" | "valid" | "rep";
const STATUS_RANK: Record<string, number> = { atrasado: 0, ativo: 1, cancelado: 2 };
const SORT_SAVE = "cshub:clientes-ordem";
const FILTROS_SAVE = "cshub:clientes-filtros";

/** Busca/filtros e posição da rolagem ficam guardados: salvar um cliente ou trocar de tela não faz perder o ponto. */
function lerFiltros(): { q: string; status: string; rep: string; y: number } {
  try {
    const v = JSON.parse(sessionStorage.getItem(FILTROS_SAVE) ?? "");
    if (v && typeof v === "object") return { q: String(v.q ?? ""), status: String(v.status ?? "todos"), rep: String(v.rep ?? "todos"), y: Number(v.y) || 0 };
  } catch { /* padrão */ }
  return { q: "", status: "todos", rep: "todos", y: 0 };
}

function lerOrdem(): { key: SortKey; dir: 1 | -1 } {
  try {
    const v = JSON.parse(localStorage.getItem(SORT_SAVE) ?? "");
    if (v && typeof v.key === "string" && (v.dir === 1 || v.dir === -1)) return v;
  } catch { /* padrão */ }
  return { key: "name", dir: 1 };
}

function SortTh({ k, label, sort, onSort, className }: { k: SortKey; label: string; sort: { key: SortKey; dir: 1 | -1 }; onSort: (k: SortKey) => void; className?: string }) {
  const on = sort.key === k;
  const Icon = on ? (sort.dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th className={cn("px-3 font-medium", className)} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" data-testid={`sort-${k}`} onClick={() => onSort(k)}
        className={cn("group inline-flex items-center gap-1 rounded-md py-1 transition-colors", on ? "text-slate-900" : "hover:text-slate-800")}>
        {label}
        <Icon className={cn("size-3.5 transition-opacity", on ? "opacity-100" : "opacity-30 group-hover:opacity-70")} />
      </button>
    </th>
  );
}

export default function Clients() {
  const [scope] = useSystemScope();
  // ?busca= e ?status= vêm dos avisos do sininho (abre a lista já filtrada)
  const [params0, setParams0] = useSearchParams();
  const salvo = useRef(lerFiltros()).current;
  const [q, setQ] = useState(() => params0.get("busca") ?? salvo.q);
  const [status, setStatus] = useState(() => params0.get("status") ?? salvo.status);
  useEffect(() => {
    const b = params0.get("busca"), s = params0.get("status");
    if (b === null && s === null) return;
    if (b !== null) setQ(b);
    if (s !== null) setStatus(s);
    const p = new URLSearchParams(params0);
    p.delete("busca"); p.delete("status");
    setParams0(p, { replace: true });
  }, [params0, setParams0]);
  const [rep, setRep] = useState(salvo.rep);
  const yRef = useRef(salvo.y);
  const guardar = useRef<() => void>(() => {});
  guardar.current = () => { try { sessionStorage.setItem(FILTROS_SAVE, JSON.stringify({ q, status, rep, y: yRef.current })); } catch { /* ok */ } };
  useEffect(() => { guardar.current(); }, [q, status, rep]);
  useEffect(() => {
    const onScroll = () => { yRef.current = window.scrollY; };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); guardar.current(); };
  }, []);
  // contas internas (teste/developer): só nesta tela, escondidas por padrão; a escolha fica salva
  const [internas, setInternas] = useMostrarInternas();
  const reps = useReps();
  // a ficha do cliente (painel lateral): qual cliente e em que aba abrir
  const [ficha, setFicha] = useState<{ c: Client; aba: AbaCliente } | null>(null);

  const params = new URLSearchParams();
  if (scope) params.set("system", scope);
  if (status !== "todos") params.set("status", status);
  if (q.trim()) params.set("q", q.trim());
  if (rep !== "todos") params.set("rep_id", rep);
  if (internas) params.set("internas", "1");
  const qs = params.toString();

  const { data, isError, isLoading } = useQuery({
    queryKey: ["clients", qs],
    queryFn: () => apiGet<Client[]>(`/clients${qs ? `?${qs}` : ""}`),
  });
  const [sort, setSort] = useState(lerOrdem);
  const onSort = (k: SortKey) => {
    // 1º clique: crescente (valores e datas começam do maior); 2º inverte
    const next = sort.key === k ? { key: k, dir: (sort.dir * -1) as 1 | -1 } : { key: k, dir: (k === "amount" ? -1 : 1) as 1 | -1 };
    setSort(next);
    try { localStorage.setItem(SORT_SAVE, JSON.stringify(next)); } catch { /* ok */ }
  };
  const rows = useMemo(() => {
    const base = isError ? [] : (data ?? []);
    const repName = (c: Client) => (c.rep_id ? (reps.byId[c.rep_id]?.name ?? "") : "");
    const val = (c: Client): string | number => {
      switch (sort.key) {
        case "name": return c.name;
        case "system": return c.system;
        case "plan": return c.plan;
        case "amount": return c.amount;
        case "due": return c.due_day;
        case "status": return STATUS_RANK[c.status] ?? 9;
        case "valid": return c.valid_until ?? "";
        case "rep": return repName(c);
      }
    };
    return [...base].sort((a, b) => {
      // inativos sempre no fim, qualquer que seja a ordem escolhida
      const ia = a.status === "cancelado" ? 1 : 0, ib = b.status === "cancelado" ? 1 : 0;
      if (ia !== ib) return ia - ib;
      const x = val(a), y = val(b);
      // vazio (sem data / sem representante) sempre no fim
      if (x === "" && y !== "") return 1;
      if (y === "" && x !== "") return -1;
      const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { sensitivity: "base", numeric: true });
      return (r || a.name.localeCompare(b.name, "pt-BR")) * sort.dir;
    });
  }, [data, isError, sort, reps.byId]);
  // volta para onde estava quando a lista chega pela primeira vez
  const restaurou = useRef(false);
  useEffect(() => {
    if (restaurou.current || rows.length === 0) return;
    restaurou.current = true;
    if (salvo.y > 0) window.requestAnimationFrame(() => window.scrollTo(0, salvo.y));
  }, [rows.length, salvo.y]);
  const mrr = rows.filter((c) => c.status !== "cancelado" && !c.internal).reduce((a, c) => a + c.amount, 0);
  // o painel aberto acompanha os dados novos depois de salvar
  const fichaAtual = ficha ? { ...ficha, c: rows.find((c) => c.id === ficha.c.id) ?? ficha.c } : null;

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title={scope ? `Cadastros · ${scope}` : "Cadastros & Planos"}
        subtitle="Clientes assinantes, planos, valores e dias de vencimento."
        actions={<ExportMenu system={scope} datasets={["clientes"]} />}
      />

      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-3 md:flex-row md:flex-wrap md:items-center">
        <div className="relative min-w-0 md:min-w-[260px] md:flex-[1_1_260px]">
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
        <button
          type="button" role="switch" aria-checked={internas} data-testid="toggle-internas" onClick={() => setInternas(!internas)}
          title={internas ? "Contas internas aparecendo" : "Contas internas escondidas"}
          className={cn("flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors duration-150",
            internas ? "bg-indigo-50 text-indigo-700" : "bg-slate-100/80 text-slate-600 hover:bg-slate-100")}
        >
          <Building className="size-4" /> Contas internas
          <span className="relative h-5 w-9 rounded-full transition-colors duration-200" style={{ backgroundColor: internas ? "#6366f1" : "#cbd5e1" }}>
            <span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform duration-200", internas && "translate-x-4")} />
          </span>
        </button>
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
                <SortTh k="name" label="Cliente" sort={sort} onSort={onSort} className="pl-5" />
                <SortTh k="system" label="Sistema" sort={sort} onSort={onSort} />
                <SortTh k="amount" label="Mensalidade" sort={sort} onSort={onSort} className="text-right" />
                <SortTh k="due" label="Vencimento" sort={sort} onSort={onSort} className="text-center" />
                <SortTh k="status" label="Status" sort={sort} onSort={onSort} />
                <SortTh k="valid" label="Licença até" sort={sort} onSort={onSort} />
                <SortTh k="rep" label="Representante" sort={sort} onSort={onSort} />
                <th className="px-5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading && <EmptyRow cols={8} text="Carregando cadastros…" />}
              {!isLoading && rows.length === 0 && <EmptyRow cols={8} text="Nenhum cliente encontrado." />}
              {rows.map((c) => (
                <tr
                  key={c.id}
                  data-testid={`client-row-${c.id}`}
                  onClick={() => setFicha({ c, aba: "resumo" })}
                  data-inativo={c.status === "cancelado" || undefined}
                  className={cn("h-12 cursor-pointer transition-[background-color,opacity,filter] duration-150 hover:bg-slate-50",
                    c.status === "cancelado" && "opacity-45 grayscale-[70%] hover:opacity-90 hover:grayscale-0")}
                >
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-3">
                      <ClientAvatar logo={c.logo} name={c.name} size={38} />
                      <div>
                        <p className="font-medium text-slate-900">{c.name}{c.internal && <span data-testid={`client-internal-${c.id}`} className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">INTERNA</span>}</p>
                        <p className="text-xs text-slate-500">{c.document} · {c.city}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3"><SystemPill system={c.system} /></td>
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
                      onClick={(e) => { e.stopPropagation(); setFicha({ c, aba: "assinatura" }); }}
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

      <EditSubscriptionDialog client={fichaAtual?.c ?? null} abrirEm={fichaAtual?.aba ?? "resumo"} onClose={() => setFicha(null)} />
    </div>
  );
}
