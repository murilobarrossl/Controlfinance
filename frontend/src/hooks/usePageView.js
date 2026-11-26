import { useLocation, useNavigate } from "react-router";

// Guarda a seleção na entrada atual. Voltar de um detalhe recupera a tela que o abriu.
export default function usePageView(key, fallback) {
  const location = useLocation();
  const navigate = useNavigate();
  const value = location.state?.[key] ?? fallback;
  function select(next) {
    if (next === value) return;
    navigate(location.pathname + location.search + location.hash, {
      replace: true,
      preventScrollReset: true,
      state: { ...location.state, [key]: next },
    });
  }
  return [value, select];
}
