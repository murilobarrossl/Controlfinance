import { useEffect, useState } from "react";
import { getCategories } from "../../../api/categories.js";
import { setTransactionDetails } from "../../../api/transactions.js";
import { isAbortError } from "../../../api/client.js";

export const UNKNOWN_CATEGORY = "__unknown__";

const EMPTY_FORM = { name: "", suffix: "", categoryId: "", categoryKnown: true, categoryTouched: false };

export default function useTransactionEdit({ enabled = true, refreshKey, onSaved }) {
  const [categories, setCategories] = useState([]);
  const [categoriesStatus, setCategoriesStatus] = useState("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Sem a lista de categorias, salvar só o nome apagaria a categoria do lançamento (o PUT grava o
  // categoryId que receber); por isso a edição só abre com a lista carregada, e falha não é engolida.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setCategoriesStatus((prev) => (prev === "ready" ? prev : "loading"));
    getCategories({ signal: controller.signal })
      .then((list) => {
        setCategories(list);
        setCategoriesStatus("ready");
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setCategoriesStatus((prev) => (prev === "ready" ? prev : "error"));
      });
    return () => controller.abort();
  }, [enabled, refreshKey, reloadKey]);

  function startEdit(t) {
    if (categoriesStatus !== "ready") return;
    const match = categories.find((c) => c.name === t.categoryName);
    // "Tipo|Titular" (transferências): só a parte principal é editável; o "|Titular" volta intacto ao salvar.
    const pipeIndex = t.name.indexOf("|");
    setEditForm({
      name: pipeIndex === -1 ? t.name : t.name.slice(0, pipeIndex).trim(),
      suffix: pipeIndex === -1 ? "" : t.name.slice(pipeIndex),
      categoryId: match ? match.id : t.categoryName ? UNKNOWN_CATEGORY : "",
      categoryKnown: !t.categoryName || Boolean(match),
      categoryTouched: false,
    });
    setEditingId(t.id);
    setSaveError("");
  }

  function cancelEdit() {
    if (saving) return;
    setEditingId(null);
    setSaveError("");
  }

  async function saveEdit(id) {
    if (saving) return;
    const name = editForm.name.trim();
    if (!name) {
      setSaveError("O nome não pode ficar vazio.");
      return;
    }
    if (name.includes("|")) {
      setSaveError("O nome não pode ter o caractere |.");
      return;
    }
    if (!editForm.categoryKnown && !editForm.categoryTouched) {
      setSaveError("Não encontramos a categoria atual deste lançamento. Escolha a categoria antes de salvar.");
      return;
    }
    setSaving(true);
    try {
      await setTransactionDetails(id, { name: `${name}${editForm.suffix}`, categoryId: editForm.categoryId || null });
      setEditingId(null);
      setSaveError("");
      onSaved?.();
    } catch (err) {
      setSaveError(err.message || "Não foi possível salvar a edição. Tente de novo.");
    } finally {
      setSaving(false);
    }
  }

  function handleEditKeyDown(e, id) {
    if (e.key === "Enter") {
      e.preventDefault();
      saveEdit(id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
    }
  }

  return {
    categoriesStatus,
    reloadCategories: () => setReloadKey((k) => k + 1),
    editingId,
    edit: { editForm, setEditForm, startEdit, cancelEdit, saveEdit, handleEditKeyDown, saving, saveError, categories },
  };
}
