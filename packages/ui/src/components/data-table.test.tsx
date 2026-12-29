// @vitest-environment jsdom
import { act, createRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { FOCUSABLE } from "../lib/focusable";
import {
  cleanup,
  click,
  expectDisabledWithReason,
  mount,
  press,
  settle,
  waitFor,
} from "../test/dom";

import {
  DataTable,
  DataTableName,
  type DataTableActionColumn,
  type DataTableColumn,
  type DataTableHandle,
  type DataTableProps,
  type SortState,
} from "./data-table";
import { longerHalf } from "./data-table-parts";
import { DropdownMenuItem } from "./dropdown-menu";

afterEach(cleanup);

type Source = {
  id: string;
  name: string;
  status: string;
  rows: number | null;
  project: string;
};

const SOURCES: Source[] = [
  { id: "b", name: "Billing", status: "Healthy", rows: 120, project: "Core" },
  { id: "a", name: "Analytics", status: "Failing", rows: null, project: "Web" },
  { id: "c", name: "Crashes", status: "Healthy", rows: 8, project: "Apps" },
];

const COLUMNS: DataTableColumn<Source>[] = [
  {
    id: "name",
    label: "Name",
    role: "primary",
    priority: "always",
    cell: (row) => row.name,
    sortValue: (row) => row.name,
  },
  {
    id: "status",
    label: "Status",
    role: "status",
    cell: (row) => row.status,
  },
  {
    id: "rows",
    label: "Rows",
    align: "end",
    cell: (row) => (row.rows === null ? "–" : String(row.rows)),
    sortValue: (row) => row.rows,
  },
  {
    id: "project",
    label: "Project",
    priority: "low",
    cell: (row) => row.project,
    truncate: (row) => row.project,
  },
];

function Table(props: Partial<DataTableProps<Source>>) {
  return (
    <DataTable<Source>
      label="Sources"
      columns={COLUMNS}
      rows={SOURCES}
      rowKey={(row) => row.id}
      rowLink={(row, content) => <a href={`/sources/${row.id}`}>{content}</a>}
      rowMenu={() => <DropdownMenuItem icon="pencil">Edit</DropdownMenuItem>}
      rowMenuLabel={(row) => `Actions for ${row.name}`}
      empty={<p data-testid="empty">No sources</p>}
      {...props}
    />
  );
}

const table = () => document.querySelector("table")!;
const bodyRows = () =>
  [...document.querySelectorAll("tbody tr")] as HTMLTableRowElement[];
const names = () =>
  bodyRows().map((row) => row.querySelector("a")?.textContent ?? "");
const header = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="columnheader"]')].find(
    (th) => th.textContent?.includes(name),
  )!;

