import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import PrivacyUpdateNotice from "../../components/dashboard/PrivacyUpdateNotice/PrivacyUpdateNotice.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { AccountProvider, useAccount } from "../../context/AccountContext.jsx";
import { DashboardHeaderSlotContext } from "../../context/DashboardHeaderContext.jsx";
import { logout as logoutRequest } from "../../api/auth.js";
import ErrorBoundary from "../../components/ErrorBoundary/ErrorBoundary.jsx";
import { PageLoading } from "../../pages/errors/ErrorPage.jsx";
import NavUserMenu from "../../components/dashboard/NavUserMenu/NavUserMenu.jsx";
import AccountSwitcher from "../../components/dashboard/AccountSwitcher/AccountSwitcher.jsx";
import ScopeSwitcher from "../../components/dashboard/ScopeSwitcher/ScopeSwitcher.jsx";
import BalanceSyncButton from "../../components/dashboard/BalanceSyncButton/BalanceSyncButton.jsx";
import Skeleton from "../../components/ui/Skeleton/Skeleton.jsx";
import Avatar from "../../components/ui/Avatar/Avatar.jsx";
import usePhoneLayout from "../../hooks/usePhoneLayout.js";
import useModalBehavior from "../../hooks/useModalBehavior.js";
import { MenuIcon, CloseIcon } from "../../components/ui/icons/FeatureIcons.jsx";
import { isBusinessHolder } from "../../utils/holder.js";
import { getNavigation } from "./navigation.js";
import logo from "../../assets/images/cflogobranco.svg";
import "../../styles/mobile-foundation.css";
import "./DashboardLayout.css";

const ACCOUNT_SCOPED_PATHS = new Set(["/dashboard", "/dashboard/receitas-despesas", "/dashboard/fluxo-de-caixa", "/dashboard/relatorios", "/dashboard/categorias", "/dashboard/despesas-recorrentes", "/dashboard/impostos"]);
const CARDS_PATH = "/dashboard/cartoes";

export default function DashboardLayout() {
  return (
    <AccountProvider>
      <DashboardLayoutContent />
    </AccountProvider>
  );
}

