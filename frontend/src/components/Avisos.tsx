import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, Bell, CalendarClock, CircleCheck, Zap } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClientAvatar } from "@/components/ClientAvatar";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { brl, dateBR } from "@/lib/systems";
import type { Avisos as AvisosT } from "@/lib/adapter";
import type { Client } from "@/lib/types";

const VISTOS = "cshub:avisos-vistos";
const lerVistos = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(VISTOS) ?? "[]") as string[]); } catch { return new Set(); }
};

type Aba = "vencidas" | "vencendo" | "entradas";

/**
 * Sininho do topo: o que pede atenção agora.
 *  - Vencidas: licença já venceu (precisa cobrar);
 *  - Vencem em 7 dias;
 *  - Entraram sozinhos: Pix automático e boleto automático (marca os novos desde a última olhada).
 * O número vermelho = vencidas + entradas novas.
 */
export function AvisosSino() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { data } = useQuery({ queryKey: ["avisos"], queryFn: () => apiGet<AvisosT>("/avisos"), refetchInterval: 120_000 });
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>("vencidas");
  const [vistos, setVistos] = useState(lerVistos);

  const novos = useMemo(() => (data?.entradas ?? []).filter((p) => !vistos.has(p.id)), [data, vistos]);
  const total = (data?.vencidas.length ?? 0) + novos.length;

  const abrir = (o: boolean) => {
    setAberto(o);
    if (o && data) {
      // ao abrir, escolhe a aba que tem novidade e marca as entradas como vistas
      setAba(novos.length ? "entradas" : data.vencidas.length ? "vencidas" : data.vencendo.length ? "vencendo" : "entradas");
    }
    if (!o && data) {
      const ids = new Set([...vistos, ...data.entradas.map((p) => p.id)]);
      setVistos(ids);
      try { localStorage.setItem(VISTOS, JSON.stringify([...ids].slice(-300))); } catch { /* ok */ }
    }
  };

  const irCliente = (c: Client) => {
    abrir(false);
    const p = new URLSearchParams(search);
    p.set("busca", c.name);
    navigate({ pathname: "/cadastros", search: `?${p}` });
  };
  const verTodas = (status: string) => {
    abrir(false);
    const p = new URLSearchParams(search);
    p.delete("busca");
    p.set("status", status);
    navigate({ pathname: "/cadastros", search: `?${p}` });
  };

  const abas: { v: Aba; l: string; n: number; cor: string; icon: typeof Bell }[] = [
    { v: "vencidas", l: "Vencidas", n: data?.vencidas.length ?? 0, cor: "text-red-600", icon: AlertTriangle },
    { v: "vencendo", l: "Vencem em 7 dias", n: data?.vencendo.length ?? 0, cor: "text-amber-600", icon: CalendarClock },
    { v: "entradas", l: "Entraram", n: novos.length, cor: "text-emerald-600", icon: Zap },
  ];

  const linhaCliente = (item: { client: Client; dias: number }, vencida: boolean) => (
    <button key={item.client.id} onClick={() => irCliente(item.client)} data-testid={`aviso-${item.client.id}`}
      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50">
      <ClientAvatar logo={item.client.logo} name={item.client.name} size={32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-slate-900">{item.client.name}</span>
        <span className="block text-[11px] text-slate-500">{item.client.system} · validade {dateBR(item.client.valid_until)} · {brl(item.client.amount)}</span>
      </span>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", vencida ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700")}>
        {vencida ? `há ${item.dias}d` : item.dias === 0 ? "hoje" : `${item.dias}d`}
      </span>
    </button>
  );

  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverTrigger
        data-testid="notifications-button"
        title="Avisos"
        className="relative grid size-10 place-items-center rounded-full text-slate-600 transition-colors duration-150 hover:bg-slate-100 data-[popup-open]:bg-slate-100"
      >
        <Bell className={cn("size-5", novos.length > 0 && "origin-top animate-[sino_1.2s_ease-in-out_2]")} />
        {total > 0 && (
          <span data-testid="notifications-badge" className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[min(400px,calc(100vw-24px))] gap-0 overflow-hidden rounded-2xl p-0 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <p className="font-semibold text-slate-900">Avisos</p>
          {!data && <span className="text-xs text-slate-400">carregando…</span>}
        </div>
        <div className="flex gap-1 border-b border-slate-100 px-2 py-1.5">
          {abas.map((a) => (
            <button key={a.v} data-testid={`avisos-aba-${a.v}`} onClick={() => setAba(a.v)}
              className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-semibold transition-colors",
                aba === a.v ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100")}>
              <a.icon className={cn("size-3.5", aba !== a.v && a.cor)} />{a.l}
              {a.n > 0 && <span className={cn("tnum rounded-full px-1.5 text-[10px]", aba === a.v ? "bg-white/20" : "bg-slate-100")}>{a.n}</span>}
            </button>
          ))}
        </div>

        <div className="max-h-[min(420px,60dvh)] overflow-y-auto p-1.5">
          {aba === "vencidas" && (data?.vencidas.length
            ? <>{data.vencidas.slice(0, 8).map((x) => linhaCliente(x, true))}
                {data.vencidas.length > 8 && <button onClick={() => verTodas("atrasado")} className="w-full rounded-xl py-2 text-[12px] font-semibold text-blue-700 hover:bg-blue-50">Ver todas as {data.vencidas.length} vencidas</button>}</>
            : <Vazio texto="Nenhuma licença vencida." />)}
          {aba === "vencendo" && (data?.vencendo.length ? data.vencendo.map((x) => linhaCliente(x, false)) : <Vazio texto="Nada vence nos próximos 7 dias." />)}
          {aba === "entradas" && (data?.entradas.length
            ? data.entradas.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl px-2.5 py-2">
                <ClientAvatar logo={p.logo} name={p.client_name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-slate-900">
                    {p.client_name}{!vistos.has(p.id) && <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" title="novo" />}
                  </span>
                  <span className="block text-[11px] text-slate-500">{p.origin === "pix_auto" ? "Pix automático" : "Boleto automático"} · {dateBR(p.paid_at)}</span>
                </span>
                <span className="tnum shrink-0 text-[13px] font-bold text-emerald-700">{brl(p.amount)}</span>
              </div>
            ))
            : <Vazio texto="Nenhum pagamento automático recente." />)}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Vazio({ texto }: { texto: string }) {
  return (
    <p className="flex flex-col items-center gap-2 py-8 text-center text-[13px] text-slate-500">
      <CircleCheck className="size-6 text-emerald-500" />{texto}
    </p>
  );
}
