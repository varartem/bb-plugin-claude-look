import { experimental_ProviderIcon as ProviderIcon, useSettings } from "@get-bb/plugin-sdk/app";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Provider } from "./catalog";
import { elapsedOf, levelOf, runsOut, shortLabel, tightest, untilReset, usePlans, type Limit, type Plan } from "./usage";
import { closeOnBackdrop, keepFocus, usePhone } from "./phone";

const OPEN_MS = 120;
const CLOSE_MS = 180;

type Style = "rings" | "bars";
interface ViewProps {
  plans: readonly Plan[];
  providers: readonly Provider[];
  /** Marks how much of each period has passed. */
  pace: boolean;
}

function Logo({ id, providers }: { id: string; providers: readonly Provider[] }) {
  const provider = providers.find((item) => item.id === id);
  return provider ? <ProviderIcon providerKind="agent" provider={provider} className="cl-provider" aria-hidden /> : null;
}

/** Colour by how full a limit is or, with the marks on, by whether it will last. */
const toneOf = (limit: Limit, pace: boolean) => levelOf(limit.used) ?? (pace && runsOut(limit) ? "warning" : undefined);

function Mark({ limit, pace }: { limit: Limit; pace: boolean }) {
  const elapsed = pace ? elapsedOf(limit) : null;
  return elapsed === null ? null : <i style={{ "--at": `${elapsed}%` } as CSSProperties} />;
}

/** Every limit on a line of its own: name, bar, share used, time to reset. */
function Lines({ plans, providers, pace }: ViewProps) {
  return plans.map((plan) => (
    <section key={plan.providerId} className="cl-limits">
      <header>
        <Logo id={plan.providerId} providers={providers} />
        {plan.name}
        <span>{plan.plan}</span>
      </header>
      {plan.limits.map((limit) => (
        <div key={limit.label} data-level={toneOf(limit, pace)}>
          <span>{shortLabel(limit.label)}</span>
          <span className="cl-meter">
            <progress max={100} value={limit.used} aria-label={`${plan.name}, ${limit.label}`} />
            <Mark limit={limit} pace={pace} />
          </span>
          <b>{limit.used}%</b>
          <time>{untilReset(limit.resetsAt)}</time>
        </div>
      ))}
    </section>
  ));
}

/** The same numbers as upright bars, providers side by side. */
function Columns({ plans, providers, pace }: ViewProps) {
  return (
    <div className="cl-columns">
      {plans.map((plan) => (
        <section key={plan.providerId} style={{ flexGrow: plan.limits.length }}>
          <header>
            <Logo id={plan.providerId} providers={providers} />
            {plan.name}
          </header>
          <div>
            {plan.limits.map((limit) => (
              <div key={limit.label} data-level={toneOf(limit, pace)}>
                <b>{limit.used}%</b>
                <span
                  className="cl-column"
                  role="progressbar"
                  aria-label={`${plan.name}, ${limit.label}`}
                  aria-valuenow={limit.used}
                  style={{ "--used": `${limit.used}%` } as CSSProperties}
                >
                  <Mark limit={limit} pace={pace} />
                </span>
                {shortLabel(limit.label).replace(/^Week · /, "")}
                <time>{untilReset(limit.resetsAt)}</time>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** One ring per provider, filled up to its tightest limit. */
function Ring({ plan, providers }: { plan: Plan; providers: readonly Provider[] }) {
  const { used } = tightest(plan);
  return (
    <span className="cl-ring" data-level={levelOf(used)}>
      <svg viewBox="0 0 22 22" aria-hidden>
        <circle cx="11" cy="11" r="9.75" />
        {used > 0 ? <circle cx="11" cy="11" r="9.75" pathLength="100" strokeDasharray={`${Math.max(used, 2)} 100`} /> : null}
      </svg>
      <Logo id={plan.providerId} providers={providers} />
    </span>
  );
}

/** One small upright bar per limit, next to the provider's mark. */
function Steps({ plan, providers }: { plan: Plan; providers: readonly Provider[] }) {
  return (
    <span className="cl-steps">
      <Logo id={plan.providerId} providers={providers} />
      {plan.limits.map(({ label, used }) => (
        <span key={label} className="cl-column" data-level={levelOf(used)} style={{ "--used": `${used && Math.max(used, 14)}%` } as CSSProperties} />
      ))}
    </span>
  );
}

/** Plan limits of all providers, always in sight. The card has every number. */
export function Limits({ providers }: { providers: readonly Provider[] }) {
  const plans = usePlans(providers.map((item) => item.id));
  const { values } = useSettings();
  const style: Style = values?.limitsStyle === "bars" ? "bars" : "rings";
  const pace = values?.limitsPace === true;
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(undefined);
  const [open, setOpen] = useState(false);
  const isPhone = usePhone();
  useEffect(() => () => clearTimeout(timer.current), []);

  if (plans.length === 0) return null;
  const later = (act: () => void, ms: number) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(act, ms);
  };
  const show = () => {
    const at = button.current?.getBoundingClientRect();
    if (!at || !card.current || card.current.matches(":popover-open")) return;
    const zoom = card.current.currentCSSZoom ?? 1;
    card.current.style.right = `${Math.max(8, innerWidth - at.right - 40) / zoom}px`;
    card.current.style.bottom = `${(innerHeight - at.top) / zoom + 6}px`;
    card.current.showPopover();
  };
  const hide = () => card.current?.hidePopover();
  const Compact = style === "bars" ? Steps : Ring;
  const View = style === "bars" ? Columns : Lines;

  return (
    <div
      className="cl-rings"
      onPointerEnter={(event) => event.pointerType === "mouse" && later(show, OPEN_MS)}
      onPointerLeave={(event) => event.pointerType === "mouse" && later(hide, CLOSE_MS)}
    >
      <button
        ref={button}
        type="button"
        aria-label={`Plan limits: ${plans.map((plan) => `${plan.name} ${tightest(plan).used}%`).join(", ")}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onMouseDown={keepFocus}
        onClick={() => later(show, 0)}
      >
        {plans.map((plan) => (
          <Compact key={plan.providerId} plan={plan} providers={providers} />
        ))}
      </button>
      <div
        ref={card}
        popover="auto"
        className="cl-pop cl-limits-card"
        data-style={style}
        onClick={closeOnBackdrop}
        role="dialog"
        aria-label="Plan limits"
        tabIndex={-1}
        onBeforeToggle={(event) => setOpen(event.newState === "open")}
        onToggle={(event) => isPhone && event.newState === "open" && event.currentTarget.focus()}
      >
        {open ? (
          <>
            <View plans={plans} providers={providers} pace={pace} />
            {pace ? (
              <p className="cl-key">
                <i /> Time passed. Past it, the limit won’t last.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