describe("DataTable", () => {
  it("renders the empty node and no tbody rows for no rows", async () => {
    await mount(<Table rows={[]} />);
    expect(bodyRows()).toHaveLength(0);
    const empty = document.querySelector('[data-slot="data-table-empty"]');
    expect(empty?.querySelector('[data-testid="empty"]')).not.toBeNull();
    // Inside the frame, under the table's header.
    expect(empty?.closest('[data-slot="data-table"]')?.contains(table())).toBe(
      true,
    );
  });

  it("renders one row", async () => {
    await mount(<Table rows={[SOURCES[0]!]} />);
    expect(bodyRows()).toHaveLength(1);
    expect(names()).toEqual(["Billing"]);
    expect(document.querySelector('[data-slot="data-table-empty"]')).toBeNull();
  });

  it("500 rows render in under 15 times the time of 50", async () => {
    const many: Source[] = Array.from({ length: 500 }, (_, index) => ({
      id: String(index),
      name: `Source ${index}`,
      status: "Healthy",
      rows: index,
      project: "Core",
    }));
    const time = async (rows: Source[]) => {
      const start = performance.now();
      await mount(<Table rows={rows} />);
      const took = performance.now() - start;
      expect(bodyRows()).toHaveLength(rows.length);
      await cleanup();
      return took;
    };
    // Warm up (the first render loads the modules), then compare the
    // fastest of three runs each: a limit relative to 50 rows holds on a
    // slow or busy runner too (#1180).
    await time(many.slice(0, 50));
    const fastest = async (rows: Source[]) => {
      let best = Infinity;
      for (let run = 0; run < 3; run++) best = Math.min(best, await time(rows));
      return best;
    };
    const fifty = await fastest(many.slice(0, 50));
    const all = await fastest(many);
    expect(all).toBeLessThan(15 * Math.max(fifty, 10));
  });

  it("a cut primary column grows to its row's width, never 0 px in a stacked row (#1160)", async () => {
    // A stacked row's cut texts take no width of their own
    // (--truncate-contain); a primary Truncate must grow (flex-1) or it
    // would be 0 px wide there.
    await mount(
      <Table
        columns={[
          { ...COLUMNS[0]!, truncate: (row) => row.name },
          ...COLUMNS.slice(1),
        ]}
      />,
    );
    const cut = bodyRows()[0]!.querySelector<HTMLElement>(
      '[data-place="primary"] [data-slot="truncate"]',
    )!;
    expect(cut.textContent).toBe("Billing");
    expect(cut.className).toMatch(/\bflex-1\b/);
    expect(cut.parentElement?.className).toMatch(/\bflex\b/);
  });

  it("a 200-character value without spaces is cut with its title", async () => {
    const long = "x".repeat(200);
    await mount(<Table rows={[{ ...SOURCES[0]!, project: long }]} />);
    const cut = bodyRows()[0]!.querySelector<HTMLElement>(
      '[data-slot="truncate"]',
    )!;
    expect(cut.textContent).toBe(long);
    // jsdom has no layout: the widths a browser gives a cut text.
    Object.defineProperty(cut, "scrollWidth", { value: 1600 });
    Object.defineProperty(cut, "clientWidth", { value: 120 });
    await act(async () => {
      cut.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      cut.dispatchEvent(new PointerEvent("pointerenter"));
    });
    expect(cut.getAttribute("title")).toBe(long);
    const td = cut.closest("td")!;
    // A fill cell: as wide as its track, taking no width from its text
    // (styles.css "DataTable layouts": width 0, at least the track).
    expect(td.getAttribute("data-width")).toBe("fill");
    expect(cut.className).toMatch(/\bmin-w-0\b/);
    expect(cut.className).toMatch(/\btruncate\b/);
    const frame = document.querySelector<HTMLElement>(
      '[data-slot="data-table"]',
    )!;
    expect(frame.className).not.toMatch(/overflow-(x-)?(auto|scroll)/);
  });

  it("clicking a sortable header sorts ascending, again descending, and sets aria-sort", async () => {
    await mount(<Table />);
    expect(names()).toEqual(["Billing", "Analytics", "Crashes"]);
    const name = header("Name");
    expect(name.getAttribute("aria-sort")).toBe("none");
    // Not sortable: no aria-sort, no button.
    expect(header("Status").hasAttribute("aria-sort")).toBe(false);
    expect(header("Status").querySelector("button")).toBeNull();
    const button = name.querySelector<HTMLButtonElement>(
      '[data-slot="data-table-sort"]',
    )!;
    expect(button.tagName).toBe("BUTTON");
    await click(button);
    expect(names()).toEqual(["Analytics", "Billing", "Crashes"]);
    expect(name.getAttribute("aria-sort")).toBe("ascending");
    await click(button);
    expect(names()).toEqual(["Crashes", "Billing", "Analytics"]);
    expect(name.getAttribute("aria-sort")).toBe("descending");
    // Another column starts ascending; the first one is unsorted again.
    await click(header("Rows").querySelector("button")!);
    expect(header("Rows").getAttribute("aria-sort")).toBe("ascending");
    expect(name.getAttribute("aria-sort")).toBe("none");
  });

  it("null sort values come last in both directions", async () => {
    await mount(<Table defaultSort={{ columnId: "rows", direction: "asc" }} />);
    expect(names()).toEqual(["Crashes", "Billing", "Analytics"]);
    await click(header("Rows").querySelector("button")!);
    expect(names()).toEqual(["Billing", "Crashes", "Analytics"]);
  });

  it("a controlled sort calls onSortChange and does not reorder by itself", async () => {
    const onSortChange = vi.fn();
    const sort: SortState = { columnId: "name", direction: "asc" };
    await mount(
      <Table sort={sort} onSortChange={onSortChange} rows={SOURCES} />,
    );
    // Controlled: the rows come in the caller's order (the caller sorts).
    expect(names()).toEqual(["Billing", "Analytics", "Crashes"]);
    expect(header("Name").getAttribute("aria-sort")).toBe("ascending");
    await click(header("Name").querySelector("button")!);
    expect(onSortChange).toHaveBeenCalledWith({
      columnId: "name",
      direction: "desc",
    });
    expect(names()).toEqual(["Billing", "Analytics", "Crashes"]);
    expect(header("Name").getAttribute("aria-sort")).toBe("ascending");
  });

  it("a controlled sort follows the caller", async () => {
    function Controlled() {
      const [sort, setSort] = useState<SortState>({
        columnId: "rows",
        direction: "desc",
      });
      return <Table sort={sort} onSortChange={setSort} />;
    }
    await mount(<Controlled />);
    expect(header("Rows").getAttribute("aria-sort")).toBe("descending");
    await click(header("Rows").querySelector("button")!);
    expect(header("Rows").getAttribute("aria-sort")).toBe("ascending");
  });

  it("the primary cell holds the only anchor of the row; the menu button is not inside it", async () => {
    await mount(<Table />);
    for (const row of bodyRows()) {
      // Cut cells hold a hidden copy of the row link (out of the tab
      // order and the accessibility tree); the row has one real link.
      const anchors = row.querySelectorAll('a:not([aria-hidden="true"])');
      expect(anchors).toHaveLength(1);
      const cell = anchors[0]!.closest("td")!;
      expect(cell.cellIndex).toBe(0);
      const menu = row.querySelector('[data-slot="data-table-menu"] button')!;
      expect(menu).not.toBeNull();
      expect(anchors[0]!.contains(menu)).toBe(false);
      expect(menu.getAttribute("aria-haspopup")).toBe("menu");
    }
  });

  it("a row whose rowMenu is null has no menu button; the others keep theirs", async () => {
    await mount(
      <Table
        rowMenu={(row) =>
          row.name === "Analytics" ? null : (
            <DropdownMenuItem icon="pencil">Edit</DropdownMenuItem>
          )
        }
      />,
    );
    const buttons = bodyRows().map(
      (row) =>
        row.querySelector('[data-slot="data-table-menu"] button') !== null,
    );
    expect(buttons).toEqual([true, false, true]);
    // The cell stays, so the columns line up.
    for (const row of bodyRows())
      expect(row.querySelector('[data-slot="data-table-menu"]')).not.toBeNull();
  });

  it("rowMenuLabel names the menu button", async () => {
    await mount(<Table />);
    const labels = bodyRows().map((row) =>
      row
        .querySelector('[data-slot="data-table-menu"] button')!
        .getAttribute("aria-label"),
    );
    expect(labels).toEqual([
      "Actions for Billing",
      "Actions for Analytics",
      "Actions for Crashes",
    ]);
  });

  it("the row menu button of a DataTable uses the area target", async () => {
    await mount(<Table />);
    const menuButton = (row: HTMLTableRowElement) =>
      row.querySelector<HTMLButtonElement>(
        '[data-slot="data-table-menu"] button',
      )!;
    const check = (button: HTMLButtonElement) => {
      expect(button.dataset.phoneTarget).toBe("area");
      const classes = button.className.split(/\s+/);
      expect(classes).toContain("size-10");
      expect(classes).not.toContain("max-phone:size-11");
    };
    // The stand-in, and the real button once the row wakes.
    check(menuButton(bodyRows()[0]!));
    await act(async () => menuButton(bodyRows()[0]!).focus());
    await settle();
    check(menuButton(bodyRows()[0]!));
  });

  it("loading renders loadingRows skeleton rows with aria-busy", async () => {
    await mount(<Table loading loadingRows={3} rows={[]} />);
    expect(table().getAttribute("aria-busy")).toBe("true");
    expect(bodyRows()).toHaveLength(3);
    for (const row of bodyRows()) {
      // A skeleton in each column's cell, shaped like its content.
      const shaped = [...row.cells].filter((cell) =>
        cell.querySelector('[data-slot="skeleton"]'),
      );
      expect(shaped).toHaveLength(COLUMNS.length);
      expect(row.querySelector("a")).toBeNull();
    }
    // Not the empty state while loading.
    expect(document.querySelector('[data-slot="data-table-empty"]')).toBeNull();
    await cleanup();
    await mount(<Table loading rows={[]} />);
    expect(bodyRows()).toHaveLength(5);
  });

  it("a low priority column gives way first, the others when the rows stack; both stay cells for assistive technology", async () => {
    await mount(<Table />);
    const cells = (index: number) => [
      header(COLUMNS[index]!.label),
      ...bodyRows().map((row) => row.cells[index]!),
    ];
    // styles.css hides them (visually, still cells) by these attributes.
    for (const cell of cells(3)) expect(cell.dataset.give).toBe("low");
    for (const cell of cells(2)) expect(cell.dataset.give).toBe("normal");
    // Primary and status: their cells in every layout. The Status header
    // alone gives way, where every chip goes under its name (narrow).
    for (const cell of [...cells(0), ...cells(1).slice(1)])
      expect(cell.hasAttribute("data-give")).toBe(false);
    expect(cells(1)[0]!.dataset.give).toBe("narrow");
    expect(cells(0)[1]!.dataset.place).toBe("primary");
    expect(cells(1)[1]!.dataset.place).toBe("status");
  });

  it("phoneLabel puts an always column's label in its cells, for stacked rows, hidden from assistive technology", async () => {
    const columns: DataTableColumn<Source>[] = [
      COLUMNS[0]!,
      { ...COLUMNS[2]!, priority: "always", phoneLabel: true },
      // Without the option, or on a column that gives way: none.
      { ...COLUMNS[3]!, phoneLabel: true },
    ];
    await mount(<Table columns={columns} rowLink={undefined} />);
    const labels = (index: number) =>
      bodyRows().map((row) =>
        row.cells[index]!.querySelector('[data-slot="data-table-cell-label"]'),
      );
    for (const label of labels(1)) {
      expect(label?.textContent).toBe("Rows");
      expect(label?.getAttribute("aria-hidden")).toBe("true");
    }
    for (const label of [...labels(0), ...labels(2)]) expect(label).toBeNull();
    // The header keeps its name; the cell's value stays as it was.
    expect(header("Rows")).toBeTruthy();
    expect(bodyRows()[0]!.cells[1]!.textContent).toContain(
      SOURCES[0]!.rows === null ? "–" : String(SOURCES[0]!.rows),
    );
  });

  it("phoneLabel draws nothing for an empty label, and is left out where it cannot stand: a primary or a truncate column, a scrolling table", async () => {
    const labelsIn = (index: number) =>
      bodyRows().map((row) =>
        row.cells[index]!.querySelector('[data-slot="data-table-cell-label"]'),
      );
    // An empty label: no padded empty block over the value.
    const empty = await mount(
      <Table
        columns={[
          COLUMNS[0]!,
          { ...COLUMNS[2]!, label: "", priority: "always", phoneLabel: true },
        ]}
        rowLink={undefined}
      />,
    );
    for (const label of labelsIn(1)) expect(label).toBeNull();
    await empty.unmount();
    // A truncate column, the primary column, and every column of a
    // scrolling table (no stacked rows there): none.
    const cut = await mount(
      <Table
        columns={[
          { ...COLUMNS[0]!, phoneLabel: true },
          {
            ...COLUMNS[2]!,
            priority: "always",
            phoneLabel: true,
            truncate: (row) => String(row.rows ?? "–"),
          },
        ]}
        rowLink={undefined}
      />,
    );
    for (const label of [...labelsIn(0), ...labelsIn(1)])
      expect(label).toBeNull();
    await cut.unmount();
    await mount(
      <Table
        overflow="scroll"
        columns={[
          COLUMNS[0]!,
          { ...COLUMNS[2]!, priority: "always", phoneLabel: true },
        ]}
        rowLink={undefined}
      />,
    );
    for (const label of labelsIn(1)) expect(label).toBeNull();
  });

  it("keeps table roles at every width", async () => {
    await mount(<Table />);
    expect(table().getAttribute("role")).toBe("table");
    for (const row of document.querySelectorAll("tr"))
      expect(row.getAttribute("role")).toBe("row");
    // The menu column's empty header is hidden from assistive technology.
    for (const th of document.querySelectorAll('th:not([aria-hidden="true"])'))
      expect(th.getAttribute("role")).toBe("columnheader");
    for (const td of document.querySelectorAll("tbody td"))
      expect(td.getAttribute("role")).toBe("cell");
    expect(document.querySelector("caption")?.textContent).toBe("Sources");
  });

  it("data-testid and aria-describedby reach the table", async () => {
    await mount(
      <Table data-testid="sources" aria-describedby="sources-note" id="t" />,
    );
    expect(table().getAttribute("data-testid")).toBe("sources");
    expect(table().getAttribute("aria-describedby")).toBe("sources-note");
    expect(table().id).toBe("t");
  });

  it("shows the footer inside the frame and the phone detail per row", async () => {
    await mount(
      <Table
        footer={<nav data-testid="pages">Pages</nav>}
        phoneDetail={(row) => `${row.rows ?? 0} rows`}
      />,
    );
    const frame = document.querySelector('[data-slot="data-table"]')!;
    expect(frame.querySelector('[data-testid="pages"]')).not.toBeNull();
    const detail = bodyRows()[0]!.querySelector(
      '[data-slot="data-table-detail"]',
    )!;
    expect(detail.textContent).toBe("120 rows");
    // In the primary cell, under its link; styles.css shows it in
    // stacked rows only.
    expect(detail.closest("td")).toBe(bodyRows()[0]!.cells[0]);
  });

  it("a phoneDetail that is null for a row adds no line there", async () => {
    await mount(
      <Table phoneDetail={(row) => (row.rows === null ? null : "rows")} />,
    );
    const lines = bodyRows().map(
      (row) => !!row.querySelector('[data-slot="data-table-detail"]'),
    );
    expect(lines).toEqual([true, false, true]);
  });

  it("DataTableName shows an icon tile, the name and a second line, each cut", async () => {
    await mount(
      <Table
        columns={[
          {
            ...COLUMNS[0]!,
            cell: (row) => (
              <DataTableName
                icon={<svg data-testid="glyph" />}
                title={row.name}
                description={row.project}
              />
            ),
          },
        ]}
      />,
    );
    const name = bodyRows()[0]!.querySelector('[data-slot="data-table-name"]')!;
    expect(name.closest("a")).not.toBeNull();
    expect(name.querySelector('[data-testid="glyph"]')).not.toBeNull();
    expect(
      [...name.querySelectorAll('[data-slot="truncate"]')].map(
        (line) => line.textContent,
      ),
    ).toEqual(["Billing", "Core"]);
  });

  it("DataTableName's verbatim covers both lines", async () => {
    await mount(
      <Table
        columns={[
          {
            ...COLUMNS[0]!,
            cell: (row) =>
              row.name === "Billing" ? (
                <DataTableName
                  data-testid="cut"
                  title="dana-m.mueller@example.org"
                  description="dana-m.mueller@example.org"
                  verbatim
                />
              ) : row.name === "Analytics" ? (
                <DataTableName
                  data-testid="wrapped"
                  title="dana-m.mueller@example.org"
                  badges={<span>You</span>}
                  description="dana-m.mueller@example.org"
                  wrapDescription
                  verbatim
                />
              ) : (
                <DataTableName
                  data-testid="prose"
                  title="Dana"
                  description="Billing"
                />
              ),
          },
        ]}
      />,
    );
    const lines = (id: string) => {
      const name = document.querySelector(`[data-testid="${id}"]`)!;
      const found = [
        ...name.querySelectorAll(
          '[data-slot="truncate"], [data-slot="data-table-name-description"]',
        ),
      ];
      expect(found).toHaveLength(2);
      return found;
    };
    // The name, and the second line cut or wrapped, with or without badges.
    for (const id of ["cut", "wrapped"])
      for (const line of lines(id)) {
        expect(line.textContent).toBe("dana-m.mueller@example.org");
        expect(line.className).toContain("hyphens-none");
      }
    // Without verbatim both lines hyphenate as prose.
    for (const line of lines("prose"))
      expect(line.className).not.toContain("hyphens-none");
  });

  it("DataTableName shows badges right after the name, on its line, before the second line", async () => {
    await mount(
      <Table
        columns={[
          {
            ...COLUMNS[0]!,
            cell: (row) => (
              <DataTableName
                title={row.name}
                badges={
                  row.name === "Billing" ? (
                    <span data-testid="badge">You</span>
                  ) : undefined
                }
                description={row.project}
              />
            ),
          },
        ]}
      />,
    );
    const name = bodyRows()[0]!.querySelector('[data-slot="data-table-name"]')!;
    const line = name.querySelector('[data-slot="data-table-name-title"]')!;
    // The name, then its badges, together on the first line.
    expect([...line.children].map((child) => child.textContent)).toEqual([
      "Billing",
      "You",
    ]);
    // Parted by a space (stacked, dropped where the line wraps) and the
    // margin in columns.
    expect(line.textContent).toBe("Billing You");
    expect(line.querySelector('[data-testid="badge"]')).not.toBeNull();
    // Inside the row link, ahead of the second line.
    expect(line.closest("a")).not.toBeNull();
    const description = [...name.querySelectorAll('[data-slot="truncate"]')].at(
      -1,
    )!;
    expect(description.textContent).toBe("Core");
    expect(line.compareDocumentPosition(description)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // The least-width rule: a name with badges has the same least width
    // as without them. Its sizer (the stacked row's least width) is the
    // name alone, as for a row without badges; the line itself is
    // contained as a lone name's Truncate is (no width of its own when
    // stacked) and switches between the cut line in columns and text
    // that wraps at its words when stacked (styles.css); nothing lets
    // the name break inside a word to make room for the badges.
    const sizer = (root: Element) =>
      root.querySelector('[data-slot="data-table-name-size"]')!;
    const plain = bodyRows()[1]!.querySelector(
      '[data-slot="data-table-name"]',
    )!;
    expect(sizer(name).getAttribute("data-line")).toBe("Billing");
    expect(sizer(name).className).toBe(sizer(plain).className);
    expect(line.className).toContain("[contain:var(--truncate-contain,none)]");
    expect(line.className).toContain("[display:var(--dt-name-line,flex)]");
    const text = line.querySelector('[data-slot="truncate"]')!;
    expect(text.className).toContain("[display:var(--dt-name-text,block)]!");
    expect(text.className).not.toContain("anywhere");
    expect(text.className).not.toContain("[contain:none]");
    // A row without badges keeps the plain first line.
    const other = bodyRows()[1]!.querySelector(
      '[data-slot="data-table-name"]',
    )!;
    expect(
      other.querySelector('[data-slot="data-table-name-title"]'),
    ).toBeNull();
  });

  it("mounts a row's menu on first use: focus on its button keeps the focus on the real one", async () => {
    await mount(<Table />);
    const button = () =>
      bodyRows()[1]!.querySelector<HTMLButtonElement>(
        '[data-slot="data-table-menu"] button',
      )!;
    const standIn = button();
    expect(standIn.getAttribute("aria-label")).toBe("Actions for Analytics");
    await act(async () => standIn.focus());
    await settle();
    expect(button()).not.toBe(standIn);
    expect(document.activeElement).toBe(button());
    expect(button().getAttribute("aria-label")).toBe("Actions for Analytics");
    // Other rows keep their stand-in.
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(0);
  });

  it("a click on a row's menu button opens its menu, also before first use", async () => {
    await mount(<Table />);
    await click(
      bodyRows()[2]!.querySelector('[data-slot="data-table-menu"] button')!,
    );
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    expect(document.querySelector('[role="menuitem"]')?.textContent).toBe(
      "Edit",
    );
  });

  it("a mouse press on a row's menu button the row never woke opens the menu and leaves it open, with the focus in it (#1141)", async () => {
    // The pointer entered the row before the page was hydrated, so the
    // row did not wake its menu: the press lands on the stand-in.
    await mount(<Table />);
    const button = () =>
      bodyRows()[2]!.querySelector<HTMLButtonElement>(
        '[data-slot="data-table-menu"] button',
      )!;
    const standIn = button();
    const down = new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      pointerType: "mouse",
      button: 0,
    });
    await act(async () => {
      standIn.dispatchEvent(down);
    });
    // Its compatibility mousedown is dropped: a browser sends none.
    expect(down.defaultPrevented).toBe(true);
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    await waitFor(
      () =>
        document
          .querySelector('[role="menu"]')!
          .contains(document.activeElement) === true,
    );
    await settle();
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    // Escape gives the focus to the real button.
    await press("Escape");
    await waitFor(() => document.querySelector('[role="menu"]') === null);
    await waitFor(() => document.activeElement === button());
    expect(button()).not.toBe(standIn);
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it.each([
    ["right", 2],
    ["middle", 1],
  ])(
    "a %s-button press on a row's menu button opens nothing and keeps the browser's default",
    async (_name, which) => {
      await mount(<Table />);
      const standIn = bodyRows()[2]!.querySelector<HTMLButtonElement>(
        '[data-slot="data-table-menu"] button',
      )!;
      const down = new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerType: "mouse",
        button: which,
      });
      await act(async () => {
        standIn.dispatchEvent(down);
      });
      await settle();
      expect(down.defaultPrevented).toBe(false);
      expect(document.querySelector('[role="menu"]')).toBeNull();
    },
  );

  it("pointing at a row mounts its menu", async () => {
    await mount(<Table />);
    const row = bodyRows()[0]!;
    const before = row.querySelector('[data-slot="data-table-menu"] button');
    await act(async () => {
      row.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      row.dispatchEvent(new PointerEvent("pointerenter"));
    });
    await settle();
    const after = row.querySelector('[data-slot="data-table-menu"] button');
    expect(after).not.toBe(before);
    expect(after?.getAttribute("aria-haspopup")).toBe("menu");
  });

  it("a cut cell is a hidden copy of the row link, so modified and middle clicks work as on a link", async () => {
    await mount(<Table />);
    const cell = bodyRows()[0]!.cells[3]!;
    const link = cell.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/sources/b");
    expect(link.getAttribute("tabindex")).toBe("-1");
    expect(link.getAttribute("aria-hidden")).toBe("true");
    expect(link.querySelector('[data-slot="truncate"]')?.textContent).toBe(
      "Core",
    );
    // Its text stays readable for assistive technology.
    expect(cell.querySelector(".sr-only")?.textContent).toBe("Core");
    // No script forwards the click: the browser follows the link itself.
    const forwarded = vi.fn((event: MouseEvent) => event.preventDefault());
    bodyRows()[0]!
      .cells[0]!.querySelector("a")!
      .addEventListener("click", forwarded);
    link.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        metaKey: true,
      }),
    );
    expect(forwarded).not.toHaveBeenCalled();
  });

  it("sort buttons are 44 px tall on phones", async () => {
    await mount(<Table />);
    const button = header("Name").querySelector("button")!;
    expect(button.className.split(/\s+/)).toContain("max-phone:min-h-11");
  });

  it("the menu column's header is an empty header hidden from assistive technology", async () => {
    await mount(<Table />);
    const headRow = document.querySelector("thead tr")!;
    const last = headRow.lastElementChild!;
    expect(last.tagName).toBe("TH");
    expect(last.getAttribute("aria-hidden")).toBe("true");
    expect(last.textContent).toBe("");
    expect(headRow.querySelectorAll('[role="cell"]')).toHaveLength(0);
  });

  it("DataTableName passes native attributes to its root", async () => {
    await mount(
      <DataTableName
        title="Billing"
        description="Core"
        data-testid="name"
        aria-describedby="note"
        id="n1"
      />,
    );
    const root = document.querySelector('[data-testid="name"]')!;
    expect(root.getAttribute("data-slot")).toBe("data-table-name");
    expect(root.getAttribute("aria-describedby")).toBe("note");
    expect(root.id).toBe("n1");
  });

  it("a click on a never-used row menu button opens the menu with the focus in it; Escape returns it to the button", async () => {
    await mount(<Table />);
    const cell = () =>
      bodyRows()[1]!.querySelector('[data-slot="data-table-menu"]')!;
    const standIn = cell().querySelector("button")!;
    // A screen reader's browse mode clicks without moving the focus.
    await act(async () => {
      standIn.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    await waitFor(
      () =>
        document
          .querySelector('[role="menu"]')!
          .contains(document.activeElement) === true,
    );
    await press("Escape");
    await waitFor(() => document.querySelector('[role="menu"]') === null);
    await waitFor(
      () => document.activeElement === cell().querySelector("button"),
    );
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Actions for Analytics",
    );
  });

  it("Enter on a never-used row menu button opens the menu with the focus in it; Escape returns it to the button", async () => {
    await mount(<Table />);
    const button = () =>
      bodyRows()[2]!.querySelector<HTMLButtonElement>(
        '[data-slot="data-table-menu"] button',
      )!;
    // Tab lands on the stand-in: the real button takes its place and the
    // focus.
    await act(async () => button().focus());
    await settle();
    expect(document.activeElement).toBe(button());
    expect(button().getAttribute("aria-label")).toBe("Actions for Crashes");
    // Enter as a browser delivers it to a <button>: the key, then the
    // click it activates (jsdom only dispatches the key). The journey
    // "Enter on the row link navigates, Enter on the menu button opens
    // the menu…" does the same with a real key on an untouched row.
    const enter = await press("Enter");
    if (!enter.defaultPrevented)
      await act(async () => {
        button().dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            detail: 0,
          }),
        );
      });
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    await waitFor(
      () =>
        document
          .querySelector('[role="menu"]')!
          .contains(document.activeElement) === true,
    );
    await press("Escape");
    await waitFor(() => document.querySelector('[role="menu"]') === null);
    await waitFor(() => document.activeElement === button());
  });

  it("the type asks for rowMenuLabel with rowMenu", () => {
    // @ts-expect-error rowMenu without rowMenuLabel leaves the button unnamed.
    const props: DataTableProps<Source> = {
      label: "t",
      columns: COLUMNS,
      rows: [],
      rowKey: (row) => row.id,
      empty: null,
      rowMenu: () => null,
    };
    expect(props.rowMenu).toBeDefined();
  });
});

