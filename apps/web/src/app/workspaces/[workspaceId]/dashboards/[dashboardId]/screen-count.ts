import { listDevices } from "@/lib/api";

/**
 * How many screens show the dashboard, as the Dashboards list counts them
 * (screens not revoked), for the page's chip and Delete's question. The
 * page asks only for a role with `devices:view`. The count is an extra:
 * when the screens cannot be read it is unknown (null) and the page still
 * renders, without the chip.
 */
export async function readScreenCount(
  forwarded: Headers,
  workspaceId: string,
  dashboardId: string,
): Promise<number | null> {
  try {
    const { devices } = await listDevices(forwarded, workspaceId);
    return devices.filter(
      (device) =>
        device.revokedAt === null && device.dashboardId === dashboardId,
    ).length;
  } catch {
    return null;
  }
}
