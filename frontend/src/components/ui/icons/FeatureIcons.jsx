const BASE_PROPS = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

export function WalletIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1H3V7z" />
      <rect x="3" y="8" width="18" height="11" rx="2" />
      <circle cx="17" cy="13.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function InfoIcon() {
  return (
    <svg {...BASE_PROPS}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <circle cx="12" cy="7.75" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SyncIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4" />
      <path d="M20 12a8 8 0 0 1-14 5.3M4 20v-4h4" />
    </svg>
  );
}

export function TargetIcon() {
  return (
    <svg {...BASE_PROPS}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ChartIcon() {
  return (
    <svg {...BASE_PROPS} strokeWidth={2.4}>
      <path d="M4 20V10M12 20V4M20 20v-7" />
    </svg>
  );
}

export function BuildingIcon() {
  return (
    <svg {...BASE_PROPS}>
      <rect x="4" y="3" width="10" height="18" rx="1" />
      <rect x="14" y="9" width="6" height="12" rx="1" />
      <path d="M7 7h1M11 7h1M7 11h1M11 11h1M7 15h1M11 15h1" />
    </svg>
  );
}

export function CardIcon() {
  return (
    <svg {...BASE_PROPS}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 9h18" />
      <path d="M6 14h4M6 16.5h6" />
    </svg>
  );
}

export function BellIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 14 6 10z" />
      <path d="M9.5 18.5a2.5 2.5 0 0 0 5 0" />
    </svg>
  );
}

export function ExportIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 19h16" />
    </svg>
  );
}

export function HistoryIcon() {
  return (
    <svg {...BASE_PROPS}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l3 2" />
      <path d="M8 2h8" />
    </svg>
  );
}

export function TrendUpIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}

export function TrendDownIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M3 7l6 6 4-4 8 8" />
      <path d="M15 17h6v-6" />
    </svg>
  );
}

export function ShieldIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

export function ChevronDownIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M5.70711 9.71069C5.31658 10.1012 5.31658 10.7344 5.70711 11.1249L10.5993 16.0123C11.3805 16.7927 12.6463 16.7924 13.4271 16.0117L18.3174 11.1213C18.708 10.7308 18.708 10.0976 18.3174 9.70708C17.9269 9.31655 17.2937 9.31655 16.9032 9.70708L12.7176 13.8927C12.3271 14.2833 11.6939 14.2832 11.3034 13.8927L7.12132 9.71069C6.7308 9.32016 6.09763 9.32016 5.70711 9.71069Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function MoreIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}

export function MenuIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg {...BASE_PROPS} width="14" height="14" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </svg>
  );
}

export function PiggyBankIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M5 11a6 5 0 0 1 6-5h2a6 5 0 0 1 5.6 3.2L21 9v3l-2 .8A6 5 0 0 1 16 15.6V19h-2.5v-2.2h-3V19H8v-3.3A6 5 0 0 1 5 11z" />
      <path d="M5 11H3.5" />
      <path d="M10 6.2V5h3v1" />
      <circle cx="15.5" cy="10" r="0.6" fill="currentColor" />
    </svg>
  );
}

export function BoxIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M3 8l9-4 9 4-9 4-9-4z" />
      <path d="M3 8v8l9 4 9-4V8" />
      <path d="M12 12v8" />
    </svg>
  );
}

export function CoinsIcon() {
  return (
    <svg {...BASE_PROPS}>
      <ellipse cx="9" cy="7" rx="5" ry="2.5" />
      <path d="M4 7v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7" />
      <path d="M10 15.4c.9 1.2 3 2.1 5 2.1 2.8 0 5-1.1 5-2.5v-4c0-1.2-1.6-2.2-3.8-2.4" />
      <path d="M14 13.6c.6.3 1.6.5 2 .5" />
    </svg>
  );
}

export function LandmarkIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M3.5 9 12 4l8.5 5" />
      <path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7" />
      <path d="M4 20h16" />
    </svg>
  );
}

export function HomeIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6 9v11h12V9" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

export function LeafIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M6 18c-1-7 3.5-12.5 13-13 .5 9.5-5 14-12 13.5" />
      <path d="M5 20c2.5-4.5 5.5-7.5 9.5-9.5" />
    </svg>
  );
}

export function PieChartIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M11 4a8 8 0 1 0 9 9h-9V4z" />
      <path d="M14.5 3.5a6.5 6.5 0 0 1 6 6h-6v-6z" />
    </svg>
  );
}