describe('DataTable overflow="scroll" (an editor\'s preview grid)', () => {
  const classes = (element: Element) => element.className.split(/\s+/);

  it("grows with its columns so the box around it scrolls, never cutting the frame to the box", async () => {
    await mount(<Table overflow="scroll" />);
    const frame = document.querySelector<HTMLElement>(
      '[data-slot="data-table"]',
    )!;
    expect(frame.getAttribute("data-overflow")).toBe("scroll");
    expect(classes(frame)).toEqual(
      expect.arrayContaining(["w-max", "min-w-full", "overflow-clip"]),
    );
    // overflow: hidden would make the frame the box the header sticks to.
    expect(classes(frame)).not.toContain("overflow-hidden");
  });

  it("keeps its empty state in the visible box: pinned to the start, as wide as the box, never scrolling with the columns", async () => {
    await mount(<Table overflow="scroll" rows={[]} />);
    const empty = document.querySelector<HTMLElement>(
      '[data-slot="data-table-empty"]',
    )!;
    expect(empty.textContent).toBe("No sources");
    // The region is the size container (100cqi is its visible width).
    expect(
      classes(document.querySelector('[data-slot="data-table-scroll"]')!),
    ).toContain("@container");
    expect(classes(empty)).toEqual(
      expect.arrayContaining(["sticky", "left-0", "w-[calc(100cqi-2px)]"]),
    );
  });

  it("holds the header at the top of the box that scrolls", async () => {
    await mount(<Table overflow="scroll" />);
    // The head as a whole: a grid row's cell could only stick inside
    // its own row.
    expect(classes(document.querySelector("thead")!)).toEqual(
      expect.arrayContaining(["sticky", "top-0", "bg-subtle"]),
    );
  });

  it("keeps the table form and every column at every width", async () => {
    await mount(<Table overflow="scroll" phoneDetail={(row) => row.project} />);
    expect(table().className).not.toMatch(/table-stacked:block/);
    for (const row of document.querySelectorAll("tr"))
      expect(row.className).not.toMatch(/table-stacked:grid/);
    for (const cell of document.querySelectorAll("td, th"))
      expect(cell.className).not.toMatch(
        /max-narrow:hidden|table-stacked:|table-columns:/,
      );
    // No phone line: every value has its column.
    expect(
      document.querySelector('[data-slot="data-table-detail"]'),
    ).toBeNull();
  });

  it("gives a cut column 10 rem whatever its text, so a long value cannot widen it", async () => {
    const long = "x".repeat(200);
    await mount(
      <Table overflow="scroll" rows={[{ ...SOURCES[0]!, project: long }]} />,
    );
    const cut = bodyRows()[0]!.querySelector<HTMLElement>(
      '[data-slot="truncate"]',
    )!;
    expect(cut.textContent).toBe(long);
    // Its track is minmax(10rem, 1fr) (see "column widths"); the cell
    // takes no width from its text.
    expect(classes(cut.closest("td")!)).toEqual(
      expect.arrayContaining(["w-0", "min-w-full"]),
    );
    expect(table().style.getPropertyValue("--data-table-columns")).toMatch(
      /^minmax\(10rem, 1fr\) .* minmax\(10rem, 1fr\) 3\.5rem$/,
    );
  });

  it("scrolls in a region named like the table, a tab stop only while something overflows", async () => {
    await mount(<Table overflow="scroll" />);
    const region = document.querySelector<HTMLElement>(
      '[data-slot="data-table-scroll"]',
    )!;
    expect(region.getAttribute("role")).toBe("region");
    expect(region.getAttribute("aria-label")).toBe("Sources");
    expect(region.contains(table())).toBe(true);
    // Both ways, capped by a container with a height (an editor's pane).
    expect(classes(region)).toEqual(
      expect.arrayContaining([
        "overflow-auto",
        "max-h-full",
        "min-w-0",
        // Its table's width never widens what holds it.
        "contain-inline-size",
      ]),
    );
    // jsdom lays nothing out: everything fits, so no extra tab stop.
    expect(region.hasAttribute("tabindex")).toBe(false);
    await cleanup();

    // Columns wider than the box: the arrow keys can scroll it once it
    // has the focus (a tab stop, with the focus ring).
    const width = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "scrollWidth",
    );
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get() {
        return (this as HTMLElement).dataset.slot === "data-table-scroll"
          ? 2000
          : 0;
      },
    });
    try {
      await mount(<Table overflow="scroll" />);
      const wide = document.querySelector<HTMLElement>(
        '[data-slot="data-table-scroll"]',
      )!;
      expect(wide.tabIndex).toBe(0);
      expect(wide.className).toMatch(/focus-visible:focus-ring/);
      wide.focus();
      expect(document.activeElement).toBe(wide);
    } finally {
      if (width)
        Object.defineProperty(HTMLElement.prototype, "scrollWidth", width);
      else
        delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;
    }
  });

  it("sets every value in ink, so a quieter one can stand apart", async () => {
    await mount(<Table overflow="scroll" />);
    for (const cell of bodyRows()[0]!.querySelectorAll("td"))
      expect(cell.className).not.toMatch(/text-ink-muted/);
  });

  it("a table that cuts has no scroll region", async () => {
    await mount(<Table />);
    expect(
      document.querySelector('[data-slot="data-table-scroll"]'),
    ).toBeNull();
  });

  it("loading rows follow the same form", async () => {
    await mount(<Table overflow="scroll" loading loadingRows={2} />);
    expect(bodyRows()).toHaveLength(2);
    for (const row of bodyRows())
      expect(row.className).not.toMatch(/table-stacked:grid/);
  });
});

