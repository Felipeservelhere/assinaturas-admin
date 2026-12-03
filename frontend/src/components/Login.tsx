import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, User } from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import "./login.css";
import { entrar } from "@/lib/csadmin";
import { ApiError } from "@/lib/errors";

/*
 * Tela de entrada do CS Hub. Formulário à esquerda; à direita, o painel azul com o cartão dos três
 * sistemas da Calory e o escudo. O login em si (entrar.php, código de duas etapas, lembrar de mim)
 * é o mesmo do painel; só o visual mudou. Estilos em login.css, todos sob .ent.
 *
 * O escudo é a imagem 3D (public/entrada/escudo-3d.png); o cartão dos sistemas é desenhado em CSS.
 */
const PUB = import.meta.env.BASE_URL; // pasta onde o app está publicado ("/" no dev, "/hub/" em produção)
const PRODUTOS = [
  { id: "csgourmet", nome: "CSGourmet", logo: `${PUB}entrada/logo-csgourmet.png` },
  { id: "csemite", nome: "CSEmite", logo: `${PUB}entrada/logo-csemite.png` },
  { id: "csemp", nome: "CSEmp", logo: `${PUB}entrada/icone-csemp.png` },
];

export default function Login() {
  const qc = useQueryClient();
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [lembrar, setLembrar] = useState(true);
  const [verSenha, setVerSenha] = useState(false);
  const [pedeCodigo, setPedeCodigo] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const refUsuario = useRef<HTMLInputElement>(null);
  const refSenha = useRef<HTMLInputElement>(null);
  const refCodigo = useRef<HTMLInputElement>(null);

  useEffect(() => { refUsuario.current?.focus(); }, []);
  useEffect(() => { if (pedeCodigo) refCodigo.current?.focus(); }, [pedeCodigo]);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      await entrar({ usuario: usuario.trim(), senha, codigo: codigo.trim() || undefined, lembrar });
      await qc.invalidateQueries({ queryKey: ["sessao"] });
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as { precisa_codigo?: boolean } | null) : null;
      setErro(e instanceof Error && e.message ? e.message : "Não foi possível entrar.");
      if (body?.precisa_codigo) {
        setPedeCodigo(true);
      } else if (!pedeCodigo) {
        setSenha("");
        refSenha.current?.focus();
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="ent" data-testid="login-page">
      <section className="ent-col">
        <img className="ent-logo" src={`${PUB}entrada/logo-calory-nova.png`} alt="Calory Sistemas" onError={(e) => e.currentTarget.remove()} />

        <form className="ent-form" autoComplete="off" onSubmit={enviar} data-testid="login-form">
          <h1>
            Bem-vindo ao
            <span>Hub de Assinaturas</span>
          </h1>
          <p className="ent-sub">Acesse com seu usuário e senha de administrador para gerenciar assinaturas, licenças e recebimentos.</p>

          {erro && <div className="ent-erro" role="alert" data-testid="login-erro">{erro}</div>}

          <label className="ent-rotulo" htmlFor="usuario">Usuário</label>
          <div className="ent-campo">
            <User aria-hidden="true" className="ent-icone" />
            <input ref={refUsuario} id="usuario" data-testid="login-usuario" type="text" placeholder="Seu usuário" required autoComplete="username"
              autoCapitalize="none" spellCheck={false} value={usuario} onChange={(e) => setUsuario(e.target.value)} />
          </div>

          <label className="ent-rotulo" htmlFor="senha">Senha</label>
          <div className="ent-campo ent-campo--senha">
            <Lock aria-hidden="true" className="ent-icone" />
            <input ref={refSenha} id="senha" data-testid="login-senha" type={verSenha ? "text" : "password"} placeholder="Sua senha" required
              autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            <button type="button" className="ent-ver" aria-label={verSenha ? "Ocultar senha" : "Mostrar senha"} aria-pressed={verSenha} onClick={() => setVerSenha(!verSenha)}>
              {verSenha ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>

          {pedeCodigo && (
            <>
              <label className="ent-rotulo" htmlFor="codigo">Código de verificação em duas etapas</label>
              <div className="ent-campo ent-campo--codigo">
                <ShieldCheck aria-hidden="true" className="ent-icone" />
                <input ref={refCodigo} id="codigo" data-testid="login-codigo" type="text" placeholder="000000" inputMode="numeric"
                  autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
              </div>
            </>
          )}

          <label className="ent-lembrar" htmlFor="lembrar">
            <input type="checkbox" id="lembrar" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
            Lembrar de mim
          </label>

          <button type="submit" className={`ent-entrar${enviando ? " is-loading" : ""}`} data-testid="login-entrar" disabled={enviando}>
            <span className="ent-texto"><ArrowRight aria-hidden="true" />Entrar</span>
            <span className="ent-espera" aria-hidden="true"><span className="ent-spin" />Entrando…</span>
          </button>
        </form>

        <p className="ent-nota">
          <ShieldCheck aria-hidden="true" />
          Cada acesso fica registrado, com usuário, horário e origem.
        </p>
      </section>

      <aside className="ent-art" aria-label="Sistemas da Calory">
        <div className="ent-palco">
          <span className="ent-faisca" aria-hidden="true"><i /><i /><i /></span>

          <div className="ent-cartao">
            <ul className="ent-lista">
              {PRODUTOS.map((p, i) => (
                <li key={p.id} className={`ent-linha ent-linha--${p.id}`} style={{ "--i": i } as CSSProperties}>
                  <span className="ent-stub">
                    <img src={p.logo} alt="" onError={(e) => e.currentTarget.remove()} />
                  </span>
                  <span className="ent-nome">
                    <strong>{p.nome}</strong>
                    <small>Assinatura mensal</small>
                  </span>
                  <span className="ent-moeda" aria-hidden="true">R$</span>
                </li>
              ))}
            </ul>
          </div>

          <img className="ent-escudo" src={`${PUB}entrada/escudo-3d.png`} alt="" aria-hidden="true" />
        </div>

        <p className="ent-legenda">
          Seus sistemas, sempre
          <strong>conectados e atualizados.</strong>
        </p>
      </aside>
    </main>
  );
}
