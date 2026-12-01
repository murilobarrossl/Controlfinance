import { useState } from "react";
import BottomSheet from "../../../components/mobile/BottomSheet/BottomSheet.jsx";
import { ChevronDownIcon } from "../../../components/ui/icons/FeatureIcons.jsx";
import { UNKNOWN_CATEGORY } from "./useTransactionEdit.js";
import "./TransactionEditSheet.css";

export default function TransactionEditSheet({ transaction, edit }) {
  const { editForm, setEditForm, cancelEdit, saveEdit, handleEditKeyDown, saving, saveError, categories } = edit;
  const open = Boolean(transaction);
  const [last, setLast] = useState(transaction);
  if (transaction && transaction !== last) setLast(transaction);
  const shown = transaction ?? last;
  const errorId = "rel-m-edit-error";
  return (
    <BottomSheet
      open={open}
      onClose={cancelEdit}
      title="Editar lançamento"
      footer={
        <>
          <button type="button" className="btn btn--secondary btn--md" onClick={cancelEdit} disabled={saving}>
            Cancelar
          </button>
          <button type="button" className="btn btn--primary btn--md" onClick={() => shown && saveEdit(shown.id)} disabled={saving} aria-busy={saving || undefined}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      {shown && (
        <div className="rel-m__edit">
          <label className="rel-m__field">
            <span className="rel-m__field-label">Nome</span>
            <input
              type="text"
              className="rel-m__input"
              value={editForm.name}
              enterKeyHint="done"
              aria-invalid={Boolean(saveError) || undefined}
              aria-describedby={saveError ? errorId : undefined}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleEditKeyDown(e, shown.id)}
              disabled={saving}
            />
            {editForm.suffix && <span className="rel-m__field-hint">{editForm.suffix.slice(1).trim()}</span>}
          </label>
          <label className="rel-m__field">
            <span className="rel-m__field-label">Categoria</span>
            <span className="rel-m__select">
              <select
                className="rel-m__input"
                value={editForm.categoryId}
                disabled={saving}
                onChange={(e) => setEditForm({ ...editForm, categoryId: e.target.value, categoryTouched: true })}
              >
                {!editForm.categoryKnown && (
                  <option value={UNKNOWN_CATEGORY} disabled>
                    Categoria atual não encontrada
                  </option>
                )}
                <option value="">Sem categoria</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDownIcon />
            </span>
          </label>
          {saveError && (
            <p id={errorId} className="rel-m__error" role="alert">
              {saveError}
            </p>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
