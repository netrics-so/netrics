import type { Locator } from "@playwright/test";

/**
 * What a DataTable's layout gives its columns, measured in the page
 * (#1109): which columns show as columns, how wide each is, how much of
 * a content column is spare (its width beyond its widest value on one
 * line), how many lines each header takes, and which texts are cut
 * (an ellipsis). A column is a "content" column when its cells hold no
 * cut text and it is not the first (the primary) column; "fill"
 * otherwise. Spare width counts for every kind: a name column whose
 * names all fit with room to spare is spare too.
 */
export type ColumnReport = {
  name: string;
  kind: "primary" | "content" | "fill";
  width: number;
  /** Width beyond the widest value of the column, on one line. */
  spare: number;
  headerLines: number;
  /** The column's least width (px; data-least on its header). */
  least: number;
  /** One of its values is cut (an ellipsis) now. */
  cutNow: boolean;
  /** A fill column with a maxWidth (it takes up to it, not a share). */
  capped: boolean;
  /** A content header whose whole text fits its one-line cap (7 rem). */
  headerFits: boolean;
};

export type TableReport = {
  /** "columns": the table is a grid of columns; "stacked": two-line rows. */
  layout: "columns" | "stacked";
  width: number;
  /** The table's content is wider than its frame (something clipped). */
  overflow: number;
  columns: ColumnReport[];
  /** Texts shown cut with an ellipsis. */
  cut: string[];
  /** The name comes first (data-name-first: another fill column shares). */
  nameFirst: boolean;
};

export async function tableReport(table: Locator): Promise<TableReport> {
  return table.evaluate((element) => {
    const frame = element.closest<HTMLElement>('[data-slot="data-table"]')!;
    const style = (node: Element) => getComputedStyle(node);
    const shown = (node: Element) => {
      const rect = node.getBoundingClientRect();
      return (
        rect.width > 2 &&
        rect.height > 2 &&
        style(node).position !== "absolute" &&
        style(node).visibility !== "hidden"
      );
    };
    // Natural width: the content cloned on one line, nothing cut.
    if (!document.getElementById("table-layout-measure")) {
      const css = document.createElement("style");
      css.id = "table-layout-measure";
      css.textContent = `.table-layout-measure, .table-layout-measure * {
        max-width: none !important; min-width: 0 !important;
        overflow: visible !important; white-space: nowrap !important;
        width: auto !important;
        text-overflow: clip !important; flex: none !important;
      }
      div.table-layout-measure { position: absolute !important; visibility: hidden !important;
        width: max-content !important; left: 0; top: 0; }
      .table-layout-measure .sr-only { display: none !important; }`;
      document.head.append(css);
    }
    const natural = (cell: HTMLElement) => {
      const clone = document.createElement("div");
      clone.className = "table-layout-measure";
      for (const child of [...cell.childNodes])
        clone.append(child.cloneNode(true));
      cell.append(clone);
      const width = clone.getBoundingClientRect().width;
      clone.remove();
      return width;
    };
    const range = document.createRange();
    const lines = (node: Node) => {
      range.selectNodeContents(node);
      return new Set(
        [...range.getClientRects()]
          .filter((rect) => rect.width > 0)
          .map((rect) => Math.round(rect.top)),
      ).size;
    };
    const headers = [...element.querySelectorAll<HTMLElement>("thead th")];
    const rows = [
      ...element.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ];
    // Stacked rows: the table is a block (a grid or a real table lays
    // out columns).
    const stacked = style(element).display === "block";
    const columns = stacked
      ? []
      : headers.flatMap((th, index) => {
          if (!shown(th) || th.getAttribute("aria-hidden") === "true")
            return [];
          const cells = rows
            .map(
              (row) => row.querySelectorAll<HTMLElement>(":scope > td")[index],
            )
            .filter((cell): cell is HTMLElement => !!cell && shown(cell));
          const cutCells = cells.some((cell) =>
            cell.querySelector('[data-slot="truncate"]'),
          );
          // A first column of short values (a time) is a content column.
          const kind: ColumnReport["kind"] = cutCells
            ? index === 0
              ? "primary"
              : "fill"
            : "content";
          const width = th.getBoundingClientRect().width;
          const padding = (cell: HTMLElement) =>
            parseFloat(style(cell).paddingLeft) +
            parseFloat(style(cell).paddingRight);
          // The header's own least width (its longer half, which it
          // wraps to): the column may keep that much.
          const size = th.querySelector('[data-slot="data-table-header-size"]');
          const headerWidth = size ? size.getBoundingClientRect().width : 0;
          const spare =
            cells.length > 0
              ? Math.min(
                  ...cells.map(
                    (cell) =>
                      cell.getBoundingClientRect().width -
                      padding(cell) -
                      Math.max(
                        headerWidth,
                        ...cells.map((other) => natural(other)),
                      ),
                  ),
                )
              : 0;
          const label =
            th.querySelector('[data-slot="data-table-header-label"]') ??
            th.querySelector("button span") ??
            th;
          const rem = parseFloat(style(document.documentElement).fontSize);
          return [
            {
              name: (label.textContent ?? "").trim(),
              kind,
              width,
              spare,
              headerLines: lines(label),
              least: parseFloat(th.dataset.least ?? "0") * rem,
              capped: th.dataset.max !== undefined,
              // The header's text on one line, against the 7 rem cap.
              headerFits: (() => {
                const probe = document.createElement("span");
                probe.style.cssText =
                  "position:absolute;visibility:hidden;white-space:nowrap";
                probe.textContent = (label.textContent ?? "").trim();
                label.parentElement!.append(probe);
                const fits = probe.getBoundingClientRect().width <= 7 * rem + 1;
                probe.remove();
                return fits;
              })(),
              cutNow: cells.some((cell) =>
                [...cell.querySelectorAll<HTMLElement>("*")].some(
                  (node) =>
                    style(node).textOverflow === "ellipsis" &&
                    node.scrollWidth > node.clientWidth + 1 &&
                    shown(node),
                ),
              ),
            },
          ];
        });
    const cut = [...element.querySelectorAll<HTMLElement>("tbody *")]
      .filter(
        (node) =>
          style(node).textOverflow === "ellipsis" &&
          node.scrollWidth > node.clientWidth + 1 &&
          shown(node),
      )
      .map((node) => (node.textContent ?? "").slice(0, 40));
    return {
      layout: stacked ? "stacked" : "columns",
      width: element.getBoundingClientRect().width,
      overflow: element.scrollWidth - frame.clientWidth,
      columns,
      cut,
      nameFirst: !!element.closest("[data-name-first]"),
    } as const;
  });
}

