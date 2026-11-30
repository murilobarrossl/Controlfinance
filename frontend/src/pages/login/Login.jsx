import usePhoneLayout from "../../hooks/usePhoneLayout.js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import Button from "../../components/ui/Button/Button.jsx";
import { EyeIcon, EyeSlashIcon } from "../../components/ui/icons/EyeIcons.jsx";
import { ShieldIcon, SyncIcon } from "../../components/ui/icons/FeatureIcons.jsx";
import { login } from "../../api/auth.js";
import { getIntegrations } from "../../api/polp.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { applyMask, CNPJ_MASK, getCpfCnpjMask } from "../../utils/masks.js";
import logo from "../../assets/images/cflogobranco.svg";
import "./Login.css";
import "../../styles/auth-mobile.css";
import usePageTitle from "../../hooks/usePageTitle.js";

const DESTAQUES = [
  { Icon: ShieldIcon, texto: "Valores e extratos guardados de forma cifrada" },
  { Icon: SyncIcon, texto: "Sincronização via Open Finance" },
];

function VoltarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

export default function LoginPage({ mode = "email" }) {
  usePageTitle("Entrar");
  const phone = usePhoneLayout();
  const FormTitle = phone ? "h1" : "h2";
  const navigate = useNavigate();
  const { login: startSession, loginNotice: notice, clearLoginNotice } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorAttempt, setErrorAttempt] = useState(0);
  const identifierRef = useRef(null);

  const isCpf = mode === "cpf";

  useEffect(() => {
    if (error) identifierRef.current?.focus();
  }, [error, errorAttempt]);

  const identifierConfig = isCpf
    ? {
        label: "CPF/CNPJ",
        type: "text",
        placeholder: "000.000.000-00 ou 00.000.000/0000-00",
      }
    : {
        label: "E-mail",
        type: "email",
        placeholder: "exemplo@email.com",
      };

  function handleIdentifierChange(e) {
    const rawValue = e.target.value;

    if (!isCpf) {
      setIdentifier(rawValue);
      return;
    }

    const digits = rawValue.replace(/\D/g, "").slice(0, 14);
    const mask = getCpfCnpjMask(digits);
    const masked = applyMask(digits, mask, identifier.replace(/\D/g, ""));
    setIdentifier(masked);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setError("");
    clearLoginNotice();
    setSubmitting(true);

    try {
      const cleanIdentifier = isCpf ? identifier.replace(/\D/g, "") : identifier;
      const data = await login(cleanIdentifier, password);
      startSession(data);

      // Só manda pro fluxo de conexão quem ainda não tem banco conectado: mandar todo mundo
      // pra lá incondicionalmente forçava reconexão a cada login, e cada reconexão podia gerar
      // uma nova conta local (a Polp às vezes emite um novo id de conta por integração), o que
      // duplicava transações nas somas de receitas/despesas.
      let hasAccount = false;
      try {
        const accounts = await getIntegrations();
        hasAccount = Array.isArray(accounts) && accounts.length > 0;
      } catch {
        // se a checagem falhar, cai no comportamento antigo (manda conectar), mais seguro
        // do que assumir que já tem conta e esconder o fluxo de conexão de quem precisa dele
      }

      navigate(hasAccount ? "/dashboard" : "/conectar-banco");
    } catch (err) {
      const invalidCredentials = isCpf ? "CPF/CNPJ ou senha incorretos." : "E-mail ou senha incorretos.";
      const tooManyAttempts = err.message || "Muitas tentativas de login. Aguarde alguns minutos antes de tentar novamente.";
      setError(err.status === 401 ? invalidCredentials : err.status === 429 ? tooManyAttempts : err.message || "Não foi possível entrar. Tente novamente.");
      setErrorAttempt((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login auth">
      <aside className="login__intro auth-bar">
        {phone ? (
          <div className="auth-top">
            <Link to="/" className="auth-back">
              <VoltarIcon />
              Voltar
            </Link>
            <img src={logo} alt="Control Finance" className="auth-brand" />
          </div>
        ) : (
          <div className="login__top">
            <Link to="/" className="login__back">
              <span aria-hidden="true">‹</span>
              <img src={logo} alt="" className="login__logo" />
              Voltar
            </Link>
          </div>
        )}

        {!phone && <div className="login__intro-body">
          <h1 className="login__title">
            Suas finanças organizadas no seu bolso
          </h1>
        </div>}
      </aside>

      <main className="login__panel auth-main">
        <form className="login__card auth-form" onSubmit={handleSubmit} aria-busy={submitting}>
          <div className="login__card-head auth-head">
            <FormTitle className="login__card-title auth-title">Entrar na conta</FormTitle>

            <p className="login__card-subtitle auth-subtitle">
              Não tem conta?{" "}
              <Link to="/register" className="login__link auth-link">
                Cadastre-se agora
              </Link>
            </p>
          </div>

          <div className="login__fields auth-fields">
            <label className="login__field auth-field">
              <span className="login__field-label auth-label">
                {identifierConfig.label}
              </span>

              <input
                ref={identifierRef}
                id="login-identifier"
                name="username"
                type={identifierConfig.type}
                value={identifier}
                onChange={handleIdentifierChange}
                className="login__input auth-input"
                placeholder={identifierConfig.placeholder}
                autoComplete={isCpf ? "username" : "email"}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                inputMode={isCpf ? "numeric" : "email"}
                maxLength={isCpf ? CNPJ_MASK.length : undefined}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : undefined}
                required
              />
            </label>

            <label className="login__field">
              <span className="login__field-label">Senha</span>

              <div className="login__password-wrapper auth-password">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="login__input login__input--password auth-input"
                  autoComplete="current-password"
                  enterKeyHint="go"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "login-error" : undefined}
                  required
                />
                <button
                  type="button"
                  className="login__password-toggle auth-visibility"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeSlashIcon /> : <EyeIcon />}
                </button>
              </div>
            </label>
          </div>

          <div className="login__actions auth-actions">
            {notice && !error && (
              <p className="login__error auth-error" role="alert">
                {notice}
              </p>
            )}
            {error && (
              <p key={errorAttempt} id="login-error" className="login__error auth-error" role="alert">
                {error}
              </p>
            )}

            <Button
              as="button"
              type="submit"
              variant="primary"
              size="md"
              className="login__submit auth-submit"
              disabled={submitting}
            >
              {submitting ? "Entrando..." : "Entrar"}
            </Button>

            <Button
              as={Link}
              to={isCpf ? "/loginemail" : "/logincpf-cnpj"}
              variant="outline"
              size="md"
              className="login__mode-toggle auth-alt"
            >
              {isCpf ? "Entrar com e-mail" : "Entrar com CPF/CNPJ"}
            </Button>

          </div>

          <ul className="login__highlights auth-assurance">
            {DESTAQUES.map(({ Icon, texto }) => (
              <li key={texto} className="login__highlight">
                <span className="login__highlight-icon" aria-hidden="true">
                  <Icon />
                </span>
                {texto}
              </li>
            ))}
          </ul>
        </form>
      </main>
    </div>
  );
}
