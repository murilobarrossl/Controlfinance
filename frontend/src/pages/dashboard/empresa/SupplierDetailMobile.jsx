import { SectionHeader } from "../../../components/mobile/PageHeader/PageHeader.jsx";
import { Field, PaymentMethodListSection, TextButton } from "./RecordDetailParts.jsx";
import { BackLink } from "./EmployeeDetailMobile.jsx";
import "./RecordDetail.css";
import "./EmployeeDetailMobile.css";

export function SupplierBack() {
  return <BackLink to="/dashboard/fornecedores">Fornecedores</BackLink>;
}

export default function SupplierDetailMobile({ supplier, onDialog, paymentHandlers, loadPixKey, children }) {
  return (
    <div className="emp-m">
      <SupplierBack />

      <header className="emp-m__header">
        <h1 className="emp-m__name">{supplier.legalName}</h1>
        {supplier.tradeName && <p className="emp-m__role">{supplier.tradeName}</p>}
      </header>

      <section className="emp-m__card" aria-labelledby="sup-m-core">
        <SectionHeader id="sup-m-core" title="Dados cadastrais" action={<TextButton onClick={() => onDialog("core")}>Editar</TextButton>} />
        <dl className="emp-m__facts">
          <Field label="Nome ou razão social">{supplier.legalName}</Field>
          <Field label="Nome fantasia" muted={!supplier.tradeName}>
            {supplier.tradeName || "Não informado"}
          </Field>
          <Field label={supplier.documentType}>{supplier.documentMasked}</Field>
          <Field label="Categoria" muted={!supplier.category}>
            {supplier.category || "Não informada"}
          </Field>
        </dl>
      </section>

      <div className="emp-m__sections">
        <PaymentMethodListSection id="supplier-payment" payee={supplier} loadPixKey={loadPixKey} {...paymentHandlers} />
      </div>

      <div className="emp-m__actions">
        <button type="button" className="btn btn--outline btn--md record-detail__danger" onClick={() => onDialog("remove")}>
          Excluir
        </button>
      </div>

      {children}
    </div>
  );
}
