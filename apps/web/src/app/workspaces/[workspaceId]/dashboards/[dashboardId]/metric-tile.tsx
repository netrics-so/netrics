import type { ConnectionStateView } from "@netrics/contracts";

/**
 * A connection as the dashboard page and the TV view pass it to widgets.
 * (The old metric tile that read any metric itself is gone: saved widgets
 * read through the dashboard, #1015.)
 */
export interface TileConnection {
  name: string;
  state: ConnectionStateView;
}
