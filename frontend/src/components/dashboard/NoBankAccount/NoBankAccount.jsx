import { Link } from "react-router";
import Card from "../../ui/Card/Card.jsx";
import Button from "../../ui/Button/Button.jsx";
import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import SectionHeading from "../../ui/SectionHeading/SectionHeading.jsx";
import BankSyncStatus from "../BankSyncStatus/BankSyncStatus.jsx";
import { useAccount } from "../../../context/AccountContext.jsx";
import usePhoneLayout from "../../../hooks/usePhoneLayout.js";
import PageHeader from "../../mobile/PageHeader/PageHeader.jsx";
import "./NoBankAccount.css";

const SUBJECTS = {
  dashboard: ["Nenhum banco conectado", "Seu resumo financeiro aparece aqui quando você conecta um banco."],
  movements: ["Nenhuma movimentação encontrada", "Suas receitas e despesas aparecem aqui quando você conecta um banco."],
  cashflow: ["Nenhuma movimentação encontrada", "As entradas e saídas da empresa aparecem aqui quando você conecta um banco."],
  recurring: ["Nenhuma despesa recorrente encontrada", "As despesas recorrentes aparecem aqui quando você conecta um banco."],
  reports: ["Nenhuma transação encontrada", "Suas transações aparecem aqui quando você conecta um banco."],
  categories: ["Nenhum gasto por categoria", "Seus gastos por categoria aparecem aqui quando você conecta um banco."],
  investments: ["Nenhum investimento encontrado", "Seus investimentos e caixinhas aparecem aqui quando você conecta o banco em que estão."],
  taxes: ["Nenhum imposto encontrado", "Os impostos pagos pela empresa aparecem aqui quando você conecta um banco."],
  cards: ["Nenhum cartão encontrado", "Os cartões de crédito aparecem aqui quando você conecta o banco que os emitiu."],
};

const NO_ACCOUNT = ["Nenhuma conta encontrada", "Os bancos conectados ainda não têm uma conta disponível para consulta."];
const AUTHORIZING = ["Aguardando autorização do banco", "Conclua a autorização no banco para ver seus dados aqui."];
const AUTOMATIC_RETRY = "Uma nova tentativa é feita automaticamente.";
const SYNC_FAILED = ["Não foi possível sincronizar seus dados", AUTOMATIC_RETRY];
const SYNC_DELAYED = ["Sincronização atrasada", "As informações aparecem aqui assim que o banco terminar de enviá-las."];
// Falha ou atraso são internos: a recuperação é automática, então não há "Conectar banco" nesses estados.
const RECOVERING = new Set(["failed", "partial_failed", "delayed"]);

export default function NoBankAccount({ title, subject = "dashboard", actions }) {
  const { bankStatus: state } = useAccount();
  const phone = usePhoneLayout();
  const [emptyTitle, emptyText] = state === "failed" || state === "partial_failed" ? SYNC_FAILED
    : state === "delayed" ? SYNC_DELAYED
    : state === "authorizing" ? AUTHORIZING
    : state === "connected" && subject !== "cards" ? NO_ACCOUNT
    : SUBJECTS[subject] ?? SUBJECTS.dashboard;

  return (
    <div className="bank-empty">
      {title && (phone
        ? <PageHeader title={title} status={<BankSyncStatus />} actions={actions} />
        : <SectionHeading title={title} level={1} status={<BankSyncStatus />} />)}
      {state === "loading" || state === "syncing" ? <Skeleton width="100%" height="9rem" />
        : state === "error" ? (
          <Card className="bank-empty__card">
            <p className="bank-empty__title" role="alert">Não foi possível carregar seus bancos</p>
            <p className="bank-empty__text">{AUTOMATIC_RETRY}</p>
          </Card>
        ) : (
          <Card className="bank-empty__card">
            <p className="bank-empty__title">{emptyTitle}</p>
            <p className="bank-empty__text">{emptyText}</p>
            {!RECOVERING.has(state) && (
              <div className="bank-empty__actions">
                <Button as={Link} to="/conectar-banco" variant="primary" size="sm">Conectar banco</Button>
              </div>
            )}
          </Card>
        )}
    </div>
  );
}