describe("DataTable column description", () => {
  it("shows a quieter line under the header, part of the header's name", async () => {
    await mount(
      <Table
        columns={COLUMNS.map((column) =>
          column.id === "rows" ? { ...column, description: "Integer" } : column,
        )}
      />,
    );
    const rows = header("Rows");
    expect(
      rows.querySelector('[data-slot="data-table-header-description"]')
        ?.textContent,
    ).toBe("Integer");
    // Sorting still works from its button.
    expect(rows.querySelector("button")?.textContent).toBe("Rows");
  });
});

describe("DataTable column widths (#1109)", () => {
  const classes = (element: Element) => element.className.split(/\s+/);
  const tracks = (name = "--data-table-columns") =>
    table().style.getPropertyValue(name);
  const frame = () =>
    document.querySelector<HTMLElement>('[data-slot="data-table"]')!;
  const box = () => document.querySelector<HTMLElement>("[data-dt]")!;

  it("the primary column keeps max(12 rem, 25%) and takes the spare width; short columns size to their content", async () => {
    await mount(<Table />);
    // name (primary), status, rows (a figure), project (truncate), menu.
    // With another fill column the name comes first: it grows to its
    // widest value before project gets spare width (the name is never
    // cut while project keeps more than its least width).
    expect(tracks()).toBe(
      "minmax(max(12rem, 25%), max-content) fit-content(15rem) fit-content(15rem) minmax(10rem, 1fr) 3.5rem",
    );
    expect(box().hasAttribute("data-name-first")).toBe(true);
    // Without the low priority project column, once it gives way.
    expect(tracks("--data-table-columns-compact")).toBe(
      "minmax(max(12rem, 25%), 1fr) fit-content(15rem) fit-content(15rem) 3.5rem",
    );
    // The table is laid out by styles.css, inside the box that holds the
    // layout switches; no layout utilities on it.
    expect(table().parentElement).toBe(box());
    expect(table().className).not.toMatch(/table-(stacked|columns|dropped):/);
  });

  it("without another fill column the name takes the spare width (1fr), its cells sized by their track", async () => {
    await mount(
      <Table columns={COLUMNS.filter((column) => column.id !== "project")} />,
    );
    expect(tracks()).toBe(
      "minmax(max(12rem, 25%), 1fr) fit-content(15rem) fit-content(15rem) 3.5rem",
    );
    expect(box().hasAttribute("data-name-first")).toBe(false);
  });

  it("decides its layout by CSS: the frame is a container named after the widths, in rem, below which it drops low columns and stacks", async () => {
    await mount(<Table />);
    // Status: its header needs max(6, 6 x 0.4 + 2 + 1.25 sort) = 6;
    // rows: max(4, 4 x 0.4 + 3.25) = 4.85. Without project: 12 + 6 +
    // 4.85 + 3.5 + 0.5 = 26.85 -> 27; the name a quarter: 14.85 / 0.75
    // = 19.8. With project (10): 36.85 -> 37.
    expect(frame().style.containerName).toBe("dt-s-27 dt-d-37 dt-n-17");
    expect(box().dataset.need).toBe("36.85");
    expect(classes(frame())).toContain("@container");
    // Nothing is measured: the same markup on the server and after it.
    expect(frame().hasAttribute("data-layout")).toBe(false);
  });

  it("content columns never widen past their track: values wrap (a long token anywhere), chips and cut text shrink", async () => {
    await mount(<Table rows={[{ ...SOURCES[0]!, status: "x".repeat(80) }]} />);
    const row = bodyRows()[0]!;
    expect(row.cells[2]!.dataset.width).toBe("content");
    expect(classes(row.cells[2]!)).toContain("[overflow-wrap:anywhere]");
    expect(row.cells[2]!.className).not.toMatch(/whitespace-nowrap|max-w-0/);
  });

  it("a header sizes its column by its longer half at most: it wraps onto two lines instead of widening the column", async () => {
    await mount(
      <Table
        columns={COLUMNS.map((column) =>
          column.id === "rows"
            ? { ...column, label: "Last successful synchronisation" }
            : column,
        )}
      />,
    );
    const th = header("Last successful");
    const label = th.querySelector('[data-slot="data-table-header-label"]')!;
    // Takes no width itself, wraps balanced, inside the sort button.
    expect(classes(label)).toEqual(
      expect.arrayContaining(["w-0", "text-balance", "break-words"]),
    );
    expect(label.closest("button")).not.toBeNull();
    // The invisible copy of the longer half gives the column its width.
    const size = th.querySelector('[data-slot="data-table-header-size"]')!;
    expect(size.textContent).toBe("Last successful");
    expect(size.getAttribute("aria-hidden")).toBe("true");
    expect(classes(size)).toEqual(
      expect.arrayContaining(["invisible", "h-0", "whitespace-nowrap"]),
    );
    // A second copy, the whole header wrapping freely, gives the column
    // its natural width: one line while the table has room.
    const natural = th.querySelector(
      '[data-slot="data-table-header-natural"]',
    )!;
    expect(natural.textContent).toBe("Last successful synchronisation");
    expect(natural.getAttribute("aria-hidden")).toBe("true");
    expect(classes(natural)).toEqual(
      expect.arrayContaining(["invisible", "h-0"]),
    );
    expect(classes(natural)).not.toContain("whitespace-nowrap");
    // At most 7 rem of text (8.25 with the sort icon): a longer header
    // wraps rather than take width from the name.
    expect(classes(natural)).toContain("max-w-33");
  });

  it("longerHalf splits a header at its most balanced space", () => {
    expect(longerHalf("Rows written")).toBe("written");
    expect(longerHalf("Nächste Synchronisierung")).toBe("Synchronisierung");
    expect(longerHalf("Last success")).toBe("success");
    expect(longerHalf("Last successful sync")).toBe("successful sync");
    expect(longerHalf("Status")).toBe("Status");
  });

  it("fill columns take no width from their text, so a long value cannot widen them", async () => {
    await mount(
      <Table rows={[{ ...SOURCES[0]!, project: "x".repeat(200) }]} />,
    );
    for (const cell of [bodyRows()[0]!.cells[0]!, bodyRows()[0]!.cells[3]!])
      expect(cell.dataset.width).toBe("fill");
  });

  it("width, minWidth and maxWidth set a column's track and its least width", async () => {
    await mount(
      <Table
        columns={[
          { ...COLUMNS[0]!, minWidth: 16 },
          { ...COLUMNS[1]!, maxWidth: 8 },
          { ...COLUMNS[2]!, width: "fill", minWidth: 6, maxWidth: 12 },
          // A truncate column sized to its text, cut only when room runs out.
          { ...COLUMNS[3]!, width: "content", maxWidth: 20, minWidth: 6 },
        ]}
      />,
    );
    expect(tracks()).toBe(
      "minmax(max(16rem, 25%), 1fr) fit-content(8rem) minmax(6rem, 12rem) fit-content(20rem) 3.5rem",
    );
    // 16 + 6 (status) + 6 + 3.5 + 0.5 = 32; with project (6): 38.
    // The narrow width: a stacked name 8 (whatever its column's least),
    // 8 + 6 - 1.25 + 3.5 = 16.25 -> 17.
    expect(frame().style.containerName).toBe("dt-s-32 dt-d-38 dt-n-17");
  });

  it("a status column of minWidth 6 keeps the chip beside the name at a 19 rem frame, one of minWidth 13 puts it below", async () => {
    const narrow = async (minWidth: number) => {
      await mount(
        <DataTable<Source>
          label="Sources"
          columns={[COLUMNS[0]!, { ...COLUMNS[1]!, minWidth }]}
          rows={SOURCES}
          rowKey={(row) => row.id}
          empty={null}
        />,
      );
      // The container rule's width (dt-n-<rem>, styles.css): below it a
      // stacked row's chip goes under the name (#1180).
      const step = Number(
        /\bdt-n-(\d+)\b/.exec(frame().style.containerName)?.[1],
      );
      await cleanup();
      return step;
    };
    // A stacked name's least width (8: it wraps) and the chip's (each
    // with its cell's padding, 4 rem, where the row needs 2.75: its
    // padding and the gap): 8 + 6 - 1.25 = 12.75 -> 16 (the least step).
    const short = await narrow(6);
    expect(short).toBe(16);
    expect(19 < short).toBe(false);
    // 8 + 13 - 1.25 = 19.75 -> 20: under 20 rem the chip goes below.
    const long = await narrow(13);
    expect(long).toBe(20);
    expect(19 < long).toBe(true);
  });

  it("the row menu adds its width and gap to the narrow width; a table without a status column has none", async () => {
    await mount(<Table />);
    // 8 + 6 - 1.25 + 3.5 (the menu, 2.75, and its gap) = 16.25 -> 17.
    expect(frame().style.containerName).toBe("dt-s-27 dt-d-37 dt-n-17");
    await cleanup();
    await mount(<Table columns={COLUMNS.filter((c) => c.role !== "status")} />);
    expect(frame().style.containerName).not.toMatch(/dt-n-/);
  });

  it("without a row menu there is no menu track", async () => {
    await mount(
      <DataTable<Source>
        label="Sources"
        columns={COLUMNS.slice(0, 3)}
        rows={SOURCES}
        rowKey={(row) => row.id}
        empty={null}
      />,
    );
    expect(tracks()).toBe(
      "minmax(max(12rem, 25%), 1fr) fit-content(15rem) fit-content(15rem)",
    );
  });

  it("logs an error in development when the columns need more than a cut table can lay out", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await mount(
        <Table
          columns={[
            COLUMNS[0]!,
            ...Array.from({ length: 12 }, (_, index) => ({
              ...COLUMNS[3]!,
              id: `wide-${index}`,
              priority: "normal" as const,
            })),
          ]}
        />,
      );
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('overflow="scroll"'),
      );
    } finally {
      error.mockRestore();
    }
  });

  it('overflow="scroll": fill columns get their least width (10 rem), content columns their text, at every width', async () => {
    await mount(<Table overflow="scroll" />);
    expect(tracks()).toBe(
      "minmax(10rem, 1fr) max-content max-content minmax(10rem, 1fr) 3.5rem",
    );
    expect(classes(table())).toEqual(
      expect.arrayContaining([
        "grid",
        "[grid-template-columns:var(--data-table-columns)]",
      ]),
    );
    // No layout container and no switches: a table that scrolls never
    // stacks.
    expect(frame().style.containerName).toBe("");
    expect(document.querySelector("[data-dt]")).toBeNull();
    const row = bodyRows()[0]!;
    expect(classes(row.cells[3]!)).toEqual(
      expect.arrayContaining(["w-0", "min-w-full"]),
    );
    expect(classes(row.cells[2]!)).toContain("whitespace-nowrap");
  });
});

