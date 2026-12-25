// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ResourceIconSource, WorkspaceImage } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import type { StudioAction, StudioDocument } from "@/lib/studio-document";
import { PendingEditsContext, pendingEdits } from "@/lib/studio-pending";

import { answerDialog, deferred, renderHook } from "../test-hook";
import {
  uploadProblem,
  useAppIcon,
  useImageDelete,
  useImageUpload,
  useStudioImages,
} from "./use-image-upload";

// Images in the Studio (#226, #1022, #1035; web UI redesign, stage 5,
// Task 3): uploads checked first and dropped when their target changed,
// deleting with the server's refusal for an image in use, and app icons
// joining the editor's images.

const api = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  deleteImage: vi.fn(),
  listResourceIcons: vi.fn(),
  fetchResourceIcon: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WS = ID(99);

const image = (n: number, name: string): WorkspaceImage =>
  ({
    id: ID(n),
    name,
    contentType: "image/png",
    width: 64,
    height: 64,
    bytes: 100,
    createdAt: "2026-10-01T00:00:00.000Z",
  }) as WorkspaceImage;
const LOGO = image(50, "Logo");
const PHOTO = image(51, "Photo");
const ICON = image(52, "Wurfel");
const source: ResourceIconSource = {
  connectionId: ID(9),
  connectionName: "App Store",
  resourceId: "app-1",
  name: "Wurfel",
} as ResourceIconSource;

const draft = {
  name: "Overview",
  settings: { logoImageId: LOGO.id },
  slides: [],
} as unknown as StudioDocument;

const file = (type: string) =>
  ({ name: "upload.png", type, size: 1000 }) as unknown as File;

let hook: { unmount(): Promise<void> } | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  api.listResourceIcons.mockResolvedValue({ resources: [] });
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

describe("uploads", () => {
  it("checks uploads before sending them", () => {
    expect(uploadProblem({ type: "image/svg+xml", size: 10 }, "en")).toMatch(
      /PNG, JPEG or WebP/,
    );
    expect(uploadProblem({ type: "image/png", size: 2_000_000 }, "en")).toMatch(
      /1 MiB/,
    );
    expect(uploadProblem({ type: "image/webp", size: 1000 }, "en")).toBeNull();
  });

  it("an upload whose target changed is dropped, and holds Save only while it may still be chosen (#1022, #1035)", async () => {
    const pending = pendingEdits();
    const chosen: Array<string | null> = [];
    const answer = deferred<string | null>();
    const upload = vi.fn(() => answer.promise);
    const props = (target: string) => ({
      target,
      onChange: (id: string | null) => chosen.push(id),
      onUpload: upload,
    });
    const view = await renderHook(useImageUpload, props(ID(21)), {
      wrap: (node) => (
        <PendingEditsContext.Provider value={pending}>
          {node}
        </PendingEditsContext.Provider>
      ),
    });
    hook = view;
    await view.run(() => view.current().onFile(file("image/png")));
    expect(view.current().uploading).toBe(true);
    expect(pending.count).toBe(1);
    // Another widget shown in the picker: the upload no longer counts.
    await view.rerender(props(ID(22)));
    expect(pending.count).toBe(0);
    await view.run(() => answer.resolve(PHOTO.id));
    expect(chosen).toEqual([]);
    expect(view.current().uploading).toBe(false);
  });

  it("an upload started on slide A, then B, then A again is not applied (#1035)", async () => {
    const pending = pendingEdits();
    const chosen: Array<string | null> = [];
    const answer = deferred<string | null>();
    const props = (target: string) => ({
      target,
      onChange: (id: string | null) => chosen.push(id),
      onUpload: () => answer.promise,
    });
    const view = await renderHook(useImageUpload, props(ID(31)), {
      wrap: (node) => (
        <PendingEditsContext.Provider value={pending}>
          {node}
        </PendingEditsContext.Provider>
      ),
    });
    hook = view;
    await view.run(() => view.current().onFile(file("image/png")));
    expect(pending.count).toBe(1);
    await view.rerender(props(ID(32)));
    await view.rerender(props(ID(31)));
    // Slide A again: the upload belongs to the showing it was started in.
    expect(pending.count).toBe(0);
    await view.run(() => answer.resolve(PHOTO.id));
    expect(chosen).toEqual([]);
  });

  it("an upload for the target still shown is chosen", async () => {
    const chosen: Array<string | null> = [];
    const view = await renderHook(useImageUpload, {
      target: ID(21),
      onChange: (id: string | null) => chosen.push(id),
      onUpload: () => Promise.resolve(PHOTO.id),
    });
    hook = view;
    await view.run(() => view.current().onFile(file("image/png")));
    expect(chosen).toEqual([PHOTO.id]);
  });

  it("a file it refuses is never sent", async () => {
    const upload = vi.fn(() => Promise.resolve(PHOTO.id));
    const view = await renderHook(useImageUpload, {
      target: ID(21),
      onChange: () => undefined,
      onUpload: upload,
    });
    hook = view;
    await view.run(() => view.current().onFile(file("image/svg+xml")));
    expect(upload).not.toHaveBeenCalled();
    expect(view.current().problem).toBe("Choose a PNG, JPEG or WebP image.");
  });
});

