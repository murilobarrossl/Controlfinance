import { useRef } from "react";
import { Link } from "react-router";
import Skeleton from "../../../components/ui/Skeleton/Skeleton.jsx";
import { PlusIcon } from "../../../components/ui/icons/FeatureIcons.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import SummaryCard, { SummaryGrid } from "../../../components/mobile/SummaryCard/SummaryCard.jsx";
import { ListRowSkeleton } from "../../../components/mobile/ListRow/ListRow.jsx";
import { ListPager, SearchField } from "../../../components/mobile/ListControls/ListControls.jsx";
import usePageTitle from "../../../hooks/usePageTitle.js";
import { paymentMethodLabel } from "../../../utils/employees.js";
import "./FolhaPagamentoMobile.css";

function Row({ supplier }) {
  const meta = [supplier.tradeName, supplier.category].filter(Boolean).join(" · ");
  const method = paymentMethodLabel(supplier);
  return (
    <li className="folha-m__item">
      <Link to={`/dashboard/fornecedores/${supplier.id}`} className="folha-m__row-link" aria-label={supplier.legalName} />
      <span className="folha-m__text">
        <span className="folha-m__name">
          <span className="folha-m__name-text">{supplier.legalName}</span>
        </span>
        {meta && <span className="folha-m__meta">{meta}</span>}
      </span>
      {method !== "—" && (
        <span className="folha-m__end">
          <span className="folha-m__paid folha-m__paid--note">
            <span className="visually-hidden">Forma de pagamento: </span>
            {method}
          </span>
        </span>
      )}
    </li>
  );
}

export default function FornecedoresMobile({
  title,
  onRegister,
  summary,
  summaryError,
  searchInput,
  onSearchInput,
  hasRecords,
  noSuppliersAtAll,
  listError,
  shown,
  loaded,
  refreshing,
  items,
  totalCount,
  totalPages,
  page,
  onPage,
}) {
  usePageTitle(title);
  const listRef = useRef(null);

  function goToPage(next) {
    onPage(next);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <div className="folha-m">
      <PageHeader title={title}>
        <button type="button" className="folha-m__add" onClick={onRegister}>
          <PlusIcon />
          Cadastrar fornecedor
        </button>
      </PageHeader>

      {summaryError ? (
        <p className="folha-m__error" role="alert">{summaryError}</p>
      ) : (
        <SummaryGrid aria-busy={!summary}>
          <SummaryCard label="Fornecedores cadastrados">
            {summary ? <span className="m-summary-card__count">{summary.totalCount}</span> : <Skeleton width="2.5rem" height="1.25rem" />}
          </SummaryCard>
        </SummaryGrid>
      )}

      <section className="m-panel" ref={listRef} aria-labelledby="fornecedores-m-list-title">
        <h2 id="fornecedores-m-list-title" className="m-panel__title">Fornecedores</h2>

        {hasRecords && (
          <div className="folha-m__tools">
            <SearchField
              value={searchInput}
              onChange={onSearchInput}
              label="Buscar fornecedor por nome, razão social ou nome fantasia"
              placeholder="Buscar por nome ou razão social"
            />
          </div>
        )}

        <div className={`folha-m__rows-wrap${refreshing ? " folha-m__rows-wrap--refreshing" : ""}`} aria-busy={!loaded}>
          {listError ? (
            <StateBlock tone="error" role="alert" title={listError} />
          ) : !shown ? (
            <ListRowSkeleton count={4} leading={false} />
          ) : items.length === 0 ? (
            <StateBlock title={noSuppliersAtAll ? "Nenhum fornecedor cadastrado." : "Nenhum fornecedor encontrado com essa busca."} />
          ) : (
            <ul className="folha-m__rows">
              {items.map((supplier) => (
                <Row key={supplier.id} supplier={supplier} />
              ))}
            </ul>
          )}
        </div>

        {!listError && shown && totalCount > 0 && (
          <ListPager
            label="Páginas de fornecedores"
            page={page}
            totalPages={totalPages}
            totalCount={totalCount}
            countLabel={totalCount === 1 ? "fornecedor" : "fornecedores"}
            loading={!loaded}
            onChange={goToPage}
          />
        )}
      </section>
    </div>
  );
}