describe("DataTable sorting by a column that gave way (#1109 N-3)", () => {
  const SORT_BY = {
    label: "Sort by",
    ascending: "ascending",
    descending: "descending",
  };

  it("a sortable column that can give way has a header text for assistive technology beside its button; styles.css swaps them", async () => {
    await mount(<Table sortByLabels={SORT_BY} />);
    const rows = header("Rows");
    expect(rows.dataset.give).toBe("normal");
    expect(rows.querySelector('[data-slot="data-table-sort"]')).not.toBeNull();
    expect(
      rows.querySelector('[data-slot="data-table-header-text"]')?.textContent,
    ).toBe("Rows");
    // The name's header never gives way: no extra text.
    expect(
      header("Name").querySelector('[data-slot="data-table-header-text"]'),
    ).toBeNull();
  });

  it('offers a "Sort by" control naming every sortable column and both directions, which sorts', async () => {
    const onSortChange = vi.fn();
    await mount(<Table sortByLabels={SORT_BY} onSortChange={onSortChange} />);
    const bar = document.querySelector<HTMLElement>(
      '[data-slot="data-table-sort-by"]',
    )!;
    // Shown by styles.css once a sortable column has given way: rows
    // when stacked (normal), none low here.
    expect(bar.hasAttribute("data-normal")).toBe(true);
    expect(bar.hasAttribute("data-low")).toBe(false);
    const trigger = bar.querySelector<HTMLElement>('[aria-label="Sort by"]')!;
    expect(trigger).not.toBeNull();
    await click(trigger);
    const options = [...document.querySelectorAll('[role="option"]')].map(
      (option) => option.textContent,
    );
    expect(options).toEqual([
      "Name, ascending",
      "Name, descending",
      "Rows, ascending",
      "Rows, descending",
    ]);
    await click(
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (option) => option.textContent === "Rows, descending",
      )!,
    );
    expect(onSortChange).toHaveBeenLastCalledWith({
      columnId: "rows",
      direction: "desc",
    });
    expect(names()).toEqual(["Billing", "Crashes", "Analytics"]);
  });

  it("a sortable status: its header gives way where the chips go under the names, and the control offers it there", async () => {
    // Only the name and the status sort: no column that gives way sorts,
    // so the control is there for the status alone.
    const columns = COLUMNS.map((column) =>
      column.id === "status"
        ? { ...column, sortValue: (row: Source) => row.status }
        : column.id === "rows"
          ? { ...column, sortValue: undefined }
          : column,
    );
    await mount(<Table columns={columns} sortByLabels={SORT_BY} />);
    const status = header("Status");
    expect(status.dataset.give).toBe("narrow");
    expect(
      status.querySelector('[data-slot="data-table-header-text"]')?.textContent,
    ).toBe("Status");
    const bar = document.querySelector<HTMLElement>(
      '[data-slot="data-table-sort-by"]',
    )!;
    expect(bar).not.toBeNull();
    expect(bar.hasAttribute("data-narrow-sort")).toBe(true);
    expect(bar.hasAttribute("data-normal")).toBe(false);
  });

  it("without sortBy there is no control", async () => {
    await mount(<Table />);
    expect(
      document.querySelector('[data-slot="data-table-sort-by"]'),
    ).toBeNull();
  });
});