function DashboardLayoutContent() {
  const { user, logout } = useAuth();
  const {
    connections,
    connectionsStatus,
    connectionScopeGroups,
    effectiveConnectionScope,
    setSelectedConnection,
    notice,
    dismissNotice,
  } = useAccount();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const business = isBusinessHolder(user);
  const tabs = getNavigation(user);
  const [headerSlot, setHeaderSlot] = useState(null);
  const contentRef = useRef(null);
  const toolbarRef = useRef(null);
  const tabsRef = useRef(null);
  const tabsMeasuredRef = useRef(false);

  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isCardsTab = path === CARDS_PATH;
  const isInvestmentsTab = path === "/dashboard/investimentos";
  // Só abas do próprio titular: uma rota do outro ambiente cai no 404 sem seletor de conta por cima.
  const inNavigation = tabs.some((tab) => tab.to === path);
  // O detalhe do mês do Fluxo de caixa também é filtrado pela conta: o seletor mostra qual (só se a aba é do titular).
  const isCashMonth = /^\/dashboard\/fluxo-de-caixa\/mes\/[^/]+$/.test(path) && tabs.some((tab) => tab.to === "/dashboard/fluxo-de-caixa");
  const phone = usePhoneLayout();
  const toolbarInPage = phone && !isCardsTab;
  const showToolbar = !toolbarInPage && (isCashMonth || (inNavigation && (isCardsTab || isInvestmentsTab || ACCOUNT_SCOPED_PATHS.has(path))));

  // No desktop a barra fica na linha do título da aba, sobreposta ao topo da página; a largura
  // real dela (que muda com o nome da conta ou o seletor de Cartões) vira o espaço reservado ao
  // lado do título. Escrito direto no estilo, sem estado, pra não re-renderizar o painel.
  useEffect(() => {
    const content = contentRef.current;
    const toolbar = toolbarRef.current;
    if (!content) return undefined;
    if (!toolbar) {
      content.style.removeProperty("--dash-toolbar-space");
      content.style.removeProperty("--dash-toolbar-height");
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      const width = toolbar.offsetWidth;
      content.style.setProperty("--dash-toolbar-height", `${toolbar.offsetHeight}px`);
      content.style.setProperty("--dash-toolbar-space", width > 0 ? `calc(${width}px + 1.5rem)` : "0px");
    });
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [showToolbar]);

  useEffect(() => {
    const prefetch = () => {
      import("../../components/charts/AreaTrendChart.jsx");
      import("../../components/charts/CategoryDonutChart.jsx");
      import("../../pages/dashboard/DashboardHome/DashboardHome.jsx");
      import("../../pages/dashboard/Cartoes/Cartoes.jsx");
      import("../../pages/dashboard/ReceitasDespesas/ReceitasDespesas.jsx");
      import("../../pages/dashboard/Relatorios/Relatorios.jsx");
      import("../../pages/dashboard/Privacidade/Privacidade.jsx");
      if (!business) {
        import("../../pages/dashboard/Categorias/Categorias.jsx");
        import("../../pages/dashboard/Investimentos/Investimentos.jsx");
      } else {
        import("../../pages/dashboard/empresa/DashboardEmpresa.jsx");
        import("../../pages/dashboard/empresa/FolhaPagamento.jsx");
        import("../../pages/dashboard/empresa/Fornecedores.jsx");
      }
    };
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(prefetch);
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(prefetch, 1500);
    return () => clearTimeout(id);
  }, [business]);

  const sidebarRef = useRef(null);
  useModalBehavior(sidebarOpen, () => setSidebarOpen(false), sidebarRef);

  useEffect(() => {
    const sidebarWidth = window.matchMedia("(max-width: 56.25em)");
    const closeOnDesktop = () => {
      if (!sidebarWidth.matches) setSidebarOpen(false);
    };
    sidebarWidth.addEventListener("change", closeOnDesktop);
    return () => sidebarWidth.removeEventListener("change", closeOnDesktop);
  }, []);

  // Mantém o destino atual visível sem deslocar a página.
  useEffect(() => {
    const nav = tabsRef.current;
    if ((!business && !phone) || !nav) return undefined;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function updateEdges() {
      if (!phone) return;
      const end = nav.scrollWidth - nav.clientWidth;
      nav.dataset.fadeStart = String(nav.scrollLeft > 2);
      nav.dataset.fadeEnd = String(nav.scrollLeft < end - 2);
    }
    function revealActiveTab() {
      const active = nav.querySelector('[aria-current="page"]');
      if (phone) {
        nav.dataset.indicator = active ? "on" : "off";
        if (active) {
          nav.style.setProperty("--tab-x", `${active.offsetLeft}px`);
          nav.style.setProperty("--tab-w", `${active.offsetWidth}px`);
        }
      }
      if (active && nav.clientWidth > 0) {
        const bounds = nav.getBoundingClientRect();
        const tabBounds = active.getBoundingClientRect();
        const inset = phone ? 24 : 0;
        const delta = tabBounds.left - inset < bounds.left ? tabBounds.left - inset - bounds.left
          : tabBounds.right + inset > bounds.right ? tabBounds.right + inset - bounds.right
          : 0;
        const smooth = phone && tabsMeasuredRef.current && !reduceMotion;
        if (delta) nav.scrollBy({ left: delta, behavior: smooth ? "smooth" : "auto" });
      }
      updateEdges();
      if (phone && !tabsMeasuredRef.current) requestAnimationFrame(() => { nav.dataset.indicatorReady = "true"; });
      tabsMeasuredRef.current = phone;
    }
    revealActiveTab();
    document.fonts?.ready.then(revealActiveTab);
    const observer = new ResizeObserver(revealActiveTab);
    observer.observe(nav);
    nav.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      observer.disconnect();
      nav.removeEventListener("scroll", updateEdges);
    };
  }, [business, pathname, phone]);

  const layoutClass = `dashboard-layout${business ? " dashboard-layout--business" : ""}`;

  async function handleLogout() {
    try {
      await logoutRequest();
    } catch {
      // mesmo se a revogação falhar (ex: token já expirado), ainda limpamos a sessão local
    }
    logout();
    navigate("/loginemail", { replace: true });
  }

  return (
    <div className={layoutClass}>
      <header className="dashboard-nav">
        <button
          type="button"
          className="dashboard-nav__toggle"
          onClick={() => setSidebarOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={sidebarOpen}
        >
          <MenuIcon />
        </button>

        <img src={logo} alt="Control Finance" className="dashboard-nav__logo" />

        <nav ref={tabsRef} className="dashboard-nav__tabs" aria-label="Seções do painel">
          {tabs.map(({ label, to, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={phone ? () => window.scrollTo({ top: 0, behavior: "instant" }) : undefined}
              className={({ isActive }) =>
                `dashboard-nav__tab ${isActive ? "dashboard-nav__tab--active" : ""}`
              }
            >
              {label}
            </NavLink>
          ))}
          {phone && <span className="dashboard-nav__indicator" aria-hidden="true" />}
        </nav>

        <NavUserMenu user={user} onLogout={handleLogout} />
      </header>

      <div
        className={`dashboard-sidebar-overlay ${sidebarOpen ? "dashboard-sidebar-overlay--visible" : ""}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside ref={sidebarRef} id="dashboard-menu" inert={!sidebarOpen} tabIndex={-1}
        role={sidebarOpen ? "dialog" : undefined} aria-modal={sidebarOpen || undefined} aria-label="Menu do painel"
        className={`dashboard-sidebar ${sidebarOpen ? "dashboard-sidebar--open" : ""}`}>
        <div className="dashboard-sidebar__header">
          <img src={logo} alt="Control Finance" className="dashboard-sidebar__logo" />
          <button
            type="button"
            className="dashboard-sidebar__close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fechar menu"
          >
            <CloseIcon />
          </button>
        </div>

        <nav className="dashboard-sidebar__tabs" aria-label="Seções do painel">
          {tabs.map(({ label, to, end, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `dashboard-sidebar__tab ${isActive ? "dashboard-sidebar__tab--active" : ""}`
              }
            >
              {Icon && (
                <span className="dashboard-sidebar__tab-icon" aria-hidden="true">
                  <Icon />
                </span>
              )}
              <span className="dashboard-sidebar__tab-label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="dashboard-sidebar__profile">
          <Avatar name={user?.name} size="md" />
          <span className="dashboard-sidebar__profile-name">{user?.name || "Conta"}</span>
          <NavLink
            to="/dashboard/privacidade"
            onClick={() => setSidebarOpen(false)}
            className="dashboard-sidebar__privacy-link"
          >
            Privacidade e dados
          </NavLink>
          <button type="button" className="dashboard-sidebar__logout" onClick={handleLogout}>
            Sair
          </button>
        </div>
      </aside>

      <main ref={contentRef} className="dashboard-content">
        {showToolbar && (
          <div ref={toolbarRef} className="dashboard-toolbar">
            {isCardsTab ? (
              <div ref={setHeaderSlot} className="dashboard-toolbar__slot" />
            ) : isInvestmentsTab ? (
              connectionsStatus === "loading" && connections.length === 0 ? <Skeleton width="12rem" height="2.5rem" />
                : connections.length > 0 && <AccountSwitcher groups={connectionScopeGroups} activeScope={effectiveConnectionScope} onSelect={setSelectedConnection} />
            ) : (
              <ScopeSwitcher />
            )}
            {!isInvestmentsTab && !phone && <BalanceSyncButton />}
          </div>
        )}
        <PrivacyUpdateNotice />
        {notice && (
          <div className={`dashboard-notice dashboard-notice--${notice.tone}`} role="status">
            <p>{notice.text}</p>
            <button type="button" onClick={dismissNotice} aria-label="Fechar aviso">
              ×
            </button>
          </div>
        )}
        <DashboardHeaderSlotContext.Provider value={isCardsTab ? headerSlot : null}>
          <ErrorBoundary embedded resetKey={pathname}>
            <Suspense fallback={<PageLoading embedded />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </DashboardHeaderSlotContext.Provider>
      </main>
    </div>
  );
}
