// Raw access to the real CSAdmin PHP API (api/*.php).
//
// The dev server proxies /csadmin/* to the panel (vite.config.ts, CSADMIN_ALVO), so the browser
// sees one origin and the panel's own session cookie (calory_adm, SameSite=Strict) and CSRF
// rules work unchanged. Served from the panel's domain in production, BASE becomes "/api".
import { ApiError } from "./errors";

const BASE = (import.meta.env.VITE_CSADMIN_BASE as string | undefined) ?? "/csadmin/api";

let csrf = "";

/** Fired when the panel says the session is gone (401) so the app shows the login screen. */
export const SESSAO_EXPIROU = "csadmin:sessao-expirou";

type Json = Record<string, unknown>;

async function parse(res: Response): Promise<Json> {
  const body = (await res.json().catch(() => null)) as Json | null;
  if (res.status === 401 && !(body && body.precisa_codigo)) {
    window.dispatchEvent(new Event(SESSAO_EXPIROU));
  }
  if (!res.ok || !body || body.ok === false) {
    const msg = (body?.error as string) || `O painel respondeu ${res.status}.`;
    throw new ApiError(res.status, body, msg);
  }
  return body;
}

export async function phpGet<T = Json>(file: string, params: Record<string, string | number | undefined | null> = {}): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const res = await fetch(`${BASE}/${file}${qs.size ? `?${qs}` : ""}`, { credentials: "same-origin" });
  return (await parse(res)) as T;
}

export async function phpPost<T = Json>(file: string, body: Json): Promise<T> {
  const res = await fetch(`${BASE}/${file}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF": csrf } : {}) },
    body: JSON.stringify(body),
  });
  const out = await parse(res);
  if (typeof out.csrf === "string") csrf = out.csrf;
  return out as T;
}

// ---- sessão ----
export interface Permissoes { pagamentos: boolean; receita: boolean; historico: boolean; equipe: boolean; senhas: boolean }
export interface Usuario { id: number; usuario: string; nome: string; papel: "dono" | "admin" | "operador"; permissoes?: Permissoes }
export interface SistemaInfo { id: string; nome: string; cor: string }
export interface Sessao { user: Usuario | null; sistemas: SistemaInfo[] }

export async function carregarSessao(): Promise<Sessao> {
  const res = await fetch(`${BASE}/me.php`, { credentials: "same-origin" });
  const body = (await res.json().catch(() => null)) as Json | null;
  if (!res.ok || !body) throw new ApiError(res.status, body, "Não foi possível falar com o painel.");
  if (typeof body.csrf === "string") csrf = body.csrf;
  return { user: (body.user as Usuario) ?? null, sistemas: (body.sistemas as SistemaInfo[]) ?? [] };
}

export interface LoginInput { usuario: string; senha: string; codigo?: string; lembrar?: boolean }

export async function entrar(input: LoginInput): Promise<void> {
  await phpPost("entrar.php", { ...input });
}

export async function sair(): Promise<void> {
  try {
    await phpPost("sair.php", {});
  } finally {
    csrf = "";
  }
}

/** Link served through the same proxy (e.g. comprovantes "api/comprovante.php?..."). */
export const linkPainel = (rel: string | null | undefined) =>
  rel ? `${BASE.replace(/\/api$/, "")}/${rel.replace(/^\//, "")}` : null;
