/**
 * A block of cells as spreadsheets put it on the clipboard (text/plain):
 * rows split by line breaks, cells by tabs. A cell that holds a tab, a
 * line break or a quote comes quoted ("a""b" is a"b); a cell that only
 * starts with a quote and does not close it is taken as written. The
 * line break after the last row is not a row. Ragged rows stay ragged:
 * the caller fills what each row holds.
 */
export function parseClipboardBlock(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let index = 0;
  while (index <= input.length) {
    let value = "";
    if (input[index] === '"') {
      // A quoted cell: up to the quote followed by a tab, a line break or
      // the end; else it is plain text that starts with a quote.
      let end = index + 1;
      let quoted = "";
      let closed = false;
      while (end < input.length) {
        const char = input[end]!;
        if (char === '"' && input[end + 1] === '"') {
          quoted += '"';
          end += 2;
        } else if (char === '"') {
          const after = input[end + 1];
          if (after === undefined || after === "\t" || after === "\n") {
            closed = true;
            end += 1;
          }
          break;
        } else {
          quoted += char;
          end += 1;
        }
      }
      if (closed) {
        value = quoted;
        index = end;
      }
    }
    if (value === "" || input[index] === '"') {
      const stop = nextStop(input, index);
      value = input.slice(index, stop);
      index = stop;
    }
    row.push(value);
    const separator = input[index];
    index += 1;
    if (separator === "\t") continue;
    // A line break or the end closes the row.
    rows.push(row);
    row = [];
    if (separator === undefined) break;
  }
  // The line break after the last row (and an empty clipboard).
  while (
    rows.length > 0 &&
    rows.at(-1)!.length === 1 &&
    rows.at(-1)![0] === "" &&
    (rows.length > 1 || text === "")
  )
    rows.pop();
  return rows.length ? rows : [[""]];
}

function nextStop(input: string, from: number): number {
  for (let at = from; at < input.length; at++)
    if (input[at] === "\t" || input[at] === "\n") return at;
  return input.length;
}

/** Whether pasted text is more than one cell (a tab or a line break inside). */
export function isClipboardBlock(text: string): boolean {
  return /[\t\n\r]/.test(text.replace(/(\r?\n)+$/, ""));
}
