import { Link } from "react-router";
import Card from "../../ui/Card/Card.jsx";
import Button from "../../ui/Button/Button.jsx";
import Skeleton from "../../ui/Skeleton/Skeleton.jsx";
import SectionHeading from "../../ui/SectionHeading/SectionHeading.jsx";
import { useAccount } from "../../../context/AccountContext.jsx";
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
const SYNCING = ["Sincronizando seus dados", "As informações aparecem aqui assim que o banco terminar de enviá-las."];
const AUTHORIZING = ["Aguardando autorização do banco", "Conclua a autorização no banco para ver seus dados aqui."];
const SYNC_FAILED = ["Não foi possível sincronizar seus dados", "Uma nova tentativa é feita automaticamente. Se persistir, conecte o banco novamente."];

export default function NoBankAccount({ title, subject = "dashboard" }) {
  const { bankStatus: state, bumpDataRefresh } = useAccount();
  const [emptyTitle, emptyText] = state === "syncing" ? SYNCING
    : state === "failed" ? SYNC_FAILED
    : state === "authorizing" ? AUTHORIZING
    : state === "connected" && subject !== "cards" ? NO_ACCOUNT
    : SUBJECTS[subject] ?? SUBJECTS.dashboard;

  return (
    <div className="bank-empty">
      {title && <SectionHeading title={title} level={1} />}
      {state === "loading" ? <Skeleton width="100%" height="9rem" />
        : state === "error" ? (
          <Card className="bank-empty__card">
            <p className="bank-empty__title" role="alert">Não foi possível carregar seus bancos</p>
            <div className="bank-empty__actions">
              <Button as="button" type="button" variant="outline" size="sm" onClick={bumpDataRefresh}>Tentar novamente</Button>
            </div>
          </Card>
        ) : (
          <Card className="bank-empty__card">
            <p className="bank-empty__title" role={state === "syncing" ? "status" : undefined}>{emptyTitle}</p>
            <p className="bank-empty__text">{emptyText}</p>
            {state !== "syncing" && (
              <div className="bank-empty__actions">
                <Button as={Link} to="/conectar-banco" variant="primary" size="sm">Conectar banco</Button>
              </div>
            )}
          </Card>
        )}
    </div>
  );
}
