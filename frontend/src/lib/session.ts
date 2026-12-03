import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { carregarSessao, sair, SESSAO_EXPIROU, type Sessao } from "./csadmin";
import { queryClient } from "./queryClient";
import { limparCache } from "./adapter";

/** Who is logged into the real panel (GET api/me.php). user === null → show the login screen. */
export function useSessao() {
  const qc = useQueryClient();
  const q = useQuery<Sessao>({ queryKey: ["sessao"], queryFn: carregarSessao, staleTime: 5 * 60_000, placeholderData: undefined });
  useEffect(() => {
    const expirou = () => {
      qc.setQueryData<Sessao>(["sessao"], (s) => ({ user: null, sistemas: s?.sistemas ?? [] }));
    };
    window.addEventListener(SESSAO_EXPIROU, expirou);
    return () => window.removeEventListener(SESSAO_EXPIROU, expirou);
  }, [qc]);
  return q;
}

export async function logout() {
  try {
    await sair();
  } finally {
    // cached data outlives logout otherwise
    limparCache();
    // Não usar queryClient.clear(): ele solta a consulta "sessao" de quem a observa (useSessao) e a
    // tela nunca volta para o login. Apaga só o resto e troca o valor da sessão no lugar.
    await queryClient.cancelQueries();
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "sessao" });
    queryClient.setQueryData<Sessao>(["sessao"], { user: null, sistemas: [] });
  }
}
