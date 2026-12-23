"use client";

import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { buttonClass, type Tone } from "./button-class";

export function Button({ tone = "plain", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return <button type="button" className={buttonClass(tone, className)} {...props} />;
}

export function Slider({ label, help, value, min, max, step, format, onChange }: {
  label: string; help?: string; value: number; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id} className="font-semibold">{label}</label>
        <output htmlFor={id} className="tabular-nums">{format(value)}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={format(value)} aria-describedby={help ? `${id}-help` : undefined} onChange={(event) => onChange(Number(event.target.value))} />
      {help && <p id={`${id}-help`} className="text-xs leading-snug text-pencil">{help}</p>}
    </div>
  );
}

export function Stepper({ label, help, value, min, max, step = 1, onChange }: {
  label: string; help?: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    const typed = Number(draft);
    if (draft !== null && draft.trim() !== "" && Number.isFinite(typed)) onChange(Math.min(max, Math.max(min, Math.round(typed))));
    setDraft(null);
  }
  const button = "grid size-8 place-items-center text-lg font-bold hover:bg-marker-soft disabled:opacity-30";
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold">{label}</span>
        <div className="flex items-center overflow-hidden rounded-lg ring-1 ring-inset ring-rule">
          <button type="button" className={button} aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
          <input aria-label={label} inputMode="numeric" value={draft ?? value} onChange={(event) => setDraft(event.target.value)} onFocus={(event) => event.target.select()} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") commit(); }} className="h-8 w-12 px-1 text-center font-bold tabular-nums" />
          <button type="button" className={button} aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
        </div>
      </div>
      {help && <p className="mt-0.5 text-xs leading-snug text-pencil">{help}</p>}
    </div>
  );
}

export function Toggle({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="block cursor-pointer">
      <span className="flex items-center justify-between gap-2 text-sm font-semibold">
        {label}
        <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
        <span aria-hidden className="relative h-6 w-10 shrink-0 rounded-full bg-[#8a99ae] transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-marker peer-checked:after:translate-x-4 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-marker" />
      </span>
      {help && <span className="block text-xs leading-snug text-pencil">{help}</span>}
    </label>
  );
}

export function Choice<T extends string | number>({ label, value, options, onChange, hideLabel }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; hideLabel?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-2 text-sm">
      {!hideLabel && <span className="font-semibold">{label}</span>}
      <div className="flex overflow-hidden rounded-lg ring-1 ring-inset ring-rule">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)} className="min-h-8 px-2.5 font-semibold hover:bg-marker-soft aria-pressed:bg-ink aria-pressed:text-white">
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-rule p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