describe("DataTable row line: the values of columns that gave way (#1109)", () => {
  const line = (row: HTMLTableRowElement) =>
    row.querySelector<HTMLElement>('[data-slot="data-table-secondary"]');
  const items = (row: HTMLTableRowElement) => [
    ...row.querySelectorAll<HTMLElement>(
      '[data-slot="data-table-secondary-item"]',
    ),
  ];

  it('shows "Header: value" for every column beside the name and status, in the primary cell, hidden from assistive technology and never focusable', async () => {
    await mount(<Table />);
    const row = bodyRows()[0]!;
    expect(line(row)!.closest("td")).toBe(row.cells[0]);
    expect(line(row)!.getAttribute("aria-hidden")).toBe("true");
    expect(line(row)!.hasAttribute("inert")).toBe(true);
    expect(items(row).map((item) => item.textContent)).toEqual([
      "Rows: 120",
      "Project: Core",
    ]);
    // Rows (normal): when the rows stack; project (low): once low
    // columns give way, stacked or not (styles.css reads these).
    expect(items(row).map((item) => item.dataset.give)).toEqual([
      "normal",
      "low",
    ]);
    expect(line(row)!.hasAttribute("data-normal")).toBe(true);
    expect(line(row)!.hasAttribute("data-low")).toBe(true);
    // The cells stay, visually hidden, for assistive technology.
    expect(row.cells[2]!.textContent).toBe("120");
  });

  it("leaves out omittable columns", async () => {
    await mount(
      <Table
        columns={COLUMNS.map((column) =>
          column.id === "rows" ? { ...column, omittable: true } : column,
        )}
      />,
    );
    expect(items(bodyRows()[0]!).map((item) => item.textContent)).toEqual([
      "Project: Core",
    ]);
    expect(line(bodyRows()[0]!)!.hasAttribute("data-normal")).toBe(false);
  });

  it("is not there for a table of only a name and a status, or one that scrolls", async () => {
    await mount(<Table columns={COLUMNS.slice(0, 2)} />);
    expect(line(bodyRows()[0]!)).toBeNull();
    await cleanup();
    await mount(<Table overflow="scroll" />);
    expect(line(bodyRows()[0]!)).toBeNull();
  });

  it("the primary cell lays its content and lines on grid rows of its own, so the other cells stay level with its first line", async () => {
    await mount(<Table />);
    const cell = bodyRows()[0]!.cells[0]!;
    // styles.css: four subgrid rows (content, phoneDetail, row line,
    // rowDetail).
    expect(cell.hasAttribute("data-lines")).toBe(true);
  });

  it("warns in development when a column that can give way holds a control", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await mount(
        <Table
          columns={COLUMNS.map((column) =>
            column.id === "rows"
              ? { ...column, cell: () => <button type="button">Go</button> }
              : column,
          )}
        />,
      );
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("a column that can give way"),
      );
    } finally {
      error.mockRestore();
    }
  });

  it("warns in development also for an omittable column that holds a control", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await mount(
        <Table
          columns={COLUMNS.map((column) =>
            column.id === "rows"
              ? {
                  ...column,
                  omittable: true,
                  cell: () => <button type="button">Go</button>,
                }
              : column,
          )}
        />,
      );
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("a column that can give way"),
      );
    } finally {
      error.mockRestore();
    }
  });

  it("a loading table offers no Sort by control", async () => {
    await mount(
      <Table
        loading
        rows={[]}
        sortByLabels={{
          label: "Sort by",
          ascending: "asc",
          descending: "desc",
        }}
      />,
    );
    expect(
      document.querySelector('[data-slot="data-table-sort-by"]'),
    ).toBeNull();
  });
});

