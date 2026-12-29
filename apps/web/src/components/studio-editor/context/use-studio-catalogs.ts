"use client";

import type { Device, Goal } from "@netrics/contracts";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import {
  fetchCurrencyConversion,
  fetchDevices,
  fetchGoals,
  fetchProjects,
} from "@/lib/api";
import { useT } from "@/lib/i18n/client";

import type { StudioCurrency } from "../shared/studio-types";
import type { ListState } from "../shared/use-option-list";

/**
 * A list the Studio can work without (spec "States", "The page's reads"):
 * the server read it with `.catch(() => null)`. `value` null with a
 * `loadError`: the read failed, and the control that needs it says so with
 * "Try again", which reads it again in the browser (`retry`). `value` null
 * without one: the role may not read it (devices without
 * `devices:manage`).
 */
export type StudioCatalog<T> = {
  value: T | null;
  loadError: string | null;
  retry(): void;
  /**
   * A read in the browser (`retry`, or a reload) is running: its
   * "Try again" says so. Absent where the list is never read again here.
   */
  reading?: boolean;
};

/** A degradable list as an option list's state, for its control's words. */
export function catalogList(catalog: StudioCatalog<unknown>): ListState {
  return {
    status: catalog.loadError === null ? "ready" : "failed",
    retry: catalog.retry,
  };
}

/** A project as the Studio's pickers and the Project field use it. */
export type StudioProject = {
  id: string;
  name: string;
  archivedAt: string | null;
};

/** The degradable lists, as the page read them (null: the read failed). */
export type StudioDegradableInitial = {
  projects: StudioProject[] | null;
  /** Null also without `devices:manage` (never read then). */
  devices: Device[] | null;
  /** Null when the conversion options could not be read. */
  convertible: string[] | null;
  goals: Goal[] | null;
};

export type StudioDegradableCatalogs = {
  projects: StudioCatalog<StudioProject[]>;
  devices: StudioCatalog<Device[]>;
  currency: StudioCatalog<StudioCurrency>;
  goals: StudioCatalog<Goal[]>;
};

/** The lists of `studio.lists` these are. */
type FailedKey = "projects" | "screens" | "conversions" | "goals";

/**
 * One degradable list: its value, whether its last read failed, and a
 * retry that reads it again in the browser (one read at a time; an answer
 * after unmount is dropped). `setValue` lets the editor change the list it
 * holds (a goal created), as the lists did before; `reload` reads it again
 * after a change made elsewhere (screens assigned), once more if a read
 * was already running.
 */
function useCatalog<T>(
  initial: T | null,
  read: () => Promise<T>,
  readable: boolean,
  message: string,
): StudioCatalog<T> & {
  setValue: Dispatch<SetStateAction<T | null>>;
  reload(): void;
} {
  const [value, setValue] = useState<T | null>(initial);
  const [failed, setFailed] = useState(readable && initial === null);
  const reading = useRef(false);
  // The same, for the view: a retry's reading state.
  const [busy, setBusy] = useState(false);
  /** The list changed on the server while a read ran: read once more. */
  const again = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const start = useCallback(() => {
    reading.current = true;
    again.current = false;
    setBusy(true);
    const done = () => {
      reading.current = false;
      if (again.current && mounted.current) start();
      else if (mounted.current) setBusy(false);
    };
    read().then(
      (next) => {
        if (mounted.current) {
          setValue(next);
          setFailed(false);
        }
        done();
      },
      () => {
        if (mounted.current) setFailed(true);
        done();
      },
    );
  }, [read]);
  const retry = useCallback(() => {
    if (!readable || reading.current) return;
    start();
  }, [readable, start]);
  // After a change elsewhere (screens assigned): a read that started
  // before it may miss it, so one more follows it.
  const reload = useCallback(() => {
    if (!readable) return;
    if (reading.current) again.current = true;
    else start();
  }, [readable, start]);
  return useMemo(
    () => ({
      value,
      loadError: failed ? message : null,
      retry,
      reading: busy,
      setValue,
      reload,
    }),
    [value, failed, message, retry, busy, reload],
  );
}

/**
 * The Studio's degradable lists (spec "States"): projects, devices,
 * currency conversion and goals, each with its load error and retry.
 * `displayCurrency` is the workspace's (an essential read); only the
 * convertible currencies can fail.
 */
export function useStudioCatalogs({
  workspaceId,
  initial,
  canManageDevices,
  displayCurrency,
}: {
  workspaceId: string;
  initial: StudioDegradableInitial;
  canManageDevices: boolean;
  displayCurrency: string | null;
}): StudioDegradableCatalogs & {
  /** Reads the devices again (Show on screens saved). */
  reloadDevices(): void;
  setGoals: Dispatch<SetStateAction<Goal[] | null>>;
} {
  const t = useT("studio.lists");
  const failed = (key: FailedKey) => t(`${key}.failed`);
  const readProjects = useCallback(
    () =>
      fetchProjects(workspaceId).then(({ projects }) =>
        projects.map(({ id, name, archivedAt }) => ({ id, name, archivedAt })),
      ),
    [workspaceId],
  );
  const readDevices = useCallback(
    () => fetchDevices(workspaceId).then(({ devices }) => devices),
    [workspaceId],
  );
  const readConvertible = useCallback(
    () =>
      fetchCurrencyConversion(workspaceId).then((conversion) =>
        conversion.enabled ? conversion.currencies : [],
      ),
    [workspaceId],
  );
  const readGoals = useCallback(
    () => fetchGoals(workspaceId).then(({ goals }) => goals),
    [workspaceId],
  );
  const projects = useCatalog(
    initial.projects,
    readProjects,
    true,
    failed("projects"),
  );
  const devices = useCatalog(
    initial.devices,
    readDevices,
    canManageDevices,
    failed("screens"),
  );
  const convertible = useCatalog(
    initial.convertible,
    readConvertible,
    true,
    failed("conversions"),
  );
  const goals = useCatalog(initial.goals, readGoals, true, failed("goals"));
  const currency = useMemo(
    (): StudioCatalog<StudioCurrency> => ({
      value:
        convertible.value === null
          ? null
          : { displayCurrency, convertible: convertible.value },
      loadError: convertible.loadError,
      retry: convertible.retry,
      reading: convertible.reading,
    }),
    [convertible, displayCurrency],
  );
  const reloadDevices = devices.reload;
  const setGoals = goals.setValue;
  // One object while nothing in it changes (the Studio's context holds it).
  return useMemo(
    () => ({ projects, devices, currency, goals, reloadDevices, setGoals }),
    [projects, devices, currency, goals, reloadDevices, setGoals],
  );
}
