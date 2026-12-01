import { useState } from "react";
import MonthNavigator from "../../ui/MonthNavigator/MonthNavigator.jsx";
import { ChevronDownIcon } from "../../ui/icons/FeatureIcons.jsx";
import BottomSheet from "../BottomSheet/BottomSheet.jsx";
import "./PeriodPicker.css";

export default function PeriodPicker({ period, onChange, monthOnly = false, label, children }) {
  const [open, setOpen] = useState(false);
  const text = label ?? period.label;
  return (
    <>
      <button type="button" className="m-period-picker" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Período: ${text}. Alterar`}>
        {text}
        <ChevronDownIcon />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Período">
        <div className="m-period-picker__sheet">
          {children ?? <MonthNavigator period={period} onChange={onChange} monthOnly={monthOnly} />}
        </div>
      </BottomSheet>
    </>
  );
}
