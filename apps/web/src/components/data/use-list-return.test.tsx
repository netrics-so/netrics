// @vitest-environment jsdom
import { act, createRef, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import {
  DataTable,
  type DataTableHandle,
} from "@netrics/ui/components/data-table";

import { neighbours } from "./use-list-return";

/*
 * The row neighbours are read from the list's own table through its
 * handle (DataTableHandle), never from the table's markup: the rows of
 * another table on the page never count.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

type Row = { id: string };

function Table({
  ids,
  handle,
}: {
  ids: string[];
  handle?: Ref<DataTableHandle>;
}) {
  return (
    <DataTable<Row>
      ref={handle}
      label="Items"
      columns={[
        { id: "name", label: "Name", role: "primary", cell: (row) => row.id },
      ]}
      rows={ids.map((id) => ({ id }))}
      rowKey={(row) => row.id}
      rowLink={(row, content) => <a href={`#${row.id}`}>{content}</a>}
      empty={null}
    />
  );
}

function mount(list: string[], other: string[]) {
  const handle = createRef<DataTableHandle>();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <>
        <Table ids={list} handle={handle} />
        <Table ids={other} />
      </>,
    ),
  );
  return handle;
}

describe("neighbours", () => {
  it("reads the rows of the list's own table, through its handle", () => {
    const handle = mount(["a", "b", "c"], ["x", "y"]);
    expect(neighbours(handle.current, "b")).toEqual({
      rowId: "b",
      next: "c",
      previous: "a",
    });
    expect(neighbours(handle.current, "c")).toEqual({
      rowId: "c",
      next: null,
      previous: "b",
    });
    expect(neighbours(handle.current, "x")).toEqual({
      rowId: "x",
      next: null,
      previous: null,
    });
  });

  it("knows no neighbours without a table", () => {
    expect(neighbours(null, "a")).toEqual({
      rowId: "a",
      next: null,
      previous: null,
    });
  });
});