describe("DataTable rowDetail", () => {
  const ERROR = "Sign-in refused: the token expired on the provider's side";
  const detail = (row: Source) =>
    row.status === "Failing" ? (
      <>
        Sign-in refused: <span lang="en">{ERROR}</span>
      </>
    ) : null;
  const line = () =>
    document.querySelector<HTMLElement>('[data-slot="data-table-row-detail"]')!;

  it("adds a wrapping line in the row's first cell, after the link and outside it, describing the link", async () => {
    await mount(<Table rowDetail={detail} />);
    // The same rows: counts, sorting and paging do not change.
    expect(bodyRows()).toHaveLength(3);
    const row = bodyRows()[1]!;
    const cell = row.cells[0]!;
    expect(line().closest("td")).toBe(cell);
    const link = cell.querySelector("a")!;
    expect(link.textContent).toBe("Analytics");
    expect(link.contains(line())).toBe(false);
    expect(link.compareDocumentPosition(line())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(link.getAttribute("aria-describedby")).toBe(line().id);
    expect(line().id).not.toBe("");
    expect(line().querySelector('[lang="en"]')?.textContent).toBe(ERROR);
    // Wraps, never cut, across the table (100cqi of the table).
    expect(line().className).toMatch(/\bbreak-words\b/);
    expect(line().className).not.toMatch(/\btruncate\b/);
    // As wide as the table (100cqi of the frame): styles.css.
    // Its width query's container: the frame.
    expect(
      document
        .querySelector('[data-slot="data-table"]')!
        .className.split(/\s+/),
    ).toContain("@container");
    // The cell spans the row's two lines; other rows have none.
    expect(cell.hasAttribute("data-lines")).toBe(true);
    expect(
      bodyRows()[0]!.querySelector('[data-slot="data-table-row-detail"]'),
    ).toBeNull();
    expect(
      bodyRows()[0]!.querySelector("a")!.hasAttribute("aria-describedby"),
    ).toBe(false);
  });

  it("is shown at every width and moves with its row when sorted", async () => {
    await mount(<Table rowDetail={detail} />);
    expect(line().className).not.toMatch(
      /(^|\s)(max-narrow|table-stacked|table-columns):hidden/,
    );
    await click(header("Name").querySelector("button")!);
    expect(bodyRows()[0]!.contains(line())).toBe(true);
    expect(bodyRows()[0]!.textContent).toContain("Analytics");
  });

  it("comes after the phone detail and the row's line", async () => {
    await mount(
      <Table rowDetail={detail} phoneDetail={(row) => row.project} />,
    );
    const cell = bodyRows()[1]!.cells[0]!;
    const order = [...cell.children].map((child) =>
      child.getAttribute("data-slot"),
    );
    expect(order).toEqual([
      "data-table-link",
      "data-table-detail",
      "data-table-secondary",
      "data-table-row-detail",
    ]);
  });

  it("warns in development when a linked row's detail holds a control", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await mount(
        <Table
          rowDetail={(row) =>
            row.status === "Failing" ? (
              <button type="button">More</button>
            ) : null
          }
        />,
      );
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("rowDetail holds a control"),
      );
      error.mockClear();
      await cleanup();
      await mount(
        <Table
          rowLink={undefined}
          rowDetail={(row) =>
            row.status === "Failing" ? (
              <button type="button">More</button>
            ) : null
          }
        />,
      );
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });

  it("with a rowLink it is plain text under the stretched link, never above it", async () => {
    await mount(<Table rowDetail={detail} />);
    // Not raised over the link (cells that must take clicks are z-[1]).
    expect(line().className).not.toMatch(/\bz-|\brelative\b/);
  });

  it("without a rowLink it describes the row and may hold a control (a Show more disclosure)", async () => {
    const onToggle = vi.fn();
    await mount(
      <Table
        rowLink={undefined}
        rowDetail={(row) =>
          row.status === "Failing" ? (
            <>
              {ERROR}{" "}
              <button type="button" onClick={onToggle}>
                Show more
              </button>
            </>
          ) : null
        }
      />,
    );
    expect(bodyRows()[1]!.getAttribute("aria-describedby")).toBe(line().id);
    const more = line().querySelector("button")!;
    more.focus();
    expect(document.activeElement).toBe(more);
    await click(more);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('works in a table of overflow="scroll"', async () => {
    await mount(<Table overflow="scroll" rowDetail={detail} />);
    expect(line().textContent).toContain(ERROR);
    // The cell spans the row's two grid rows: content, then the line.
    expect(line().closest("td")!.className).toMatch(/\brow-span-2\b/);
    expect(
      document
        .querySelector('[data-slot="data-table-scroll"]')!
        .className.split(/\s+/),
    ).toContain("@container");
  });
});

describe("DataTable row-action column (#1307)", () => {
  const revoke = vi.fn();
  const ACTION: DataTableActionColumn<Source> = {
    kind: "action",
    id: "revoke",
    label: "Revoke",
    rowAction: (row) =>
      row.name === "Analytics"
        ? null
        : row.name === "Crashes"
          ? {
              label: "Revoke",
              disabled: true,
              disabledReason: "Only owners can revoke this",
            }
          : {
              label: "Revoke",
              tone: "danger",
              onClick: () => revoke(row.id),
              "data-testid": `revoke-${row.id}`,
              "aria-describedby": "own-description",
            },
  };
  const actionButton = (row: HTMLTableRowElement) =>
    row.querySelector<HTMLElement>('[data-slot="data-table-action"] button');
  /** The accessible name aria-labelledby gives. */
  const nameOf = (element: HTMLElement) =>
    (element.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  const box = () => document.querySelector<HTMLElement>("[data-dt]")!;
  const frame = () =>
    document.querySelector<HTMLElement>('[data-slot="data-table"]')!;

  afterEach(() => revoke.mockReset());

  it("an action column renders one button per row named by its label", async () => {
    // Declared before the other columns: still the row's end.
    await mount(<Table columns={[ACTION, ...COLUMNS]} />);
    const [billing] = bodyRows();
    const button = actionButton(billing!)!;
    expect(button.tagName).toBe("BUTTON");
    expect(button.textContent).toBe("Revoke");
    // Its label, then the row it acts on.
    expect(nameOf(button)).toBe("Revoke Billing");
    expect(button.dataset.size).toBe("small");
    expect(button.dataset.variant).toBe("danger");
    expect(button.dataset.phoneTarget).toBe("area");
    // At the row's end, before the menu; the column's name is its
    // header, for assistive technology only.
    const cells = [...billing!.children];
    expect(cells.at(-2)!.getAttribute("data-slot")).toBe("data-table-action");
    expect(cells.at(-1)!.getAttribute("data-slot")).toBe("data-table-menu");
    const headers = [
      ...document.querySelectorAll<HTMLElement>('[role="columnheader"]'),
    ];
    const actionHeader = headers.at(-1)!;
    expect(actionHeader.textContent).toBe("Revoke");
    expect(actionHeader.querySelector(".sr-only")).not.toBeNull();
    expect(actionHeader.hasAttribute("aria-sort")).toBe(false);
    expect(actionHeader.querySelector("button")).toBeNull();
    await click(button);
    expect(revoke).toHaveBeenCalledWith("b");
  });

  it("null renders no button and keeps the cell", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} />);
    const analytics = bodyRows()[1]!;
    expect(actionButton(analytics)).toBeNull();
    expect(
      analytics.querySelector('[data-slot="data-table-action"]'),
    ).not.toBeNull();
    expect(bodyRows().map((row) => actionButton(row) !== null)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it("disabled with a reason describes the button and it stays a tab stop", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} />);
    const button = actionButton(bodyRows()[2]!)!;
    expect(button.matches(FOCUSABLE)).toBe(true);
    expect(nameOf(button)).toBe("Revoke Crashes");
    await expectDisabledWithReason(button, "Only owners can revoke this");
  });

  it("the action comes after the row link and before the menu in the tab order", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} />);
    const row = bodyRows()[0]!;
    const stops = [...row.querySelectorAll<HTMLElement>(FOCUSABLE)];
    expect(
      stops.map((stop) => stop.textContent || stop.getAttribute("aria-label")),
    ).toEqual(["Billing", "Revoke", "Actions for Billing"]);
    // Not inside the row link: its own control above the stretched link.
    const link = row.querySelector('[data-slot="data-table-link"]')!;
    expect(link.contains(stops[1]!)).toBe(false);
  });

  it("a click on the action runs it and not the row link (the journey checks Enter)", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} />);
    const row = bodyRows()[0]!;
    const follow = vi.fn((event: Event) => event.preventDefault());
    for (const link of row.querySelectorAll("a"))
      link.addEventListener("click", follow);
    await click(actionButton(row)!);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(follow).not.toHaveBeenCalled();
  });

  it("a stacked row puts it on a line of its own at the row's end, taking no width from the name", async () => {
    // A long label (wider than the status and the menu together).
    const wide: DataTableActionColumn<Source> = {
      ...ACTION,
      rowAction: () => ({ label: "Aus dem Archiv holen" }),
    };
    const columns = [COLUMNS[0]!, COLUMNS[1]!];
    const layout = () => ({
      narrow: /\bdt-n-\d+\b/.exec(frame().style.containerName)?.[0],
      primary: [
        ...bodyRows()[0]!.querySelector('[data-place="primary"]')!.attributes,
      ]
        .map((attribute) => `${attribute.name}=${attribute.value}`)
        .sort(),
    });
    await mount(<Table columns={columns} />);
    const without = layout();
    await cleanup();
    await mount(<Table columns={[...columns, wide]} />);
    // The primary cell and the narrow width are those of the table
    // without an action: the stacked row's first line is unchanged.
    expect(layout()).toEqual(without);
    expect(box().dataset.action).toBe("menu");
    const cell = bodyRows()[0]!.querySelector<HTMLElement>(
      '[data-slot="data-table-action"]',
    )!;
    expect(cell.dataset.place).toBe("action");
    // styles.css: stacked, across the whole row (spanning the name's
    // flexible track, so it sizes no track), after the row's lines
    // (auto-placed: no row of its own), at its end; the stacked row's
    // tracks are not changed for an action table.
    const styles = readFileSync(
      join(import.meta.dirname, "../styles/styles.css"),
      "utf8",
    );
    const rule =
      /\[data-dt\] \[data-place="action"\] \{([^}]*)\}/.exec(styles)?.[1] ?? "";
    expect(rule).toContain("--dt-stack-column: var(--dt-stack) 1 / -1;");
    expect(rule).toContain("--dt-stack-justify: var(--dt-stack) end;");
    expect(rule).not.toMatch(/grid-row/);
    expect(styles).not.toMatch(
      /\[data-action[^\]]*\][^{]*\{[^}]*--dt-stack-columns/,
    );
    // Without a row menu the box says so: the action is the row's end.
    await cleanup();
    await mount(
      <Table
        columns={[...COLUMNS, ACTION]}
        rowMenu={undefined}
        rowMenuLabel={undefined}
      />,
    );
    expect(box().dataset.action).toBe("");
    expect(document.querySelector('[data-slot="data-table-menu"]')).toBeNull();
  });

  it("its track is the widest button's, before the menu's, and counts in the layout widths", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} />);
    expect(table().style.getPropertyValue("--data-table-columns")).toBe(
      "minmax(max(12rem, 25%), max-content) fit-content(15rem) fit-content(15rem) minmax(10rem, 1fr) max-content 3.5rem",
    );
    // "Revoke": 6 x 0.45 + 1.5 + 2 = 6.2 rem more than without (36.85).
    expect(box().dataset.need).toBe("43.05");
    expect(frame().style.containerName).toBe("dt-s-34 dt-d-44 dt-n-17");
  });

  it("two action columns throw in development", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(
        mount(
          <Table columns={[...COLUMNS, ACTION, { ...ACTION, id: "second" }]} />,
        ),
      ).rejects.toThrow(/at most one/);
    } finally {
      error.mockRestore();
    }
  });

  it("native attributes of the action reach its button", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} />);
    const button = document.querySelector<HTMLElement>(
      '[data-testid="revoke-b"]',
    )!;
    expect(button).toBe(actionButton(bodyRows()[0]!));
    expect(button.getAttribute("aria-describedby")).toBe("own-description");
  });

  it("an action's own aria-label names it instead", async () => {
    await mount(
      <Table
        columns={[
          ...COLUMNS,
          {
            ...ACTION,
            rowAction: (row: Source) => ({
              label: "Revoke",
              "aria-label": `Revoke the invitation for ${row.name}`,
            }),
          },
        ]}
      />,
    );
    const button = actionButton(bodyRows()[0]!)!;
    expect(button.getAttribute("aria-label")).toBe(
      "Revoke the invitation for Billing",
    );
    expect(button.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("a link action is a link with the button's look", async () => {
    await mount(
      <Table
        columns={[
          ...COLUMNS,
          {
            ...ACTION,
            rowAction: (row: Source) => ({
              label: "Open",
              render: <a href={`/open/${row.id}`} />,
            }),
          },
        ]}
      />,
    );
    const link = bodyRows()[0]!.querySelector<HTMLAnchorElement>(
      '[data-slot="data-table-action"] a',
    )!;
    expect(link.getAttribute("href")).toBe("/open/b");
    expect(link.textContent).toBe("Open");
    expect(nameOf(link)).toBe("Open Billing");
  });

  it("loading rows keep the action's cell", async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} loading rows={[]} />);
    for (const row of bodyRows())
      expect(row.querySelector('[data-place="action"]')).not.toBeNull();
  });

  it('works in a table of overflow="scroll"', async () => {
    await mount(<Table columns={[...COLUMNS, ACTION]} overflow="scroll" />);
    expect(actionButton(bodyRows()[0]!)).not.toBeNull();
    expect(document.querySelector('[data-place="action"]')).toBeNull();
    expect(table().style.getPropertyValue("--data-table-columns")).toContain(
      "max-content 3.5rem",
    );
  });
});

