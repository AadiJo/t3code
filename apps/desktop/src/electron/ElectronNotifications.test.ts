/* oxlint-disable t3code/no-mock-soup-in-tests -- fork notification-inbox tests predate this rule; rewriting them without mocks is separate work */
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vite-plus/test";
import type * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  DesktopNotification as DesktopNotificationSchema,
  type DesktopNotificationThread,
} from "@t3tools/contracts/desktopNotifications";
import {
  type ClientSettings,
  DEFAULT_CLIENT_SETTINGS,
  type NotificationMode,
} from "@t3tools/contracts/settings";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { DesktopEnvironment } from "../app/DesktopEnvironment.ts";
import {
  DesktopIpc,
  type DesktopIpcMethod,
  type DesktopIpcInvokeEvent,
} from "../ipc/DesktopIpc.ts";
import * as Channels from "../ipc/channels.ts";
import { emptyNotificationState, NotificationState } from "../notifications/model.ts";
import { ElectronWindow } from "./ElectronWindow.ts";
import { installElectronNotifications } from "./ElectronNotifications.ts";
import * as DesktopClientSettings from "../settings/DesktopClientSettings.ts";

const runtime = vi.hoisted(() => ({
  focused: false,
  badge: vi.fn(),
  remove: vi.fn(),
  show: vi.fn(),
  sent: vi.fn(),
  close: vi.fn(),
  activate: null as ((details: { arguments: string }) => void) | null,
  created: [] as Array<{ id: string; silent?: boolean; toastXml?: string }>,
}));
vi.mock("electron", () => ({
  app: { setBadgeCount: runtime.badge },
  BrowserWindow: { getAllWindows: () => [{ isFocused: () => runtime.focused }] },
  Notification: class {
    static isSupported() {
      return true;
    }
    static getHistory() {
      return Promise.resolve([]);
    }
    static remove = runtime.remove;
    static handleActivation(callback: (details: { arguments: string }) => void) {
      runtime.activate = callback;
    }
    id: string;
    constructor(options: { id: string; silent?: boolean; toastXml?: string }) {
      this.id = options.id;
      runtime.created.push(options);
    }
    on() {
      return this;
    }
    show() {
      runtime.show(this.id);
    }
    close() {
      runtime.close(this.id);
    }
  },
}));

const encodeState = Schema.encodeSync(Schema.fromJsonString(NotificationState));
const decodeState = Schema.decodeUnknownSync(Schema.fromJsonString(NotificationState));
const decodeItems = Schema.decodeUnknownSync(Schema.Array(DesktopNotificationSchema));

function harness(
  platform: NodeJS.Platform = "darwin",
  savedSettings: Option.Option<ClientSettings> = Option.none(),
) {
  runtime.focused = false;
  runtime.created = [];
  runtime.activate = null;
  vi.clearAllMocks();
  const files = new Map<string, string>();
  const methods = new Map<
    string,
    (value: unknown, event: DesktopIpcInvokeEvent) => Effect.Effect<unknown>
  >();
  const main = {
    webContents: { id: 7, isDestroyed: () => false, isLoading: () => false, send: runtime.sent },
    isMinimized: () => false,
    show: () => {},
    focus: () => {},
  } as unknown as Electron.BrowserWindow;
  const fs = FileSystem.makeNoop({
    readFileString: (file) =>
      Effect.succeed(files.get(file) ?? encodeState(emptyNotificationState())),
    writeFileString: (file, value) =>
      Effect.sync(() => {
        files.set(file, value);
      }),
    rename: (from, to) =>
      Effect.sync(() => {
        files.set(to, files.get(from)!);
        files.delete(from);
      }),
    makeDirectory: () => Effect.void,
  });
  const install = installElectronNotifications().pipe(
    Effect.provideService(FileSystem.FileSystem, fs),
    Effect.provide(Path.layer),
    Effect.provideService(HostProcess.Platform, platform),
    Effect.provide(DesktopClientSettings.layerTest(savedSettings)),
    Effect.provideService(DesktopEnvironment, {
      clientSettingsPath: "/test/client-settings.json",
    } as DesktopEnvironment["Service"]),
    Effect.provideService(ElectronWindow, {
      currentMainOrFirst: Effect.succeedSome(main),
    } as ElectronWindow["Service"]),
    Effect.provideService(DesktopIpc, {
      handle: <E, R>(method: DesktopIpcMethod<E, R>) =>
        Effect.gen(function* () {
          const context = yield* Effect.context<R>();
          methods.set(method.channel, (value, event) =>
            method.handler(value, event).pipe(Effect.provide(context), Effect.orDie),
          );
        }),
      handleSync: () => Effect.void,
    }),
  );
  const invoke = (channel: string, value?: unknown, sender = 7) =>
    methods.get(channel)!(value, { sender: { id: sender } });
  const thread: DesktopNotificationThread = {
    environmentId: EnvironmentId.make("local"),
    threadId: ThreadId.make("thread"),
    threadTitle: "Test",
    projectTitle: "Project",
    environmentTitle: "Local",
    turnId: "turn",
    turnState: "running",
    completedAt: null,
    result: null,
    quiet: false,
    approval: false,
    input: false,
    archived: false,
    settled: false,
    snoozed: false,
    backgroundWorking: false,
    readState: "unknown",
    onScreen: false,
  };
  return {
    files,
    install: () => install,
    invoke,
    sync: (
      patch: Partial<DesktopNotificationThread> = {},
      notificationMode: NotificationMode = "notifications",
      appIconBadge = true,
      onlyWhenNeeded = false,
    ) =>
      invoke(Channels.SYNC_NOTIFICATIONS_CHANNEL, {
        notificationMode,
        appIconBadge,
        onlyWhenNeeded,
        environmentIds: [thread.environmentId],
        threads: [{ ...thread, ...patch }],
      }),
  };
}

