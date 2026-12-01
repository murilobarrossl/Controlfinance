import { useId, useRef, useState } from "react";
import useModalBehavior from "../../../hooks/useModalBehavior.js";
import { CloseIcon } from "../../ui/icons/FeatureIcons.jsx";
import "./BottomSheet.css";

export default function BottomSheet({ open, title, onClose, children, footer }) {
  const panelRef = useRef(null);
  const titleId = useId();
  const [rendered, setRendered] = useState(open);
  useModalBehavior(open, onClose, panelRef);

  if (open && !rendered) setRendered(true);
  if (!rendered) return null;

  const closing = !open;
  return (
    <div className={`bottom-sheet${closing ? " bottom-sheet--closing" : ""}`}>
      <div className="bottom-sheet__scrim" onClick={closing ? undefined : onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className="bottom-sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        inert={closing || undefined}
        onAnimationEnd={(event) => {
          if (closing && event.target === event.currentTarget) setRendered(false);
        }}
      >
        <span className="bottom-sheet__handle" aria-hidden="true" />
        <header className="bottom-sheet__header">
          <h2 id={titleId} className="bottom-sheet__title">{title}</h2>
          <button type="button" className="bottom-sheet__close" onClick={onClose} aria-label="Fechar">
            <CloseIcon />
          </button>
        </header>
        <div className="bottom-sheet__body">{children}</div>
        {footer && <div className="bottom-sheet__footer">{footer}</div>}
      </div>
    </div>
  );
}
