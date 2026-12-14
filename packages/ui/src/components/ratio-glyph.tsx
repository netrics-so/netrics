import type { NativeAttributes } from "#lib/native";

export type RatioGlyphProps = {
  /** Width over height: 16 / 9, 9 / 16, 1. */
  ratio: number;
  /**
   * Names the glyph ("16:9") when nothing next to it does. Without it the
   * glyph is decorative (aria-hidden): the CardOption or row it sits in
   * says the format in words.
   */
  label?: string;
} & NativeAttributes;

/** The glyph's box and the room its outline may take inside it. */
const BOX = 24;
const ROOM = 20;
const STROKE = 1.75;

/**
 * A screen format as a shape: a rounded outline of `ratio` in the current
 * text colour, centred in a 20 px box (as Icon at size 20, for a
 * CardOption's `icon`). Its longer side fills the box, so 16:9 and 9:16
 * are the same rectangle turned. A ratio that is not a positive number
 * draws a square. Decorative unless it has a `label`. A server component.
 */
export function RatioGlyph({ ratio, label, ...native }: RatioGlyphProps) {
  const usable = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  // The stroke is centred on the outline: keep all of it inside the box.
  const room = ROOM - STROKE;
  const width = usable >= 1 ? room : room * usable;
  const height = usable >= 1 ? room / usable : room;
  const round = (n: number) => Number(n.toFixed(3));
  return (
    <svg
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true })}
      {...native}
      data-slot="ratio-glyph"
      viewBox={`0 0 ${BOX} ${BOX}`}
      width={20}
      height={20}
      className="shrink-0"
    >
      <rect
        x={round((BOX - width) / 2)}
        y={round((BOX - height) / 2)}
        width={round(width)}
        height={round(height)}
        rx={2}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