describe("native desktop notification delivery", () => {
  it.effect(
    "keeps focused completions unread without popups and alerts for background completions",
    () =>
      Effect.gen(function* () {
        for (const focused of [true, false]) {
          const h = harness();
          yield* h.install();
          yield* h.sync();
          runtime.focused = focused;
          yield* h.sync({ turnState: "completed", completedAt: "2026-09-11T20:00:00.000Z" });
          expect(runtime.show).toHaveBeenCalledTimes(focused ? 0 : 1);
          const items = decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL));
          expect(items).toHaveLength(1);
          expect(items[0]).toMatchObject({ kind: "completed", read: false, resolved: false });
          expect(runtime.badge).toHaveBeenLastCalledWith(1);
          runtime.focused = !focused;
          yield* h.sync({ turnState: "completed", completedAt: "2026-09-11T20:00:00.000Z" });
          expect(runtime.show).toHaveBeenCalledTimes(focused ? 0 : 1);
        }
      }),
  );
  it.effect("keeps focused events in the inbox and uses native alerts while unfocused", () =>
    Effect.gen(function* () {
      const h = harness();
      yield* h.install();
      yield* h.sync();
      runtime.focused = true;
      yield* h.sync({ approval: true });
      expect(runtime.show).not.toHaveBeenCalled();
      expect(decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL))).toHaveLength(1);
      runtime.focused = false;
      runtime.sent.mockClear();
      yield* h.sync({ input: true });
      expect(runtime.show).toHaveBeenCalledOnce();
      expect(runtime.created[0]?.silent).toBe(true);
      expect(runtime.badge).toHaveBeenLastCalledWith(1);
    }),
  );
  it.effect("stores events without alerts when the selected mode excludes notifications", () =>
    Effect.gen(function* () {
      for (const mode of ["off", "sound"] as const) {
        const h = harness();
        yield* h.install();
        yield* h.sync({}, mode);
        yield* h.sync({ approval: true }, mode);
        expect(runtime.show).not.toHaveBeenCalled();
        expect(decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL))).toHaveLength(1);
      }
    }),
  );
  it.effect("keeps the Dock count at zero while the app icon badge is off", () =>
    Effect.gen(function* () {
      // Saved off: launch must not show the persisted unread count.
      const h = harness(
        "darwin",
        Option.some({ ...DEFAULT_CLIENT_SETTINGS, appIconBadgeEnabled: false }),
      );
      yield* h.install();
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
      yield* h.sync({}, "notifications", false);
      yield* h.sync({ approval: true }, "notifications", false);
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
      yield* h.sync({ approval: true }, "notifications", true);
      expect(runtime.badge).toHaveBeenLastCalledWith(1);
      yield* h.sync({ approval: true }, "notifications", false);
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
    }),
  );
  it.effect("keeps quiet completions read and still counts what needs the user", () =>
    Effect.gen(function* () {
      const h = harness();
      yield* h.install();
      const sync = (patch: Partial<DesktopNotificationThread>, onlyWhenNeeded = true) =>
        h.sync(patch, "notifications", true, onlyWhenNeeded);
      const completed = {
        turnState: "completed",
        completedAt: "2026-09-11T20:00:00.000Z",
      } as const;
      yield* sync({});
      yield* sync(completed);
      expect(runtime.show).not.toHaveBeenCalled();
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
      expect(decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL))).toMatchObject([
        { kind: "completed", read: true },
      ]);
      yield* sync(completed, false);
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
      for (const patch of [{ approval: true }, { input: true }, { turnState: "error" as const }]) {
        yield* sync({ turnId: "turn-2" });
        runtime.show.mockClear();
        yield* sync({ turnId: "turn-2", ...patch });
        expect(runtime.show).toHaveBeenCalledOnce();
        expect(runtime.badge).toHaveBeenLastCalledWith(1);
      }
    }),
  );
  it.effect("keeps a Quiet thread's finished turns silent even when every finish alerts", () =>
    Effect.gen(function* () {
      const h = harness();
      yield* h.install();
      const completed = {
        quiet: true,
        turnState: "completed",
        completedAt: "2026-09-11T20:00:00.000Z",
      } as const;
      yield* h.sync();
      yield* h.sync(completed);
      expect(runtime.show).not.toHaveBeenCalled();
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
      expect(decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL))).toMatchObject([
        { kind: "completed", read: true },
      ]);
      yield* h.sync({ ...completed, input: true });
      expect(runtime.show).toHaveBeenCalledOnce();
      expect(runtime.badge).toHaveBeenLastCalledWith(1);
    }),
  );
  it.effect("shows one banner for a flagged result and counts it on the Dock", () =>
    Effect.gen(function* () {
      const completed = {
        turnState: "completed",
        completedAt: "2026-09-11T20:00:00.000Z",
      } as const;
      const result = { runId: RunId.make("turn"), summary: "Drift is down 94%" };
      for (const onlyWhenNeeded of [true, false]) {
        const h = harness("win32");
        yield* h.install();
        const sync = (patch: Partial<DesktopNotificationThread>) =>
          h.sync(patch, "notifications", true, onlyWhenNeeded);
        yield* sync({});
        yield* sync(completed);
        expect(runtime.show).toHaveBeenCalledTimes(onlyWhenNeeded ? 0 : 1);
        yield* sync({ ...completed, result });
        yield* sync({ ...completed, result });
        expect(runtime.show).toHaveBeenCalledOnce();
        if (onlyWhenNeeded) expect(runtime.created[0]?.toastXml).toContain(result.summary);
      }
      // A thread set to always alert sends its own title as the summary.
      const always = harness("win32");
      yield* always.install();
      yield* always.sync({}, "notifications", true, true);
      yield* always.sync(
        { ...completed, result: { ...result, summary: "Test" } },
        "notifications",
        true,
        true,
      );
      expect(runtime.created[0]?.toastXml).toContain(
        "<text>Turn completed</text><text>Test</text><text>Project · Local</text>",
      );
      const h = harness();
      yield* h.install();
      yield* h.sync({}, "notifications", true, true);
      yield* h.sync({ ...completed, result }, "notifications", true, true);
      expect(runtime.badge).toHaveBeenLastCalledWith(1);
      yield* h.sync({ ...completed, readState: "seen" }, "notifications", true, true);
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
    }),
  );
  it.effect("persists reads, removes native entries, and prevents replay after restart", () =>
    Effect.gen(function* () {
      const h = harness();
      yield* h.install();
      yield* h.sync();
      yield* h.sync({ approval: true });
      const items = decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL));
      yield* h.invoke(Channels.UPDATE_NOTIFICATIONS_CHANNEL, { type: "read", ids: [items[0]!.id] });
      expect(runtime.remove).toHaveBeenCalledWith([items[0]!.id]);
      expect(runtime.badge).toHaveBeenLastCalledWith(0);
      yield* h.install();
      runtime.show.mockClear();
      yield* h.sync({ approval: true });
      expect(runtime.show).not.toHaveBeenCalled();
      const restored = decodeState(h.files.get("/test/notifications.json"));
      expect(restored.items[0]?.read).toBe(true);
    }),
  );
  it.effect("rejects notification changes from unrelated web contents", () =>
    Effect.gen(function* () {
      const h = harness();
      yield* h.install();
      yield* h.sync();
      yield* h.sync({ input: true });
      yield* h.invoke(
        Channels.UPDATE_NOTIFICATIONS_CHANNEL,
        { type: "read", ids: ["t3-work-1"] },
        99,
      );
      expect(runtime.badge).toHaveBeenLastCalledWith(1);
      expect(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL, undefined, 99)).toEqual([]);
    }),
  );
  it.effect("uses Windows toasts that open and close through the inbox", () =>
    Effect.gen(function* () {
      const h = harness("win32");
      yield* h.install();
      yield* h.sync({ threadTitle: 'Fix <b> & "quotes"' });
      yield* h.sync({ threadTitle: 'Fix <b> & "quotes"', input: true });
      const [item] = decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL));
      expect(runtime.created[0]?.toastXml).toContain(`launch="${item!.id}"`);
      expect(runtime.created[0]?.toastXml).toContain("Fix &lt;b&gt; &amp; &quot;quotes&quot;");
      // The renderer draws the Windows taskbar count; the Dock API is macOS only.
      expect(runtime.badge).not.toHaveBeenCalled();
      expect(runtime.remove).not.toHaveBeenCalled();

      runtime.activate!({ arguments: item!.id });
      // The open holds the inbox lock, so this read waits for it to finish.
      const [read] = decodeItems(yield* h.invoke(Channels.GET_NOTIFICATIONS_CHANNEL));
      expect(read?.read).toBe(true);
      expect(runtime.close).toHaveBeenCalledOnce();
      expect(runtime.sent).toHaveBeenCalledWith(
        Channels.NOTIFICATION_OPEN_CHANNEL,
        expect.objectContaining({ id: item!.id }),
      );
    }),
  );
});
