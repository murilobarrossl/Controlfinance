import usePhoneLayout from "../../hooks/usePhoneLayout.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "react-router";
import Button from "../../components/ui/Button/Button.jsx";
import { EyeIcon, EyeSlashIcon } from "../../components/ui/icons/EyeIcons.jsx";
import { register } from "../../api/auth.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { applyMask, CNPJ_MASK, getCpfCnpjMask } from "../../utils/masks.js";
import { TERMS_VERSION, PRIVACY_VERSION } from "../../legal/versions.js";
import { documentError, passwordError } from "../../utils/authRules.js";
import logo from "../../assets/images/cflogobranco.svg";
import TermsDialog from "./TermsDialog.jsx";
import "./Cadastro.css";
import "../../styles/auth-mobile.css";
import usePageTitle from "../../hooks/usePageTitle.js";

const ETAPAS = ["CPF/CNPJ", "Seus dados", "Senha de acesso"];
const ETAPA_SENHA = 2;

const ETAPA_DO_CAMPO = { document: 0, name: 1, email: 1, password: ETAPA_SENHA, confirmPassword: ETAPA_SENHA };

function campoDoErroDoServidor(message = "") {
  const texto = message.toLowerCase();
  if (texto.includes("cpf") || texto.includes("cnpj") || texto.includes("documento")) return "document";
  if (texto.includes("e-mail")) return "email";
  if (texto.includes("nome")) return "name";
  if (texto.includes("senha")) return "password";
  return null;
}

const canCrossfadeSteps = () =>
  typeof window.document.startViewTransition === "function"
  && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let stepTransitionId = 0;

function VoltarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

