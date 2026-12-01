import { useState } from "react";
import BankSyncStatus from "../../../components/dashboard/BankSyncStatus/BankSyncStatus.jsx";
import { ChevronDownIcon } from "../../../components/ui/icons/FeatureIcons.jsx";
import PageHeader from "../../../components/mobile/PageHeader/PageHeader.jsx";
import BankSwitcher from "../../../components/mobile/BankSwitcher/BankSwitcher.jsx";
import PeriodPicker from "../../../components/mobile/PeriodPicker/PeriodPicker.jsx";
import Money from "../../../components/mobile/Money/Money.jsx";
import StateBlock from "../../../components/mobile/StateBlock/StateBlock.jsx";
import BottomSheet from "../../../components/mobile/BottomSheet/BottomSheet.jsx";
import { ListPager, OptionList } from "../../../components/mobile/ListControls/ListControls.jsx";
import ListRow, { ListRowSkeleton, RowGroup, RowList } from "../../../components/mobile/ListRow/ListRow.jsx";
import CategoryIcon from "../../../components/ui/CategoryIcon/CategoryIcon.jsx";
import { formatPercentage } from "../../../utils/financeMath.js";
import "./CategoriasMobile.css";

function SortAction({ value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const current = options.find((opt) => opt.value === value)?.label ?? options[0]?.label;
  return (
    <>
      <button type="button" className="cat-m__sort" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Ordenar categorias: ${current}. Alterar`}>
        {current}
        <ChevronDownIcon />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Ordenar por">
        <OptionList
          label="Ordenar categorias"
          options={options}
          value={value}
          onChange={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      </BottomSheet>
    </>
  );
}

export default function CategoriasMobile({
  period,
  onPeriodChange,
  periodPhrase,
  loading,
  error,
  breakdown,
  pagedBreakdown,
  totalCount,
  page,
  totalPages,
  onPage,
  sort,
  sortOptions,
  onSort,
  selectedCategory,
  onSelect,
  detail,
}) {
  const empty = !loading && breakdown.length === 0;

  return (
    <div className="categorias cat-m">
      <PageHeader title="Categorias" status={<BankSyncStatus />} actions={<BankSwitcher />} />

      <div className="cat-m__controls">
        <PeriodPicker period={period} onChange={onPeriodChange} />
      </div>

      {error ? (
        <StateBlock tone="error" role="alert" title={error} />
      ) : empty ? (
        <StateBlock title={`Nenhuma despesa ${periodPhrase}.`} />
      ) : (
        <>
          <RowGroup
            title="Despesas por categoria"
            surface
            className="cat-m__list"
            action={!loading && <SortAction value={sort} options={sortOptions} onChange={onSort} />}
          >
            {loading ? (
              <ListRowSkeleton count={5} dense />
            ) : (
              <RowList dense>
                {pagedBreakdown.map((item) => (
                  <ListRow
                    key={item.name}
                    leading={<CategoryIcon name={item.name} color={item.color} />}
                    title={item.name}
                    subtitle={`${formatPercentage(item.percentage)} das despesas`}
                    value={<Money value={item.value} />}
                    onClick={() => onSelect(item.name)}
                    selected={selectedCategory === item.name}
                  />
                ))}
              </RowList>
            )}

            {!loading && totalPages > 1 && (
              <ListPager
                label="Páginas de categorias"
                page={page}
                totalPages={totalPages}
                totalCount={totalCount}
                countLabel={totalCount === 1 ? "categoria" : "categorias"}
                onChange={onPage}
              />
            )}
          </RowGroup>

          {detail}
        </>
      )}
    </div>
  );
}
