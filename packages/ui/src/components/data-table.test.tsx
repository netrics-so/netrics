// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle, waitFor } from "../test/dom";

import {
  DataTable,
  DataTableName,
  type DataTableColumn,
  type DataTableProps,
  type SortState,
} from "./data-table";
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
    header: "Name",
    role: "primary",
    priority: "always",
    cell: (row) => row.name,
    sortValue: (row) => row.name,
  },
  {
    id: "status",
    header: "Status",
    role: "status",
    cell: (row) => row.status,
  },
  {
    id: "rows",
    header: "Rows",
    align: "end",
    cell: (row) => (row.rows === null ? "–" : String(row.rows)),
    sortValue: (row) => row.rows,
  },
  {
    id: "project",
    header: "Project",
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

  it("renders 500 rows", async () => {
    const many: Source[] = Array.from({ length: 500 }, (_, index) => ({
      id: String(index),
      name: `Source ${index}`,
      status: "Healthy",
      rows: index,
      project: "Core",
    }));
    const start = performance.now();
    await mount(<Table rows={many} />);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(bodyRows()).toHaveLength(500);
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
    // The cell takes no width from its text from 720 px (on phones the
    // row grid sizes it): exactly this token.
    expect(td.className.split(/\s+/)).toContain("phone:max-w-0");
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

  it("low priority columns carry the narrow-hidden class, normal ones the phone-hidden class", async () => {
    await mount(<Table />);
    const cells = (index: number) => [
      header(COLUMNS[index]!.header),
      ...bodyRows().map((row) => row.cells[index]!),
    ];
    for (const cell of cells(3))
      expect(cell.className).toMatch(/\bmax-narrow:hidden\b/);
    for (const cell of cells(2))
      expect(cell.className).toMatch(/\bmax-phone:hidden\b/);
    // Primary: every width; status: beside it on phones.
    for (const cell of [...cells(0), ...cells(1)])
      expect(cell.className).not.toMatch(/\bmax-(phone|narrow):hidden\b/);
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
    expect(detail.className).toMatch(/\bphone:hidden\b/);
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

  it("holds the header at the top of the box that scrolls", async () => {
    await mount(<Table overflow="scroll" />);
    for (const th of document.querySelectorAll('[role="columnheader"]'))
      expect(classes(th)).toEqual(
        expect.arrayContaining(["sticky", "top-0", "bg-subtle"]),
      );
  });

  it("keeps the table form and every column at every width", async () => {
    await mount(<Table overflow="scroll" phoneDetail={(row) => row.project} />);
    expect(table().className).not.toMatch(/max-phone:block/);
    for (const row of document.querySelectorAll("tr"))
      expect(row.className).not.toMatch(/max-phone:grid/);
    for (const cell of document.querySelectorAll("td, th"))
      expect(cell.className).not.toMatch(
        /max-(phone|narrow):(hidden|sr-only)|\bphone:/,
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
    expect(classes(cut.closest("td")!)).toEqual(
      expect.arrayContaining(["max-w-0", "min-w-40"]),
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
      expect(row.className).not.toMatch(/max-phone:grid/);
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