/** Spare width a content column may keep while text elsewhere is cut. */
export const SPARE_LIMIT = 48;

/**
 * The rule of #1109 as one list of broken expectations (empty: kept):
 * nothing clipped at the frame; no text cut while a content column has
 * more than SPARE_LIMIT px to spare; the primary column at least a
 * quarter of the table (or 12 rem); headers on at most two lines.
 */
export function widthProblems(report: TableReport): string[] {
  const problems: string[] = [];
  if (report.overflow > 1)
    problems.push(`table wider than its frame by ${report.overflow}px`);
  if (report.layout === "stacked") return problems;
  const primary = report.columns.find((column) => column.kind === "primary");
  // The promise: max(12 rem, 25%), unless 12 rem is more than the table.
  if (
    primary &&
    primary.width < Math.min(Math.max(192, report.width / 4), report.width) - 1
  )
    problems.push(`primary column ${Math.round(primary.width)}px`);
  if (report.cut.length > 0)
    for (const column of report.columns)
      if (column.spare > SPARE_LIMIT)
        problems.push(
          `"${column.name}" keeps ${Math.round(column.spare)}px spare while "${report.cut[0]}" is cut`,
        );
  for (const column of report.columns)
    if (column.headerLines > 2)
      problems.push(`header "${column.name}" on ${column.headerLines} lines`);
  // The name comes first: while a name is cut, every other column that
  // shares the spare width keeps only its least width (one with a
  // maxWidth takes up to it by design).
  if (report.nameFirst && primary?.cutNow)
    for (const column of report.columns)
      if (
        column.kind === "fill" &&
        !column.capped &&
        column.width > column.least + 2
      )
        problems.push(
          `"${column.name}" is ${Math.round(column.width - column.least)}px over its least width while a name is cut`,
        );
  // A header longer than its one-line cap (7 rem of text) wraps, so it
  // never takes the name's width ("Nächste Synchronisierung").
  if (primary?.cutNow)
    for (const column of report.columns)
      if (
        column.kind === "content" &&
        !column.headerFits &&
        column.headerLines < 2
      )
        problems.push(
          `header "${column.name}" on one line, past its 7 rem cap, while a name is cut`,
        );
  // A header wraps only when the table is short of space: while a column
  // that can be cut is wider than its floor and nothing in it is cut,
  // every content header that fits its one-line cap is on one line. The
  // primary column's floor is max(12 rem, 25%).
  const floor = (column: ColumnReport) =>
    column.kind === "primary"
      ? Math.max(column.least, report.width / 4)
      : column.least;
  const roomy = report.columns.some(
    (column) =>
      (column.kind === "fill" || column.kind === "primary") &&
      !column.cutNow &&
      column.width > floor(column) + 2,
  );
  if (roomy)
    for (const column of report.columns)
      if (
        column.kind === "content" &&
        column.headerFits &&
        column.headerLines > 1
      )
        problems.push(
          `header "${column.name}" wraps while the table has spare width`,
        );
  return problems;
}