export function CandlestickIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M8 4v3M8 15v5M16 4v4M16 16v4" />
      <rect x="6" y="7" width="4" height="8" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </svg>
  );
}

export function LayoutIcon() {
  return (
    <svg {...BASE_PROPS}>
      <rect x="4" y="4" width="7" height="9" rx="1" />
      <rect x="13" y="4" width="7" height="5" rx="1" />
      <rect x="13" y="11" width="7" height="9" rx="1" />
      <rect x="4" y="15" width="7" height="5" rx="1" />
    </svg>
  );
}

export function UsersIcon() {
  return (
    <svg {...BASE_PROPS}>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M15.5 4.9a3.25 3.25 0 0 1 0 6.2" />
      <path d="M17.5 14.8c1.6.7 2.7 2.3 3 4.7" />
    </svg>
  );
}

export function CashFlowIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M8 20V5M4.5 8.5 8 5l3.5 3.5" />
      <path d="M16 4v15M12.5 15.5 16 19l3.5-3.5" />
    </svg>
  );
}

export function TaxIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M6 3.5h12v17l-2.5-1.5-2 1.5-1.5-1.5-1.5 1.5-2-1.5L6 20.5z" />
      <path d="M9.5 14.5l5-5" />
      <circle cx="10" cy="10" r="0.9" />
      <circle cx="14" cy="14" r="0.9" />
    </svg>
  );
}

export function ReportIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M6 3.5h8l4 4v13H6z" />
      <path d="M14 3.5v4h4" />
      <path d="M9 12h6M9 15h6M9 18h3.5" />
    </svg>
  );
}

export function SidebarIcon() {
  return (
    <svg {...BASE_PROPS}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15" />
    </svg>
  );
}

export function UtensilsIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M7 3.5v17M4.5 3.5V8a2.5 2.5 0 0 0 5 0V3.5" />
      <path d="M17 20.5v-17c-2.2 1-3.5 3.6-3.5 7v3h3.5" />
    </svg>
  );
}

export function CarIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4 16v-4l2-5.5h12L20 12v4" />
      <rect x="3.5" y="12" width="17" height="5" rx="1.5" />
      <path d="M6 17v2.5M18 17v2.5" />
      <circle cx="7.5" cy="14.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="14.5" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PlaneIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M10.5 13.5 4 11l1.5-1.5 7 .5 4-4.5c.8-.8 2.2-.8 2.5 0 .3.3.3 1.7-.5 2.5L14 12l.5 7L13 20.5l-2.5-6.5" />
      <path d="M7 17l-2.5-.5L4 18l3 1.5" />
    </svg>
  );
}

export function HeartPulseIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
      <path d="M7 12.5h2.5l1.5-2 2 4 1.5-2H17" />
    </svg>
  );
}

export function DropletIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" />
      <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" />
    </svg>
  );
}

export function TicketIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4 7.5a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4z" />
      <path d="M14.5 6.5v2M14.5 11v2M14.5 15.5v2" />
    </svg>
  );
}

export function BookIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M12 6.5C10.5 5.2 8 4.5 4.5 4.5v13c3.5 0 6 .7 7.5 2 1.5-1.3 4-2 7.5-2v-13c-3.5 0-6 .7-7.5 2z" />
      <path d="M12 6.5v13" />
    </svg>
  );
}

export function BagIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M5.5 8h13l-1 12h-11z" />
      <path d="M9 10V7a3 3 0 0 1 6 0v3" />
    </svg>
  );
}

export function WrenchIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M14.5 4a4.5 4.5 0 0 0-4.2 6.1L4.5 16a1.8 1.8 0 0 0 2.5 2.5l5.9-5.8A4.5 4.5 0 0 0 19 8.5l-2.7 2.7-2.5-.6-.6-2.5L15.9 5.4A4.5 4.5 0 0 0 14.5 4z" />
    </svg>
  );
}

export function TransferIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4.5 8.5h15M16 5l3.5 3.5L16 12" />
      <path d="M19.5 15.5h-15M8 12l-3.5 3.5L8 19" />
    </svg>
  );
}

export function TagIcon() {
  return (
    <svg {...BASE_PROPS}>
      <path d="M4 4.5h7l8.5 8.5-6.5 6.5L4.5 11V4.5z" />
      <circle cx="8.5" cy="8.5" r="1.2" />
    </svg>
  );
}