export default function RegisterPage() {
  const phone = usePhoneLayout();
  const FormTitle = phone ? "h1" : "h2";
  usePageTitle("Criar conta");
  const navigate = useNavigate();
  const { login: startSession } = useAuth();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState("forward");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [document, setDocument] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [confirmsAdult, setConfirmsAdult] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorField, setErrorField] = useState(null);
  const [errorAttempt, setErrorAttempt] = useState(0);
  const documentRef = useRef(null);
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmPasswordRef = useRef(null);
  const errorRef = useRef(null);
  const stepChanged = useRef(false);

  useEffect(() => {
    if (!error) return;
    const fieldRefs = { document: documentRef, name: nameRef, email: emailRef, password: passwordRef, confirmPassword: confirmPasswordRef };
    const target = fieldRefs[errorField]?.current ?? errorRef.current;
    target?.focus();
  }, [error, errorField, errorAttempt]);

  useEffect(() => {
    if (!stepChanged.current || errorRef.current) return;
    [documentRef, nameRef, passwordRef][step].current?.focus();
  }, [step]);

  function clearError() {
    setError("");
    setErrorField(null);
  }

  function goToStep(next) {
    stepChanged.current = true;
    const nextDirection = next > step ? "forward" : "back";
    if (!canCrossfadeSteps()) {
      setDirection(nextDirection);
      setStep(next);
      return;
    }
    const root = window.document.documentElement;
    const id = ++stepTransitionId;
    root.dataset.registerStep = nextDirection;
    const transition = window.document.startViewTransition(() => {
      flushSync(() => {
        setDirection("crossfade");
        setStep(next);
      });
    });
    transition.finished.finally(() => {
      if (id === stepTransitionId) delete root.dataset.registerStep;
    });
  }

  function showError(message, field = null) {
    if (field !== null && ETAPA_DO_CAMPO[field] !== step) goToStep(ETAPA_DO_CAMPO[field]);
    setErrorField(field);
    setError(message);
    setErrorAttempt((n) => n + 1);
  }

  function fieldAria(field, hintId) {
    const invalid = errorField === field;
    const describedBy = [hintId, invalid ? "register-error" : null].filter(Boolean).join(" ");
    return {
      "aria-invalid": invalid ? true : undefined,
      "aria-describedby": describedBy || undefined,
    };
  }

  function handleDocumentChange(e) {
    const rawValue = e.target.value;
    const digits = rawValue.replace(/\D/g, "").slice(0, 14);
    const mask = getCpfCnpjMask(digits);
    const masked = applyMask(digits, mask, document.replace(/\D/g, ""));
    setDocument(masked);
  }

  function handleBack() {
    clearError();
    goToStep(step - 1);
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    clearError();

    const documentProblem = documentError(document);
    if (documentProblem) {
      showError(documentProblem, "document");
      return;
    }

    if (step < ETAPA_SENHA) {
      goToStep(step + 1);
      return;
    }

    const passwordProblem = passwordError(password);
    if (passwordProblem) {
      showError(passwordProblem, "password");
      return;
    }

    if (password !== confirmPassword) {
      showError("As senhas não coincidem.", "confirmPassword");
      return;
    }

    setTermsOpen(true);
  }

  const closeTerms = useCallback(() => {
    if (!submitting) setTermsOpen(false);
  }, [submitting]);

  async function handleAcceptTerms() {
    if (submitting) return;
    setSubmitting(true);
    try {
      const data = await register({
        name,
        email,
        document: document.replace(/\D/g, ""),
        password,
        // Versões dos textos exibidos nesta tela: o backend registra o aceite com elas e recusa
        // se não forem as vigentes.
        acceptedTermsVersion: TERMS_VERSION,
        acceptedPrivacyVersion: PRIVACY_VERSION,
        confirmsAdult,
      });

      startSession(data);
      navigate("/dashboard");
    } catch (err) {
      setTermsOpen(false);
      const message = err.message || "Não foi possível criar a conta. Tente novamente.";
      showError(message, campoDoErroDoServidor(err.message));
    } finally {
      setSubmitting(false);
    }
  }

  const errorMessage = error && (
    <p key={errorAttempt} id="register-error" ref={errorRef} className="register__error auth-error" role="alert" tabIndex={-1}>
      {error}
    </p>
  );

  return (
    <div className="register auth">
      <aside className="register__intro auth-bar">
        {phone ? (
          <div className="auth-top">
            {step === 0 ? (
              <Link to="/" className="auth-back">
                <VoltarIcon />
                Voltar
              </Link>
            ) : (
              <button type="button" className="auth-back" onClick={handleBack} disabled={submitting}>
                <VoltarIcon />
                Voltar
              </button>
            )}
            <img src={logo} alt="Control Finance" className="auth-brand" />
          </div>
        ) : (
          <div className="register__top">
            <Link to="/" className="register__back">
              <span aria-hidden="true">‹</span>
              <img src={logo} alt="" className="register__logo" />
              Voltar
            </Link>
          </div>
        )}

        {!phone && <div className="register__intro-body">
          <h1 className="register__title">
            Crie sua conta e comece a planejar
          </h1>
        </div>}
      </aside>

      <main className="register__panel auth-main">
        <form className="register__card auth-form" onSubmit={handleSubmit} aria-busy={submitting}>
          <div className="register__card-head auth-head">
            <FormTitle className="register__card-title auth-title">Criar conta</FormTitle>
            <p className="register__card-subtitle auth-subtitle">
              Já tem conta?{" "}
              <Link to="/loginemail" className="register__link auth-link">
                Entrar agora
              </Link>
            </p>
          </div>

          <div className="register__progress">
            <ol className="register__progress-bar" aria-hidden="true">
              {ETAPAS.map((etapa, index) => (
                <li
                  key={etapa}
                  className={index < step ? "register__progress-step--done" : index === step ? "register__progress-step--current" : undefined}
                />
              ))}
            </ol>
            <p className="register__progress-label" aria-live="polite">
              Etapa {step + 1} de {ETAPAS.length}
            </p>
          </div>

          <fieldset key={step} className={`register__step register__step--${direction}`}>
            <legend className="register__step-title">{ETAPAS[step]}</legend>

            {step === 0 && (
              <div className="register__field auth-field">
                <label htmlFor="register-document" className="register__field-label auth-label">CPF/CNPJ</label>
                <input
                  type="text"
                  ref={documentRef}
                  id="register-document"
                  name="document"
                  value={document}
                  onChange={handleDocumentChange}
                  className="register__input auth-input"
                  inputMode="numeric"
                  maxLength={CNPJ_MASK.length}
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="000.000.000-00 ou 00.000.000/0000-00"
                  {...fieldAria("document")}
                  required
                />
              </div>
            )}

            {step === 1 && (
              <>
                <div className="register__field auth-field">
                  <label htmlFor="register-name" className="register__field-label auth-label">Nome</label>
                  <input
                    type="text"
                    ref={nameRef}
                    id="register-name"
                    name="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="register__input auth-input"
                    autoComplete="name"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    {...fieldAria("name")}
                    required
                  />
                </div>

                <div className="register__field auth-field">
                  <label htmlFor="register-email" className="register__field-label auth-label">E-mail</label>
                  <input
                    type="email"
                    ref={emailRef}
                    id="register-email"
                    name="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="register__input auth-input"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    placeholder="exemplo@email.com"
                    {...fieldAria("email")}
                    required
                  />
                </div>
              </>
            )}

            {step === ETAPA_SENHA && (
              <>
                <input
                  type="email"
                  name="username"
                  value={email}
                  autoComplete="username"
                  className="visually-hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  readOnly
                />

                <div className="register__field auth-field">
                  <label htmlFor="register-password" className="register__field-label auth-label">Senha</label>
                  <div className="register__password-wrapper auth-password">
                    <input
                      type={showPassword ? "text" : "password"}
                      ref={passwordRef}
                      id="register-password"
                      name="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="register__input register__input--password auth-input"
                      autoComplete="new-password"
                      enterKeyHint="next"
                      {...fieldAria("password", "register-password-hint")}
                      required
                    />
                    <button
                      type="button"
                      className="register__password-toggle auth-visibility"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeSlashIcon /> : <EyeIcon />}
                    </button>
                  </div>
                  <span id="register-password-hint" className="register__field-hint auth-hint">
                    Mínimo de 8 caracteres, incluindo letras e números.
                  </span>
                </div>

                <div className="register__field auth-field">
                  <label htmlFor="register-confirm-password" className="register__field-label auth-label">Confirmar senha</label>
                  <div className="register__password-wrapper auth-password">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      ref={confirmPasswordRef}
                      id="register-confirm-password"
                      name="confirmPassword"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="register__input register__input--password auth-input"
                      autoComplete="new-password"
                      enterKeyHint="done"
                      {...fieldAria("confirmPassword")}
                      required
                    />
                    <button
                      type="button"
                      className="register__password-toggle auth-visibility"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={showConfirmPassword}
                    >
                      {showConfirmPassword ? <EyeSlashIcon /> : <EyeIcon />}
                    </button>
                  </div>
                </div>

                <label className="register__terms auth-check">
                  <input
                    type="checkbox"
                    checked={confirmsAdult}
                    onChange={(e) => setConfirmsAdult(e.target.checked)}
                    className="register__checkbox"
                    required
                  />
                  <span className="register__terms-text">Declaro que tenho 18 anos ou mais.</span>
                </label>

                <p className="register__privacy-note auth-note">
                  Seus dados são tratados como descrito na{" "}
                  <Link to="/politica-de-privacidade" className="register__link" target="_blank" rel="noopener noreferrer">
                    Política de privacidade
                  </Link>
                  : o que guardamos, com quem compartilhamos, por quanto tempo e como excluir. Conectar um banco
                  é opcional e pedido à parte, depois do cadastro.
                </p>
              </>
            )}
          </fieldset>

          <div className="register__actions auth-actions">
            {errorMessage}

            <div className="register__buttons">
              {!phone && step > 0 && (
                <Button type="button" variant="outline" className="register__previous" onClick={handleBack} disabled={submitting}>
                  Voltar
                </Button>
              )}
              <Button
                as="button"
                type="submit"
                variant="primary"
                size="md"
                className="register__submit auth-submit"
                disabled={submitting}
              >
                {step < ETAPA_SENHA ? "Continuar" : submitting ? "Criando conta..." : "Criar conta"}
              </Button>
            </div>
          </div>
        </form>
      </main>

      {termsOpen && (
        <TermsDialog submitting={submitting} onAccept={handleAcceptTerms} onClose={closeTerms} />
      )}
    </div>
  );
}