/**
 * Whether a cut table gives way no earlier than it must (#1109 N-2):
 * the width its columns really need, measured in the page, against the
 * layout it shows. A content or status column needs its longest word or
 * its header's longer half (a chip all of itself), with the cell's
 * padding; a fill column its declared least width (the primary one at
 * least a quarter of the table); the menu 3.5 rem. Returns the broken
 * expectations: stacked (or low columns given way) although the columns
 * fit within a rem, and, in columns, a content column narrower than its
 * longest word or header half (a word broken because the table did not
 * give way soon enough).
 */
export async function givesWayProblems(table: Locator): Promise<string[]> {
  return table.evaluate((element) => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const frame = element.closest<HTMLElement>('[data-slot="data-table"]')!;
    const width = frame.clientWidth;
    if (!document.getElementById("table-least-measure")) {
      const css = document.createElement("style");
      css.id = "table-least-measure";
      css.textContent = `div.table-least-measure { position: absolute !important; visibility: hidden !important;
        width: min-content !important; left: 0; top: 0; }
      .table-least-measure * { max-width: none !important; min-width: 0 !important;
        overflow: visible !important; text-overflow: clip !important;
        overflow-wrap: normal !important; word-break: normal !important; width: auto !important; }
      .table-least-measure .sr-only { display: none !important; }`;
      document.head.append(css);
    }
    const least = (cell: HTMLElement) => {
      const clone = document.createElement("div");
      clone.className = "table-least-measure";
      for (const child of [...cell.childNodes])
        clone.append(child.cloneNode(true));
      cell.append(clone);
      const value = clone.getBoundingClientRect().width;
      clone.remove();
      return value;
    };
    const headers = [...element.querySelectorAll<HTMLElement>("thead th")];
    const rows = [
      ...element.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ];
    const range = document.createRange();
    const pad = 2 * rem;
    const columns = headers.map((th, index) => {
      if (th.getAttribute("aria-hidden") === "true")
        return { kind: "menu", need: 3.5 * rem, low: false, name: "" };
      const kind = th.dataset.width ?? "content";
      const low = th.dataset.give === "low";
      const name =
        th.querySelector('[data-slot="data-table-header-label"]')
          ?.textContent ?? "";
      // Fill and cut (truncate) columns: their declared least width.
      if (kind === "fill" || th.hasAttribute("data-cut"))
        return {
          kind: th.dataset.place === "primary" ? "primary" : "fill",
          // (A cut content column counts like a fill one here.)
          need: Number(th.dataset.least) * rem,
          low,
          name,
        };
      const size = th.querySelector('[data-slot="data-table-header-size"]');
      const cells = rows
        .map((row) => row.querySelectorAll<HTMLElement>(":scope > td")[index])
        .filter((cell): cell is HTMLElement => !!cell);
      // The header copy's text (it is a block as wide as the cell), and
      // the sort icon's room beside it.
      let header = 0;
      if (size) {
        range.selectNodeContents(size);
        header =
          range.getBoundingClientRect().width +
          parseFloat(getComputedStyle(size).paddingRight);
      }
      // A relative time's words change as the clock moves ("now", then
      // "46 minutes ago") while the layout stays: never wrapping (#1140),
      // its column needs its declared least width, the longest words.
      const timed = cells.some((cell) => cell.querySelector("time"));
      const need = Math.max(
        Math.max(header, ...cells.map((cell) => least(cell))) + pad,
        timed ? Number(th.dataset.least) * rem : 0,
      );
      return { kind, need, low, name, th };
    });
    const total = (shown: typeof columns) => {
      const primary = shown.find((column) => column.kind === "primary");
      const others =
        shown
          .filter((column) => column !== primary)
          .reduce((sum, column) => sum + column.need, 0) +
        0.5 * rem;
      return primary ? Math.max(primary.need + others, others / 0.75) : others;
    };
    const all = total(columns);
    const kept = total(columns.filter((column) => !column.low));
    const stacked = getComputedStyle(element).display === "block";
    const someLow = columns.some((column) => column.low);
    const lowShown = columns
      .filter((column) => column.low)
      .every((column) => {
        const th = headers[columns.indexOf(column)]!;
        return getComputedStyle(th).position !== "absolute";
      });
    const problems: string[] = [];
    if (stacked && width >= kept + rem)
      problems.push(
        `stacked at ${width}px although its columns need ${Math.round(kept)}px`,
      );
    if (!stacked && someLow && !lowShown && width >= all + rem)
      problems.push(
        `low priority columns gave way at ${width}px although all need ${Math.round(all)}px`,
      );
    if (!stacked)
      for (const column of columns) {
        if (column.kind !== "content" && column.kind !== "status") continue;
        const th = (column as { th?: HTMLElement }).th;
        if (!th || getComputedStyle(th).position === "absolute") continue;
        const shown = th.getBoundingClientRect().width;
        if (shown + 1 < column.need)
          problems.push(
            `"${column.name}" is ${Math.round(shown)}px, its longest word or header half needs ${Math.round(column.need)}px`,
          );
      }
    return problems;
  });
}
