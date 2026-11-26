import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext.jsx";
import { confirmEmailVerification } from "../../api/auth.js";
import Button from "../../components/ui/Button/Button.jsx";
import logo from "../../assets/images/cflogobranco.svg";
import usePageTitle from "../../hooks/usePageTitle.js";
import "../errors/ErrorPage.css";

const TITLES = {
  loading: "Confirmando e-mail…",
  done: "E-mail confirmado",
  invalid: "Link inválido ou expirado",
};

export default function VerificarEmail() {
  usePageTitle("Confirmar e-mail");
  const { status, isAuthenticated, retrySession } = useAuth();
  const [state, setState] = useState("loading");
  const [message, setMessage] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (status === "loading" || started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    window.history.replaceState(null, "", window.location.pathname);
    if (!token) {
      setState("invalid");
      return;
    }
    confirmEmailVerification(token)
      .then(() => {
        setState("done");
        if (status === "authenticated") retrySession();
      })
      .catch((err) => {
        setMessage(err.message || "");
        setState("invalid");
      });
  }, [status, retrySession]);

  return (
    <main className="error-page" aria-busy={state === "loading"}>
      <img className="error-page__logo" src={logo} alt="Control Finance" />
      <div className="error-page__content">
        <h1 className="error-page__title">{TITLES[state]}</h1>
        {state === "invalid" && message && <p className="error-page__description">{message}</p>}
        {state !== "loading" && (
          <div className="error-page__actions error-page__actions--single">
            <Button as={Link} to={isAuthenticated ? (state === "done" ? "/conectar-banco" : "/dashboard") : "/loginemail"}>
              {isAuthenticated ? (state === "done" ? "Conectar banco" : "Voltar ao Dashboard inteligente") : "Entrar"}
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