describe("the editor's images", () => {
  const actions: StudioAction[] = [];
  const errors: Array<string | null> = [];
  const input = () => ({
    workspaceId: WS,
    initialImages: [LOGO, PHOTO],
    draft,
    dispatch: (action: StudioAction) => actions.push(action),
    setError: (message: string | null) => errors.push(message),
  });
  beforeEach(() => {
    actions.length = 0;
    errors.length = 0;
  });

  it("an upload joins the images first and is announced; a failure is told", async () => {
    const view = await renderHook(useStudioImages, input());
    hook = view;
    const NEW = image(53, "New");
    api.uploadImage.mockResolvedValue({ image: NEW });
    let id: string | null = null;
    await view.run(async () => {
      id = await view.current().onUploadImage(file("image/png"));
    });
    expect(id).toBe(NEW.id);
    expect(view.current().images.map((entry) => entry.id)).toEqual([
      NEW.id,
      LOGO.id,
      PHOTO.id,
    ]);
    expect(actions).toContainEqual(
      expect.objectContaining({ text: "Image “New” uploaded." }),
    );
    api.uploadImage.mockRejectedValue(new ApiError(413, "image_too_large"));
    await view.run(async () => {
      id = await view.current().onUploadImage(file("image/png"));
    });
    expect(id).toBeNull();
    expect(errors).toHaveLength(1);
  });

  // The library's own refusal (no Delete for an image the draft uses) is
  // the view's: "never offers to delete an image the draft uses" in
  // widget-panel.test.tsx pins it until Task 13 rebuilds the library.
  it("delete is refused while in use: the draft's images are known as in use, and the server's refusal for one a saved dashboard uses is told, naming it (#1035)", async () => {
    const view = await renderHook(useStudioImages, input());
    hook = view;
    // The draft's logo: not offered for deletion.
    expect([...view.current().imagesInUse]).toEqual([LOGO.id]);
    // A saved dashboard elsewhere: the server refuses, naming it.
    api.deleteImage.mockRejectedValue(
      new ApiError(409, "image_in_use", {
        dashboards: [{ name: "Lobby" }],
      } as never),
    );
    let problem: string | null = null;
    await view.run(async () => {
      problem = await view.current().onDeleteImage(PHOTO.id);
    });
    expect(problem).toContain("Lobby");
    expect(view.current().images.map((entry) => entry.id)).toEqual([
      LOGO.id,
      PHOTO.id,
    ]);
    // Not in use: gone, and announced.
    api.deleteImage.mockResolvedValue(undefined);
    await view.run(async () => {
      problem = await view.current().onDeleteImage(PHOTO.id);
    });
    expect(problem).toBeNull();
    expect(view.current().images.map((entry) => entry.id)).toEqual([LOGO.id]);
    expect(actions).toContainEqual(
      expect.objectContaining({ text: "Image deleted." }),
    );
  });

  it("the library asks before deleting and shows why one was refused", async () => {
    const onDelete = vi.fn(() =>
      Promise.resolve("Dashboards still use this image."),
    );
    const view = await renderHook(useImageDelete, onDelete, {
      show: (result) => result.confirmation.dialog,
    });
    hook = view;
    await view.run(() => view.current().remove(PHOTO.id, "Photo"));
    expect(onDelete).not.toHaveBeenCalled();
    await answerDialog("Cancel");
    expect(onDelete).not.toHaveBeenCalled();
    await view.run(() => view.current().remove(PHOTO.id, "Photo"));
    await answerDialog("Delete");
    expect(onDelete).toHaveBeenCalledWith(PHOTO.id);
    expect(view.current().problem).toBe("Dashboards still use this image.");
    expect(view.current().busy).toBeNull();
  });

  it("an app icon joins the images (#226, #1035)", async () => {
    api.listResourceIcons.mockResolvedValue({ resources: [source] });
    api.fetchResourceIcon.mockResolvedValue({ image: ICON });
    const chosen: string[] = [];
    const view = await renderHook(
      () => ({
        studio: useStudioImages(input()),
        icon: useAppIcon({
          onChange: (id) => chosen.push(id),
          liveness: () => () => true,
        }),
      }),
      undefined,
    );
    hook = view;
    await view.flush();
    // The studio offers the apps whose icon the server can fetch.
    expect(view.current().icon.icons.sources).toEqual([source]);
    await view.run(() => view.current().icon.applyIcon(source));
    expect(api.fetchResourceIcon).toHaveBeenCalledWith(
      WS,
      source.connectionId,
      source.resourceId,
    );
    expect(chosen).toEqual([ICON.id]);
    expect(view.current().studio.images.map((entry) => entry.id)).toEqual([
      ICON.id,
      LOGO.id,
      PHOTO.id,
    ]);
    expect(actions).toContainEqual(
      expect.objectContaining({ text: "App icon “Wurfel” added." }),
    );
  });

  it("an app icon whose picker moved on is not chosen (#1022)", async () => {
    api.listResourceIcons.mockResolvedValue({ resources: [source] });
    const answer = deferred<{ image: WorkspaceImage }>();
    api.fetchResourceIcon.mockReturnValue(answer.promise);
    let live = true;
    const chosen: string[] = [];
    const view = await renderHook(
      () => ({
        studio: useStudioImages(input()),
        icon: useAppIcon({
          onChange: (id) => chosen.push(id),
          liveness: () => () => live,
        }),
      }),
      undefined,
    );
    hook = view;
    await view.flush();
    await view.run(() => view.current().icon.applyIcon(source));
    expect(view.current().icon.busy).toBe(true);
    live = false;
    await view.run(() => answer.resolve({ image: ICON }));
    expect(chosen).toEqual([]);
    expect(view.current().icon.busy).toBe(false);
  });
});
