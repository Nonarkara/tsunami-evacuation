import { useEffect, useState, type ReactNode } from "react";
import { NavSymbol } from "./NavSymbol";

export type ConsoleKey = "explore" | "wave" | "satellite" | "prepare" | "drill" | "research" | "ddpm";

type ConsoleItem = {
  label: string;
  /** Document id the item scrolls to once its section is open. */
  target: string;
  hint?: string;
};

type ConsoleEntry = {
  key: ConsoleKey;
  label: string;
  thai: string;
  note: string;
  items: ConsoleItem[];
};

const CONSOLE: ConsoleEntry[] = [
  {
    key: "explore",
    label: "Model",
    thai: "แบบจำลอง",
    note: "Terrain, crowd and timing on real ground",
    items: [
      { label: "3D terrain & rehearsal", target: "geography-pane", hint: "hero map" },
      { label: "Rehearsal controls", target: "rehearsal-controls", hint: "people, pace, surge" },
      { label: "Sources, settings & coverage", target: "exercise-console", hint: "method, data, limits" },
    ],
  },
  {
    key: "wave",
    label: "2004",
    thai: "คลื่นปี 2547",
    note: "The 2004 wave on real ground, with the official evacuation plan",
    items: [{ label: "2004 wave and evacuation plan", target: "main", hint: "reconstruction" }],
  },
  {
    key: "prepare",
    label: "Plan",
    thai: "แผน",
    note: "Your own route, timing and checklist",
    items: [
      { label: "Personal plan form", target: "plan-form", hint: "arrival, route, household" },
      { label: "Validation rules", target: "plan-form", hint: "what must be confirmed" },
    ],
  },
  {
    key: "drill",
    label: "Drill",
    thai: "ซ้อมอพยพ",
    note: "Record a real practice, then check it",
    items: [
      { label: "Drill log", target: "drill-form", hint: "date, headcount, route" },
      { label: "Drill validation", target: "drill-form", hint: "what a good record needs" },
    ],
  },
  {
    key: "research",
    label: "Research",
    thai: "งานวิจัย",
    note: "The preprint, its limits and its ledger",
    items: [
      { label: "Reported scenario results", target: "research-results", hint: "21.8% → 1.2%" },
      { label: "Two models, two purposes", target: "research-methods", hint: "paper vs browser" },
      { label: "Evidence & data ledger", target: "research-sources", hint: "sources R1–R11" },
      { label: "Validation agenda", target: "research-validation", hint: "proposed, not done" },
    ],
  },
  {
    key: "ddpm",
    label: "DDPM risk evidence",
    thai: "ข้อมูลเสี่ยงสึนามิ DDPM",
    note: "Village-level risk data — provenance-first, not operational",
    items: [
      { label: "Source & provenance", target: "ddpm-source", hint: "DDPM dataset, CC-BY" },
      { label: "Record fields", target: "ddpm-fields", hint: "Height, Risk, population" },
      { label: "Limitations", target: "ddpm-limitations", hint: "What this is not" },
    ],
  },
];

/** Direct section navigation. Detailed instructions remain in each page and the manual.
 *
 * Every section owns a symbol, including the DDPM risk evidence: the owner asked for
 * five navigation symbols beside the region, and a section that can only be reached
 * from a link inside another page has no path of its own.
 */
export function NavConsole({
  active,
  thai,
  onNavigate,
  manual,
}: {
  active: ConsoleKey;
  thai: boolean;
  onNavigate: (key: ConsoleKey) => void;
  manual: ReactNode;
}) {
  const [mergeMap, setMergeMap] = useState(() => matchMedia('(width < 372px) and (orientation:portrait)').matches);
  useEffect(() => {
    const query = matchMedia('(width < 372px) and (orientation:portrait)');
    const resize = () => {
      if (query.matches && document.activeElement?.matches('[data-key=explore][aria-current]')) {
        document.querySelector<HTMLButtonElement>('.banner-overflow')?.focus({preventScroll:true});
      }
      setMergeMap(query.matches);
    };
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  return (
    <nav {...(thai ? { lang: 'th' } : { lang: 'en' })}
      className="masthead-nav"
      aria-label={thai ? 'เมนูหลัก' : 'Main navigation'}
    >
      {CONSOLE.map((entry) => mergeMap && active === "explore" && entry.key === "explore" ? null : (
        <button
          key={entry.key}
          type="button"
          className="console-trigger" data-key={entry.key}
          aria-label={`${entry.label} / ${entry.thai}`}
          aria-description={
            entry.items
              .map(item => item.label)
              .join('; ')
          }
          title={`${entry.label} · ${entry.thai} · ${entry.note}`}
          aria-controls={
            entry.items
              .map(item => item.target)
              .join(' ')
          }
          aria-current={active === entry.key ? 'page' : undefined}
          onClick={() => onNavigate(entry.key)}
        >
          {entry.key === 'explore' && <span className="nav-mark" lang="th" aria-hidden="true">สู้</span>}
          <NavSymbol name={entry.key} /><span className="nav-caption">{thai ? entry.thai : entry.label}</span>
        </button>
      ))}
      {manual}
    </nav>
  );
}
