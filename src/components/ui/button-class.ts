export type Tone = "primary" | "plain" | "danger";

const TONES: Record<Tone, string> = {
  primary: "bg-marker text-white hover:bg-[#173fb8]",
  plain: "bg-paper text-ink ring-1 ring-inset ring-rule not-aria-pressed:hover:bg-marker-soft aria-pressed:bg-ink aria-pressed:text-white",
  danger: "bg-paper text-danger ring-1 ring-inset ring-rule not-aria-pressed:hover:bg-danger-soft aria-pressed:bg-danger aria-pressed:text-white",
};

/** Shared by buttons and by links that look like buttons, on the server and in the browser. */
export const buttonClass = (tone: Tone = "plain", extra = "") =>
  `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-40 ${TONES[tone]} ${extra}`;
