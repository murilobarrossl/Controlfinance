import { useEffect, useRef, useState } from "react";
import usePhoneLayout from "../../../../hooks/usePhoneLayout.js";
import SectionHeading from "../../../../components/ui/SectionHeading/SectionHeading.jsx";
import { PLANS, formatPrice, splitPrice } from "../../../../utils/pricing.js";
import "./Planos.css";

const { monthly, quarterly, annual } = PLANS;

const PLAN_CARDS = [
  {
    plan: monthly,
    billingNote: "Cobrado mensalmente",
    benefits: [
      "Relatórios e dashboards.",
      "Planejamentos e metas.",
      "Sincronização bancária.",
      "Suporte a PF e PJ",
      "Gestão de receitas e despesas.",
    ],
  },
  {
    plan: quarterly,
    billingNote: `Cobrado ${formatPrice(quarterly.totalPrice)} a cada 3 meses`,
    benefitsTitle: "Todos os benefícios do mensal e mais:",
    benefits: [`${quarterly.discountPercent}% de economia`, "Suporte prioritário"],
    extraNotes: [
      `Economia de ${formatPrice(quarterly.savingsPerPeriod)} a cada 3 meses em relação ao mensal`,
    ],
  },
  {
    plan: annual,
    billingNote: `Cobrado ${formatPrice(annual.totalPrice)}/ano`,
    benefitsTitle: "Todos os benefícios do trimestral e mais:",
    benefits: [`${annual.discountPercent}% de economia`, "Suporte prioritário com respostas mais rápidas"],
    extraNotes: [`Economia de ${formatPrice(annual.savingsPerPeriod)} por ano em relação ao mensal`],
  },
];

const semPonto = (texto) => texto.replace(/\.$/, "");

function SetaIcon({ direcao }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direcao === "anterior" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

function PlanosCelular() {
  const trackRef = useRef(null);
  const [ativo, setAtivo] = useState(0);
  const total = PLAN_CARDS.length;

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof IntersectionObserver === "undefined") return undefined;
    const slides = Array.from(track.children);
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setAtivo(slides.indexOf(entry.target));
        });
      },
      { root: track, threshold: 0.6 }
    );
    slides.forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, []);

  function irPara(index) {
    const slide = trackRef.current?.children[index];
    if (!slide) return;
    const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    slide.scrollIntoView({ behavior: reduzir ? "auto" : "smooth", inline: "start", block: "nearest" });
  }

  return (
    <section id="planos" className="planos">
      <SectionHeading title="Planos" />
      <p className="planos__availability">Contratação em breve</p>
      <div className="planos__carousel" role="region" aria-roledescription="carrossel" aria-label="Planos">
        <ul className="planos__track" ref={trackRef}>
          {PLAN_CARDS.map(({ plan, billingNote, benefitsTitle, benefits, extraNotes }, index) => {
            const price = splitPrice(plan.monthlyPrice);
            return (
              <li key={plan.id} className="planos__slide" aria-roledescription="slide" aria-label={`${index + 1} de ${total}: ${plan.name}`}>
                <article className="planos__plan">
                  <div className="planos__plan-top">
                    <h3 className="planos__plan-name">{plan.name}</h3>
                    <p className="planos__price">
                      {price.integer}
                      <span className="planos__price-cents">{price.cents}</span>
                      <span className="planos__price-period">/mês</span>
                    </p>
                    <p className="planos__billing-note">{billingNote}</p>
                  </div>
                  {benefitsTitle && <p className="planos__benefits-title">{benefitsTitle}</p>}
                  <ul className="planos__benefits">
                    {benefits.map((benefit) => (
                      <li key={benefit}>{semPonto(benefit)}</li>
                    ))}
                  </ul>
                  {extraNotes?.map((note) => (
                    <p key={note} className="planos__extra-note">{note}</p>
                  ))}
                </article>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="planos__controls">
        <button type="button" className="planos__arrow" onClick={() => irPara(ativo - 1)} disabled={ativo === 0} aria-label="Plano anterior">
          <SetaIcon direcao="anterior" />
        </button>
        <div className="planos__dots">
          {PLAN_CARDS.map(({ plan }, index) => (
            <button
              key={plan.id}
              type="button"
              className={`planos__dot ${index === ativo ? "planos__dot--active" : ""}`}
              onClick={() => irPara(index)}
              aria-label={`Ver plano ${plan.name}`}
              aria-current={index === ativo ? "true" : undefined}
            />
          ))}
        </div>
        <button type="button" className="planos__arrow" onClick={() => irPara(ativo + 1)} disabled={ativo === total - 1} aria-label="Próximo plano">
          <SetaIcon direcao="proximo" />
        </button>
      </div>
    </section>
  );
}

export default function Planos() {
  const phone = usePhoneLayout();
  if (phone) return <PlanosCelular />;
  return (
    <section id="planos" className="planos">
      <SectionHeading title="Planos" />
      <div className="planos__grid">
        {PLAN_CARDS.map(({ plan, billingNote, benefitsTitle, benefits, extraNotes }) => {
          const price = splitPrice(plan.monthlyPrice);
          return (
            <div key={plan.id} className="planos__card">
              <div className="planos__card-head">
                <h3 className="planos__plan-name">{plan.name}</h3>
              </div>

              <p className="planos__price">
                {price.integer}
                <span className="planos__price-cents">{price.cents}</span>
                <span className="planos__price-period">/mês</span>
              </p>
              <p className="planos__billing-note">{billingNote}</p>

              {benefitsTitle && <p className="planos__benefits-title">{benefitsTitle}</p>}
              <ul className="planos__benefits">
                {benefits.map((benefit) => (
                  <li key={benefit}>{benefit}</li>
                ))}
              </ul>

              {extraNotes?.map((note) => (
                <p key={note} className="planos__extra-note">
                  {note}
                </p>
              ))}

              {/* Não existe checkout nem cobrança no sistema ainda: o botão não pode sugerir uma
                  contratação que não acontece (CDC arts. 30 e 37; Decreto 7.962/2013 art. 4º). */}
              <button className="planos__cta" type="button" disabled>
                Contratação em breve
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
