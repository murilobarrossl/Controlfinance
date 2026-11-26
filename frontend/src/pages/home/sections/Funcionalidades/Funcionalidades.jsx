import usePhoneLayout from "../../../../hooks/usePhoneLayout.js";
import SectionHeading from "../../../../components/ui/SectionHeading/SectionHeading.jsx";
import {
  WalletIcon,
  SyncIcon,
  TargetIcon,
  ChartIcon,
  BuildingIcon,
  CardIcon,
  BellIcon,
  ExportIcon,
  HistoryIcon,
  ShieldIcon,
} from "../../../../components/ui/icons/FeatureIcons.jsx";
import useReveal from "../../useReveal.js";
import "./Funcionalidades.css";

const GRUPOS = [
  {
    titulo: "Conexão com o banco",
    nota:
      "A senha do seu banco não passa por nós. Guardamos só o necessário para o painel, cifrado, e você pode baixar ou apagar tudo quando quiser.",
    itens: [
      {
        titulo: "Sincronização bancária",
        descricao: "Conexão via Open Finance com suas contas e cartões",
        Icon: SyncIcon,
      },
      {
        titulo: "Controle de cartões",
        descricao: "Acompanhe faturas, limites e gastos por cartão em um só lugar",
        Icon: CardIcon,
      },
      {
        titulo: "Lembretes de vencimento",
        descricao: "Avisos por e-mail das contas pendentes que estão perto de vencer",
        Icon: BellIcon,
      },
    ],
  },
  {
    titulo: "Organização do dinheiro",
    itens: [
      {
        titulo: "Gestão de receitas e despesas",
        descricao: "Categorize e monitore cada movimentação financeira com precisão e clareza",
        Icon: WalletIcon,
      },
      {
        titulo: "Histórico financeiro",
        descricao: "Extrato importado automaticamente dos bancos conectados, com filtros por mês e categoria",
        Icon: HistoryIcon,
      },
      {
        titulo: "Relatórios e dashboards",
        descricao: "Visualizações detalhadas do seu patrimônio, fluxo de caixa e tendências de gastos",
        Icon: ChartIcon,
      },
      {
        titulo: "Planejamentos e metas",
        descricao: "Defina objetivos financeiros e acompanhe sua evolução com barras de progresso",
        Icon: TargetIcon,
      },
    ],
  },
  {
    titulo: "Pessoa física, empresa e seus dados",
    itens: [
      {
        titulo: "Suporte a pessoa física e jurídica",
        descricao: "Estrutura adaptável para organização pessoal e gestão financeira de pequenos negócios",
        Icon: BuildingIcon,
      },
      {
        titulo: "Seus dados, seu controle",
        descricao: "Baixe uma cópia de tudo que guardamos, desconecte bancos e exclua a conta direto no painel",
        Icon: ExportIcon,
      },
    ],
  },
];

const PASSOS = [
  "A autorização acontece no banco. Sua senha fica com ele.",
  "O histórico das contas e dos cartões chega pelo Open Finance.",
  "Consulte as movimentações por mês ou categoria.",
];

const ITENS_CELULAR = [
  { titulo: "Cartões", descricao: "Confira fatura, gastos e limite de cada cartão.", Icon: CardIcon },
  { titulo: "Vencimentos", descricao: "Receba por e-mail os lembretes das contas a vencer.", Icon: BellIcon },
  {
    titulo: "Organização para PF e PJ",
    descricao: "Acompanhe receitas, despesas e patrimônio nos relatórios. Use as metas para planejar os próximos passos das suas finanças ou do seu negócio.",
    Icon: ChartIcon,
  },
];

function FuncionalidadesCelular() {
  const [flowRef, reveal] = useReveal();
  return (
    <section id="funcionalidades" className="funcionalidades">
      <SectionHeading title="Funcionalidades" />
      <article ref={flowRef} className="funcionalidades__flow" data-reveal={reveal}>
        <div className="funcionalidades__flow-head">
          <span className="funcionalidades__chip" aria-hidden="true"><SyncIcon /></span>
          <h3>Suas contas conectadas</h3>
        </div>
        <ol className="funcionalidades__steps">
          {PASSOS.map((passo) => (
            <li key={passo}>{passo}</li>
          ))}
        </ol>
        <p className="funcionalidades__trust">
          <ShieldIcon />
          <span>Os dados do painel são cifrados e você pode baixá-los, desconectar bancos ou excluir sua conta.</span>
        </p>
      </article>
      <ul className="funcionalidades__bento">
        {ITENS_CELULAR.map(({ titulo, descricao, Icon }) => (
          <li key={titulo}>
            <span className="funcionalidades__chip" aria-hidden="true"><Icon /></span>
            <div>
              <h3>{titulo}</h3>
              <p>{descricao}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Funcionalidades() {
  const phone = usePhoneLayout();
  if (phone) return <FuncionalidadesCelular />;
  return (
    <section id="funcionalidades" className="funcionalidades">
      <SectionHeading title="Funcionalidades" />

      <div className="funcionalidades__groups">
        {GRUPOS.map(({ titulo, nota, itens }) => (
          <div key={titulo} className="funcionalidades__group">
            <div className="funcionalidades__group-head">
              <h3 className="funcionalidades__group-title">{titulo}</h3>
              {nota && (
                <p className="funcionalidades__note">
                  <ShieldIcon />
                  <span>{nota}</span>
                </p>
              )}
            </div>
            <ul className="funcionalidades__list">
              {itens.map(({ titulo: itemTitulo, descricao, Icon }) => (
                <li key={itemTitulo} className="funcionalidades__item">
                  <span className="funcionalidades__icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <div>
                    <h4 className="funcionalidades__item-title">{itemTitulo}</h4>
                    <p className="funcionalidades__item-desc">{descricao}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