describe("DataTable ref (DataTableHandle)", () => {
  it("lists the shown rows' keys in the order shown, and a row's link or action by its key", async () => {
    const handle = createRef<DataTableHandle>();
    const action: DataTableActionColumn<Source> = {
      kind: "action",
      id: "revoke",
      label: "Revoke",
      rowAction: (row) => (row.id === "a" ? null : { label: "Revoke" }),
    };
    await mount(
      <Table
        ref={handle}
        columns={[...COLUMNS, action]}
        defaultSort={{ columnId: "name", direction: "asc" }}
      />,
    );
    // Sorted by name: Analytics (a), Billing (b), Crashes (c).
    expect(handle.current!.rowKeys()).toEqual(["a", "b", "c"]);
    const link = handle.current!.rowControl("b");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/sources/b");
    expect(link?.getAttribute("aria-hidden")).toBeNull();
    expect(handle.current!.rowControl("c", "action")?.textContent).toBe(
      "Revoke",
    );
    // A row without such a control, and a key that is not shown.
    expect(handle.current!.rowControl("a", "action")).toBeNull();
    expect(handle.current!.rowControl("gone")).toBeNull();
  });

  it("has no keys while loading, and no link in rows without a rowLink", async () => {
    const handle = createRef<DataTableHandle>();
    await mount(<Table ref={handle} loading />);
    expect(handle.current!.rowKeys()).toEqual([]);
    await cleanup();
    await mount(<Table ref={handle} rowLink={undefined} />);
    expect(handle.current!.rowKeys()).toEqual(["b", "a", "c"]);
    expect(handle.current!.rowControl("b")).toBeNull();
  });
  it("answers for its own rows only, not for a table nested in a row", async () => {
    const handle = createRef<DataTableHandle>();
    const inner: DataTableColumn<Source>[] = [
      { id: "name", label: "Name", role: "primary", cell: (row) => row.name },
    ];
    await mount(
      <Table
        ref={handle}
        rows={[SOURCES[0]!]}
        rowLink={undefined}
        rowDetail={() => (
          <DataTable<Source>
            label="Nested"
            columns={inner}
            rows={[SOURCES[1]!]}
            rowKey={(row) => row.id}
            rowLink={(row, content) => <a href={`/in/${row.id}`}>{content}</a>}
            empty={null}
          />
        )}
      />,
    );
    expect(handle.current!.rowKeys()).toEqual(["b"]);
    // The nested row's link is not the outer row's.
    expect(handle.current!.rowControl("b")).toBeNull();
    expect(handle.current!.rowControl("a")).toBeNull();
  });
});
