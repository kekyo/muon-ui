// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/// <reference lib="esnext.disposable" />
/// <reference path="./muon-virtual-modules.d.ts" />

export {};

declare global {
  /** Browser window object extended with the muon host API. */
  interface Window {
    /** Host APIs exposed by muon to pages that pass the plugin allow policy. */
    readonly muon: MuonApi;
  }

  /** Host APIs exposed by muon to the main page. */
  interface MuonApi {
    /** Application lifecycle observations across all windows. */
    readonly app?: MuonAppApi;
    /** Operating system launches available to this page. */
    readonly activation?: MuonActivationApi;
    /** Platform sharing features. */
    readonly share?: MuonShareApi;
    /** Browser and native window operations for the current muon window. */
    readonly browser: MuonBrowserApi;
    /** Launcher update controls exposed by muon. */
    readonly launcher: MuonLauncherApi;
    /** Environment information exposed by muon. */
    readonly environments: MuonEnvironmentsApi;
    /** Child process execution operations exposed by muon. */
    readonly executor: MuonExecutorApi;
    /** Filesystem operations exposed by the built-in muon filesystem plugin. */
    readonly fs: MuonFsApi;
    /** User-selected documents, when enabled for this page. */
    readonly documents?: MuonDocumentsApi;
    /** Application permission targets published to this page. */
    readonly permissions?: MuonPermissionsApi;
    /** Android-only operations, present when permitted by the plugin policy. */
    readonly android?: MuonAndroidApi;
    /** Native local notifications, present only when enabled and permitted. */
    readonly notifications?: MuonNotificationsApi;
    /** Configured background services, present when permitted by the plugin policy. */
    readonly services?: MuonServicesApi;
    /** Application databases enabled for this document. */
    readonly sqlite?: MuonSqliteApi;
    /** CEF-only page-owned loopback HTTP servers, present when permitted. */
    readonly server?: MuonServerApi;
  }

  /** A page-owned file or folder. Names are display labels, not paths. */
  interface MuonDocument extends AsyncDisposable {
    /** Provider display name. */
    readonly name: string;
    /** File size at selection, if known. */
    readonly size: bigint | null;
    /** Provider MIME type, if known. */
    readonly mimeType: string | null;
    /** Whether this item can contain children. */
    readonly directory: boolean;
    /** Whether reading or listing was granted on selection. */
    readonly readable: boolean;
    /** Whether the original file can be edited. */
    readonly writable: boolean;
    /** @param options Optional abort signal. @returns Bounded editor contents. */
    read(options?: MuonFsOperationOptions): Promise<Uint8Array>;
    /** @param data New contents. @param options Optional abort signal. */
    write(data: BufferSource, options?: MuonFsOperationOptions): Promise<void>;
    /** @param destination Local path. @param options Copy progress, cancellation and overwrite policy. */
    copyTo(destination: string, options?: MuonFsCopyFileOptions): Promise<void>;
    /** @returns Child references for a selected folder. Release each separately. */
    list(): Promise<MuonDocument[]>;
    /** Releases this page's reference. Safe to repeat. */
    release(): Promise<void>;
  }

  /** Document picker preferences. */
  interface MuonDocumentOptions extends MuonFsOperationOptions {
    /** MIME filter for Android providers. */
    readonly mimeType?: string;
    /** Suggested file name for export. */
    readonly name?: string;
    /** Optional desktop dialog title. */
    readonly title?: string;
    /** Optional initial desktop file selection. */
    readonly defaultPath?: string;
    /** Optional desktop confirmation button label. */
    readonly buttonLabel?: string;
  }

  /** OS file and directory selection scoped to the calling page. */
  interface MuonDocumentsApi {
    /** @returns Support for individual document operations. */
    getCapabilities(): Promise<
      Record<
        | "open"
        | "multiple"
        | "write"
        | "directory"
        | "list"
        | "importFile"
        | "exportFile",
        MuonFeatureSupport
      >
    >;
    /** @param options Picker preferences. @returns The selection or null on dismissal. */
    open(options?: MuonDocumentOptions): Promise<MuonDocument | null>;
    /** @param options Picker preferences. @returns Selected files or an empty array. */
    openMultiple(options?: MuonDocumentOptions): Promise<MuonDocument[]>;
    /** @param options Picker preferences. @returns A directory or null. */
    openDirectory(options?: MuonDocumentOptions): Promise<MuonDocument | null>;
    /** @param destination App path. @param options Picker and copy options. @returns False on dismissal. */
    importFile(
      destination: string,
      options?: MuonDocumentOptions & MuonFsCopyFileOptions,
    ): Promise<boolean>;
    /** @param source App path. @param options Picker and copy options. @returns False on dismissal. */
    exportFile(
      source: string,
      options?: MuonDocumentOptions & Omit<MuonFsCopyFileOptions, "overwrite">,
    ): Promise<boolean>;
  }

  /** A bound parameter or decoded SQLite column. */
  type MuonSqliteValue = null | number | bigint | string | Uint8Array;
  /** Columns indexed by their SQL result names. */
  type MuonSqliteRow = Readonly<Record<string, MuonSqliteValue>>;
  /** Per-operation cancellation. */
  interface MuonSqliteOptions {
    /** Cancels only this operation. */
    readonly signal?: AbortSignal;
  }
  /** Connection options validated by the native host before accessing the file. */
  interface MuonSqliteOpenOptions extends MuonSqliteOptions {
    /** Defaults to true for read grants. */ readonly readOnly?: boolean;
    /** Defaults to true on writable connections. */ readonly create?: boolean;
    /** Lock wait budget in milliseconds. Defaults to 5000. */ readonly busyTimeoutMs?: number;
    /** Enforce foreign keys. Defaults to true. */ readonly foreignKeys?: boolean;
    /** WAL durability. Defaults to full. */ readonly synchronous?:
      "normal" | "full";
    /** Positive page cache target in KiB. */ readonly cacheSizeKiB?: number;
    /** Reject unsafe results in number mode. Defaults to bigint. */ readonly integerMode?:
      "bigint" | "number";
  }
  /** One non-returning statement in a transaction. */
  interface MuonSqliteStatement {
    /** A single SQL statement. */ readonly sql: string;
    /** Positional values for anonymous ? parameters. */ readonly params?: readonly MuonSqliteValue[];
  }
  /** Counts observed on this connection after each successful statement. */
  interface MuonSqliteExecuteResult {
    /** Rows changed directly. */ readonly changes: bigint;
    /** Most recent inserted row ID on the connection. */ readonly lastInsertRowId: bigint;
  }
  /** A SQLite connection or cursor with a single, shared cleanup operation. */
  interface MuonSqliteResource extends Releaseable, AsyncReleaseable {
    /**
     * Release this handle. Use `await using` to wait for native cleanup on scope exit.
     * @param options An optional signal cancels only this wait.
     * @returns Completion of cleanup, even when called again after a cancelled wait.
     */
    readonly release: (options?: MuonSqliteOptions) => Promise<void>;
  }
  /** A lazy result stream. Releasing it leaves the connection open.
   * @typeParam T The row type supplied to query. */
  interface MuonSqliteCursor<T = MuonSqliteRow>
    extends AsyncIterableIterator<T>, MuonSqliteResource {}
  /** A connection owned by this page or service generation. */
  interface MuonSqliteDatabase extends MuonSqliteResource {
    /** @param sql Read statement. @param params Bindings. @param options Cancellation.
     * @returns A lazy, bounded iterator. Release it when abandoning manual iteration. */
    readonly query: <T = MuonSqliteRow>(
      sql: string,
      params?: readonly MuonSqliteValue[],
      options?: MuonSqliteOptions,
    ) => MuonSqliteCursor<T>;
    /** @param sql Read statement. @param params Bindings. @param options Cancellation. @returns First row or undefined. */
    readonly get: <T = MuonSqliteRow>(
      sql: string,
      params?: readonly MuonSqliteValue[],
      options?: MuonSqliteOptions,
    ) => Promise<T | undefined>;
    /** @param sql Read statement. @param params Bindings. @param options Cancellation. @returns All rows in memory. */
    readonly all: <T = MuonSqliteRow>(
      sql: string,
      params?: readonly MuonSqliteValue[],
      options?: MuonSqliteOptions,
    ) => Promise<readonly T[]>;
    /** @param sql One write. @param params Bindings. @param options Cancellation. @returns Committed result. */
    readonly execute: (
      sql: string,
      params?: readonly MuonSqliteValue[],
      options?: MuonSqliteOptions,
    ) => Promise<MuonSqliteExecuteResult>;
    /** @param statements Writes in order. @param options Cancellation. @returns Results after atomic commit. */
    readonly transaction: (
      statements: readonly MuonSqliteStatement[],
      options?: MuonSqliteOptions,
    ) => Promise<readonly MuonSqliteExecuteResult[]>;
  }
  /** Named databases available under the current policy. */
  interface MuonSqliteApi {
    /** @param name Registered logical name. @param options Connection options. @returns An independent WAL connection. */
    readonly open: (
      name: string,
      options?: MuonSqliteOpenOptions,
    ) => Promise<MuonSqliteDatabase>;
  }

  /** An OS-retained exit of the shared host, not a failure of the current service. */
  interface MuonServiceHostExit {
    /** Platform that supplied the historical observation. */
    readonly platform: "android";
    /** Exact process name of the previous shared service host. */
    readonly processName: string;
    /** PID of the process that ended; unrelated to the current generation. */
    readonly pid: number;
    /** OS wall-clock time in milliseconds since Unix epoch, as a decimal string. */
    readonly timestampMs: string;
    /** Android reason name in lower-case hyphenated form; unknown codes use "unknown". */
    readonly reason: string;
    /** Original ApplicationExitInfo reason code, including future unknown values. */
    readonly reasonCode: number;
    /** Original exit status or signal number reported by Android. */
    readonly status: number;
    /** Optional OS diagnostic text, without a stable or localized format. */
    readonly description: string | null;
  }

  /** A copied service observation that does not keep its runtime alive. */
  interface MuonServiceState {
    /** Logical identity declared in muon.json. */
    readonly id: string;
    /** Actual runtime state, independently of the autostart preference. */
    readonly state: "stopped" | "starting" | "running" | "stopping" | "failed";
    /** Decimal generation identity; "0" means the runtime has never started. */
    readonly generation: string;
    /** Decimal identity of the last committed autostart setting operation. */
    readonly revision: string;
    /** Effective persistent preference, falling back to the application default. */
    readonly autostart: boolean;
    /** Whether the host currently owns the single resident reference. */
    readonly resident: boolean;
    /** Number of page references, including acquisitions still starting. */
    readonly clientReferences: number;
    /** Last runtime failure, or an empty string when there is no failure. */
    readonly error: string;
    /**
     * Most recent retained OS record for this shared host, read at host startup.
     * @remarks Null on unsupported platforms, before Android API 30, or when no
     * record can be read. A record does not imply that this logical service was
     * running then, and never changes the current state, generation, or error.
     */
    readonly lastHostExit: MuonServiceHostExit | null;
  }

  /** One page-owned reference to an acquired service generation. */
  interface MuonServiceHandle {
    /** Configured service identity. */
    readonly id: string;
    /** Decimal generation identity, preserved without conversion to a JS number. */
    readonly generation: string;
    /** Validated runtime metadata; use the service SDK to inspect or bind typed calls. */
    readonly interface: unknown;
    /**
     * Invokes a declared method on this reference and generation.
     * @param method - Declared method name.
     * @param args - Arguments; 64-bit integers use bigint and bytes use Uint8Array.
     * @param options - Optional cancellation for this invocation.
     * @returns Decoded result; errors include a stable code property.
     * @remarks Input callbacks expire when their method completes or is cancelled.
     */
    readonly call: (
      method: string,
      args: readonly unknown[],
      options?: {
        readonly signal?: MuonServiceCancellationSignal;
      },
    ) => Promise<unknown>;
    /**
     * Receives typed event values sequentially without creating a lifetime reference.
     * @param event - Declared event name.
     * @param listener - Event handler; rejection closes this subscription.
     * @returns A subscription that reports termination and can be closed explicitly.
     */
    readonly subscribe: (
      event: string,
      listener: (value: unknown) => void | Promise<void>,
    ) => Promise<MuonServiceSubscription>;
    /**
     * Cancels this handle's calls and subscriptions and releases its reference.
     * @returns Completion of reference release; repeated calls share this promise.
     * @remarks Page destruction also reclaims references through the native owner.
     * Releasing the final reference requests shutdown but does not await disposal.
     */
    readonly release: () => Promise<void>;
  }

  /** A FIFO event subscription tied to one acquired service handle. */
  interface MuonServiceSubscription {
    /** Always resolves; overflow and disconnection are reported as a failure value. */
    readonly closed: Promise<
      { readonly code: string; readonly message: string } | undefined
    >;
    /** @returns Completion of unsubscribe; repeated calls share the same promise. */
    readonly close: () => Promise<void>;
  }

  /** Cancellation source; browser AbortSignal instances are compatible. */
  interface MuonServiceCancellationSignal {
    /** Whether cancellation has already been requested. */
    readonly aborted: boolean;
    /** @param type - Abort event. @param listener - Cancellation callback. @param options - One-shot registration. */
    readonly addEventListener: (
      type: "abort",
      listener: () => void,
      options: { readonly once: boolean },
    ) => void;
    /** @param type - Abort event. @param listener - Previously registered callback. */
    readonly removeEventListener: (type: "abort", listener: () => void) => void;
  }

  /** A non-owning state observer, automatically removed when its page disappears. */
  interface MuonServiceWatcher {
    /**
     * Stops observation and settles any pending state request.
     * @returns Completion of removal; repeated calls share this promise.
     * @remarks Does not release service references or change autostart settings.
     */
    readonly close: () => Promise<void>;
  }

  /**
   * Receives the initial service state and subsequent coalesced observations.
   * @param state - Copied current state; retaining it does not keep a service alive.
   * @returns Optional asynchronous processing, during which changes are coalesced.
   */
  type MuonServiceStateListener = (
    state: MuonServiceState,
  ) => void | Promise<void>;

  /** Configured application services with lifetimes independent of their UI pages. */
  interface MuonServicesApi {
    /**
     * Reserves a reference and starts the service when necessary.
     * @typeParam T - Handle with public methods declared by the caller.
     * @param id - Logical service identity declared by the application.
     * @returns A handle after startup succeeds; rejects on startup failure.
     * @remarks Every successful call owns a distinct reference. Reopening a page
     * can acquire an existing generation retained by the host or another page.
     * The caller is responsible for matching T to the service. Use call() for
     * existing properties, then, toJSON, or calls requiring cancellation.
     */
    readonly acquire: <T extends MuonServiceHandle = MuonServiceHandle>(
      id: string,
    ) => Promise<T>;
    /**
     * Reads current runtime and desired lifetime without creating a reference.
     * @param id - Logical service identity declared by the application.
     * @returns A copied state observation.
     */
    readonly getState: (id: string) => Promise<MuonServiceState>;
    /**
     * Persists the user preference and updates the host's resident reference.
     * @param id - Logical service identity declared by the application.
     * @param enabled - Whether the host should retain one resident reference.
     * @returns After persistence and policy update, without waiting for runtime stop.
     * @remarks OFF preserves every other page's reference. Startup failures remain
     * visible in getState/watchState independently of this saved preference.
     */
    readonly setAutostart: (id: string, enabled: boolean) => Promise<void>;
    /** @param id Service ID. @param origin Individual HTTPS origin. @returns User decision for this service. */
    readonly requestHttpOrigin: (
      id: string,
      origin: string,
    ) => Promise<{ origin: string; approved: boolean; persistent: boolean }>;
    /** @param id Service ID. @returns User grants, excluding build-time permissions. */
    readonly getApprovedHttpOrigins: (
      id: string,
    ) => Promise<readonly { origin: string; persistent: boolean }[]>;
    /** @param id Service ID. @param origin Individual HTTPS origin. @returns Whether a user grant was removed. */
    readonly revokeHttpOrigin: (id: string, origin: string) => Promise<boolean>;
    /**
     * Observes service state without acquiring a runtime reference.
     * @param id - Logical service identity declared by the application.
     * @param listener - Receives initial state after this method returns, then changes.
     * @returns A page-owned observer with idempotent asynchronous close.
     * @remarks Slow listeners receive the latest state, not a history of transitions.
     * Listener failures are logged; a disconnected host closes the observation.
     */
    readonly watchState: (
      id: string,
      listener: MuonServiceStateListener,
    ) => Promise<MuonServiceWatcher>;
  }

  /** Options for creating a page-owned native HTTP server. */
  interface MuonServerOptions {
    /** Nonempty name, unique within this page; maximum 128 UTF-8 bytes. */
    readonly name: string;
    /** Fixed TCP port between 1025 and 65535. */
    readonly port: number;
    /**
     * Numeric loopback address accepted by the initial HTTP implementation.
     * @defaultValue "127.0.0.1"
     */
    readonly host?: "127.0.0.1";
    /**
     * Secret required in Authorization: Bearer on every application request.
     * @remarks Must contain 1 to 4096 ASCII characters using RFC 6750 b64token
     * syntax: letters, digits, -._~+/, followed only by optional = padding.
     * An empty token is invalid. CORS preflight requests are checked separately
     * without the token. When omitted, local processes need no credentials.
     * @defaultValue No Bearer authentication.
     */
    readonly bearerToken?: string;
    /**
     * Exact origins permitted to access this server from a browser.
     * @remarks Entries must be http, https or asset origins. Wildcards,
     * the opaque origin "null", paths, queries and fragments are rejected.
     * Values are matched exactly and are not normalized. Requests without
     * an Origin header remain permitted, subject to Bearer authentication.
     * @defaultValue An empty list.
     */
    readonly allowedOrigins?: readonly string[];
  }

  /** HTTP handlers attached to the current page. */
  interface MuonServerHandlers {
    /**
     * Handles an HTTP request using the Fetch API.
     * @param request - Request whose signal aborts on detected transport failure,
     * handler detach or server close.
     * @returns An HTTP response, or a promise for it; its body may be a stream.
     * @remarks Handlers run concurrently. Request bodies are buffered with a
     * 1 MiB limit. Response bytes are sent incrementally, waiting for native
     * send capacity before reading more. There is no total response size limit.
     * Errors before a response starts produce a generic HTTP 500. Stream or
     * transport errors after it starts terminate the incomplete response.
     * Disconnect, detach and close cancel the response reader; arbitrary
     * application work must observe the request signal to stop cooperatively.
     * TCP receive EOF alone permits a half-closed client to receive its response;
     * an idle stream detects a lost peer when a later send fails.
     */
    readonly fetch: (request: Request) => Response | Promise<Response>;
    /** Optional RFC 6455 WebSocket upgrade and connection handlers. */
    readonly websocket?: MuonServerWebSocketHandlers;
  }

  /** A WebSocket accepted by the current page's server binding. */
  interface MuonServerWebSocket {
    /** Opaque connection identifier. */
    readonly id: string;
    /** The same Request passed to accept, with credentials removed.
     * Its signal aborts when the connection or its owning binding closes.
     */
    readonly request: Request;
    /** Negotiated subprotocol, or an empty string. */
    readonly protocol: string;
    /**
     * Sends one text or binary message of at most 1 MiB.
     * @param data - UTF-8 text or raw binary bytes.
     * @returns After all message bytes are accepted by the OS.
     * @remarks Await each send before starting another. OS acceptance does not
     * confirm peer receipt. Sending on a closing connection rejects.
     */
    readonly send: (data: string | Uint8Array) => Promise<void>;
    /**
     * Sends a close frame without waiting for the peer's reply.
     * @param code - 1000..1011 except 1004/1005/1006, or 3000..4999; defaults to 1000.
     * @param reason - UTF-8 reason of at most 123 bytes; defaults to empty.
     * @returns After the close frame is accepted by the OS.
     * @remarks Await an outstanding send first. A peer that does not complete
     * the close handshake is disconnected after five seconds.
     */
    readonly close: (code?: number, reason?: string) => Promise<void>;
  }

  /** Observed closure, including abnormal transport or ownership loss. */
  interface MuonServerWebSocketCloseEvent {
    /** Peer code, 1005 for no code, or 1006 if no valid peer close arrived. */
    readonly code: number;
    /** Peer reason, or empty for abnormal closure. */
    readonly reason: string;
    /** Whether both close frames were exchanged successfully. */
    readonly wasClean: boolean;
  }

  /** Handlers for connections that passed native Host, Origin and Bearer checks. */
  interface MuonServerWebSocketHandlers {
    /**
     * Accepts an upgrade or rejects it with HTTP 403.
     * @param request - Upgrade request with private credentials removed.
     * @returns False to reject, or options selecting an offered subprotocol.
     * @remarks An omitted protocol selects muon.auth for browser Bearer
     * connections, otherwise none. Exceptions produce a generic HTTP 500.
     */
    readonly accept: (
      request: Request,
    ) =>
      | false
      | { readonly protocol?: string }
      | Promise<false | { readonly protocol?: string }>;
    /** Runs after the handshake is sent, before any message callbacks. */
    readonly open?: (socket: MuonServerWebSocket) => void | Promise<void>;
    /**
     * Receives text or binary messages of at most 1 MiB.
     * @param socket - Connection that received the message.
     * @param data - Validated UTF-8 text or binary bytes.
     * @returns After application handling finishes.
     * @remarks Callbacks are awaited in order per connection. Other connections
     * proceed independently. Handler errors initiate closure with code 1011.
     */
    readonly message?: (
      socket: MuonServerWebSocket,
      data: string | Uint8Array,
    ) => void | Promise<void>;
    /** Runs once after closure; detach and server close report code 1006. */
    readonly close?: (
      socket: MuonServerWebSocket,
      event: MuonServerWebSocketCloseEvent,
    ) => void | Promise<void>;
  }

  /** Address returned after the server starts listening. */
  interface MuonServerAddress {
    /** HTTP base URL, without a trailing slash. */
    readonly url: string;
    /** Numeric loopback address. */
    readonly host: string;
    /** Listening TCP port. */
    readonly port: number;
  }

  /** A page handler attachment, independent of the native listener. */
  interface MuonServerBinding {
    /**
     * Detaches this handler set and aborts its pending requests.
     * @returns Completion of detachment; repeated calls share one operation.
     * @remarks The listener remains open. Requests without attached handlers
     * receive HTTP 503 until another handler set is attached.
     */
    readonly detach: () => Promise<void>;
  }

  /** A page-owned native HTTP server, initially not listening. */
  interface MuonServer {
    /** Opaque identifier of this native server. */
    readonly id: string;
    /** Name supplied to createServer(). */
    readonly name: string;
    /**
     * Attaches handlers to the current page.
     * @param handlers - HTTP handlers to receive requests.
     * @returns The attachment used to detach these handlers.
     * @remarks Only one attachment is allowed at a time. Detach it before
     * attaching another handler set.
     */
    readonly attach: (
      handlers: MuonServerHandlers,
    ) => Promise<MuonServerBinding>;
    /**
     * Starts accepting requests after handlers have been attached.
     * @returns The listening address.
     * @remarks An occupied port rejects this call; it can be retried after
     * releasing the port. Calling listen() on an active listener rejects.
     */
    readonly listen: () => Promise<MuonServerAddress>;
    /**
     * Permanently closes this server and aborts pending requests.
     * @returns Completion of closure; repeated calls share one operation.
     * @remarks Navigation or destruction of the owning page also closes it.
     */
    readonly close: () => Promise<void>;
  }

  /** CEF-only loopback HTTP and WebSocket server operations. */
  interface MuonServerApi {
    /**
     * Creates a native server owned by this page without listening yet.
     * @param options - Unique page-local name, fixed port and loopback address.
     * @returns The server handle to attach, listen and close.
     * @remarks Requires the muon.server.createServer capability. HTTP responses
     * support streaming, including SSE. Android is unsupported.
     */
    readonly createServer: (options: MuonServerOptions) => Promise<MuonServer>;
  }

  /** Values preserved when notification data is serialized and restored. */
  type MuonNotificationData =
    | null
    | boolean
    | number
    | string
    | readonly MuonNotificationData[]
    | { readonly [key: string]: MuonNotificationData };

  /** A named notification action, independently of support for starting an exited app. */
  interface MuonNotificationAction {
    /** Nonempty ID of up to 128 UTF-16 code units, unique within this notification. */
    readonly id: string;
    /** Nonempty user-visible label of up to 128 UTF-16 code units. */
    readonly title: string;
  }

  /** Application-owned local notification. */
  interface MuonNotificationOptions {
    /** Stable app-scoped ID, up to 128 UTF-16 code units; reposting updates it. */
    readonly id: string;
    /** Nonempty display title, up to 1024 UTF-16 code units. */
    readonly title: string;
    /** Body text, up to 4096 UTF-16 code units; may be empty. */
    readonly body: string;
    /** Purpose key, up to 128 code units; omission uses notifications.defaultCategory. */
    readonly category?: string;
    /** JSON data for notification interaction; maximum encoded size is 16384 UTF-8 bytes and depth is 64. */
    readonly data?: MuonNotificationData;
    /** Up to three named action buttons; requires the actions capability. */
    readonly actions?: readonly MuonNotificationAction[];
  }

  /** One persisted operation on a posted notification revision. */
  interface MuonNotificationEvent {
    /** Stable identifier for deduplication and explicit acknowledgement. */
    readonly eventId: string;
    /** Application notification ID supplied to post(). */
    readonly id: string;
    /** Default notification activation or a named action button. */
    readonly type: "activate" | "action";
    /** Named action ID, or null for default activation. */
    readonly actionId: string | null;
    /** Data from the operated revision; null when post() omitted data. */
    readonly data: MuonNotificationData;
  }

  /** Receives notification events serially; returning does not acknowledge them. */
  type MuonNotificationListener = (
    event: MuonNotificationEvent,
  ) => void | Promise<void>;

  /** A page-owned subscription that does not own persisted events. */
  interface MuonNotificationWatcher {
    /**
     * Releases this subscription and cancels its pending native wait.
     * @returns Completion of release; repeated calls share the same operation.
     * @remarks May be awaited inside the listener. Already running listeners are
     * not awaited, and later listeners are prevented. Pending events remain intact.
     */
    readonly close: () => Promise<void>;
  }

  /** Support for a feature, independently of current notification permission. */
  interface MuonNotificationSupport {
    /** Support established from this implementation and its environment. */
    readonly state: "supported" | "unsupported" | "unknown";
    /** Diagnostic reason when applicable; null when no explanation is needed. */
    readonly reason: string | null;
  }

  /** Features available in the current implementation and OS environment. */
  interface MuonNotificationCapabilities {
    /** Delivery of notification operations to the running application. */
    readonly interaction: MuonNotificationSupport;
    /** Starting an exited application and delivering its notification operation. */
    readonly launch: MuonNotificationSupport;
    /** Keeping posted notifications after normal application process exit. */
    readonly persistence: MuonNotificationSupport;
    /** Additional named action buttons. */
    readonly actions: MuonNotificationSupport;
    /** Reading application-wide posting permission. */
    readonly appStatus: MuonNotificationSupport;
    /** Reading OS controls for an individual purpose category. */
    readonly categoryStatus: MuonNotificationSupport;
  }

  /** Current posting permission observation; not evidence of display or reading. */
  interface MuonNotificationPostingState {
    /** Whether posting is enabled, disabled, or cannot be determined. */
    readonly state: "enabled" | "disabled" | "unknown";
    /** Diagnostic reason, or null when no explanation is needed. */
    readonly reason: string | null;
  }

  /** Application state and, only when requested, category-specific state. */
  interface MuonNotificationStatus {
    /** Current application-wide permission observation. */
    readonly app: MuonNotificationPostingState;
    /** Category observation, independently of app state; null for an app-only query. */
    readonly category:
      | (MuonNotificationPostingState & {
          /** Requested category ID. */
          readonly id: string;
        })
      | null;
  }

  /** Shared native local notification operations, present only in enabled builds. */
  interface MuonNotificationsApi {
    /**
     * Posts or replaces one notification using its app-scoped stable ID.
     * @param options - Content, category and JSON data for this notification.
     * @returns Completion of the OS API submission, not delivery or viewing confirmation.
     * @remarks Never requests permission implicitly. Rejects known permission or
     * channel disablement, unregistered Android categories and unsupported options.
     * On event-capable backends, unoperated revisions and unacknowledged events
     * share 256 reserved slots. A full store rejects new posts. Updating an ID
     * invalidates its unoperated older revision and reuses that slot; previously
     * received events remain intact. Unoperated revisions expire after 30 days.
     * Removal by the user or OS does not release its reserved slot; use
     * cancel(), replace that ID, or let the revision expire.
     * OS submission and local persistence are not one atomic transaction.
     * Linux updates submit a distinct OS notification before withdrawing the old
     * revision; both may briefly appear during replacement.
     * Android APK replacement may clear posted notifications; they are not
     * automatically reposted after an update.
     */
    readonly post: (options: MuonNotificationOptions) => Promise<void>;
    /**
     * Withdraws one notification without affecting other IDs.
     * @param id - Stable app-scoped notification ID.
     * @returns Completion; a missing notification is also successful.
     * @remarks Invalidates an unoperated revision without removing its received events.
     */
    readonly cancel: (id: string) => Promise<void>;
    /**
     * Reads fresh posting state, separately from feature support.
     * @param category - Optional purpose key; omission queries only the application.
     * @returns App-wide state and the explicitly requested category, if any.
     */
    readonly getStatus: (category?: string) => Promise<MuonNotificationStatus>;
    /**
     * Reads support for each notification feature in the current environment.
     * @returns Support and diagnostics; does not imply user permission.
     * @remarks Linux's direct notification backend cannot launch an exited app.
     * A service advertising persistence does not establish retention after process
     * exit, so that backend reports unknown unless the service lacks persistence.
     */
    readonly getCapabilities: () => Promise<MuonNotificationCapabilities>;
    /**
     * Reads persisted, unacknowledged operations without consuming them.
     * @returns Events retained across page and process destruction, oldest first.
     * @remarks Subscribe before reading, then deduplicate by eventId. Events expire
     * 30 days after receipt. Only the first operation on a revision creates an
     * event and withdraws its notification. Late operations on an updated,
     * cancelled or expired unoperated revision are ignored.
     * Android events survive APK updates retaining the application ID and data;
     * uninstalling or clearing application data removes the stored events.
     */
    readonly getPendingEvents: () => Promise<readonly MuonNotificationEvent[]>;
    /**
     * Subscribes to newly received operations in this page context.
     * @param listener - Serial event handler; errors are logged without acknowledging.
     * @returns A handle delivered before any listener invocation.
     * @remarks This does not replay existing events. Subscribe before calling
     * getPendingEvents(), and deduplicate by eventId. Other pages may receive the
     * same event; another page's acknowledgement can prevent later delivery.
     * Transport errors close the subscription after logging. Page destruction
     * releases the subscription without deleting application-owned events.
     */
    readonly watchEvents: (
      listener: MuonNotificationListener,
    ) => Promise<MuonNotificationWatcher>;
    /**
     * Removes one event from the application's pending set after processing.
     * @param eventId - Stable ID received through getPendingEvents() or watchEvents().
     * @returns Durable completion; unknown or previously acknowledged IDs are no-ops.
     * @remarks Acknowledgement affects all pages and does not revoke callbacks
     * already dispatched. Up to 1024 acknowledged IDs are kept for 30 days;
     * unknown operation tokens are ignored even after that record expires.
     */
    readonly acknowledgeEvent: (eventId: string) => Promise<void>;
  }

  /** Initial importance for an Android notification channel. */
  type MuonAndroidNotificationImportance = "min" | "low" | "default" | "high";

  /** Channel definition registered before posting to its category. */
  interface MuonAndroidNotificationChannelOptions {
    /** Stable purpose key, up to 128 code units; also used as notification category. */
    readonly id: string;
    /** Nonempty user-visible name, up to 128 code units. */
    readonly name: string;
    /** User-visible explanation, up to 1024 code units; defaults to an empty string. */
    readonly description?: string;
    /** Initial importance; existing channels retain their OS/user-controlled settings. */
    readonly importance: MuonAndroidNotificationImportance;
  }

  /** Effective channel settings read from Android. */
  interface MuonAndroidNotificationChannel {
    /** Stable channel and purpose ID. */
    readonly id: string;
    /** Name currently registered with Android. */
    readonly name: string;
    /** Description currently registered with Android. */
    readonly description: string;
    /** OS-controlled importance; none means the channel is disabled. */
    readonly importance: MuonAndroidNotificationImportance | "none";
    /** Whether this channel is enabled, independently of app-wide permission. */
    readonly enabled: boolean;
  }

  /** Features specific to Android notifications. */
  interface MuonAndroidNotificationCapabilities {
    /** OS channels require API 26; older versions only support static Muon categories. */
    readonly channels: MuonNotificationSupport;
  }

  /** Operations specific to the Android WebView backend. */
  interface MuonAndroidApi {
    /** Control and observe the Android system bars. */
    readonly systemBars: MuonAndroidSystemBarsApi;
    /** Open app-scoped Android system settings. */
    readonly settings: MuonAndroidSettingsApi;
    /** Notification permission operations, present only when enabled and permitted. */
    readonly notifications?: MuonAndroidNotificationsApi;
  }

  /** Current OS grant for a registered target. */
  type MuonPermissionState = "granted" | "denied" | "not-required";

  /** A target ID or a live resource selected from that provider. */
  type MuonPermissionTarget =
    | string
    | {
        /** Target ID registered by the plugin. */
        readonly id: string;
        /** Identifier issued by the provider for this connection. */
        readonly resourceId: string;
      };

  /** Permission operations authorized for this page by the application. */
  interface MuonPermissionsApi {
    /** Check the registered target without prompting the user.
     * @param target - Declared target ID or provider-issued resource.
     * @returns Current grant or not-required when no OS grant is needed.
     */
    readonly getState: (
      target: MuonPermissionTarget,
    ) => Promise<MuonPermissionState>;
    /** Ask for a grant from the foreground Activity.
     * @param target - Declared target ID or provider-issued resource.
     * @returns Current grant. Rejects if interrupted or no foreground Activity is available.
     */
    readonly request: (
      target: MuonPermissionTarget,
    ) => Promise<MuonPermissionState>;
  }

  /** System settings screens scoped to this application. */
  type MuonAndroidSettingsTarget =
    | "app-details"
    | "notifications"
    | {
        /** Channel settings require a concrete channel ID. */
        readonly type: "notification-channel";
        /** Registered channel ID belonging to this application. */
        readonly channelId: string;
      };

  /** Explicit fallback when a dedicated settings screen is unavailable. */
  interface MuonAndroidSettingsOptions {
    /** Permit opening app information instead of the requested screen. */
    readonly fallback?: "app-details";
  }

  /** Accepted settings launch, without a claim about the user's changes. */
  interface MuonAndroidSettingsResult {
    /** Screen requested by the caller. */
    readonly requestedTarget: MuonAndroidSettingsTarget;
    /** Screen for which Android accepted the launch request. */
    readonly target: MuonAndroidSettingsTarget;
    /** Whether the explicitly permitted fallback was used. */
    readonly fallbackUsed: boolean;
  }

  /** Access to the application's Android settings screens. */
  interface MuonAndroidSettingsApi {
    /**
     * Checks whether Android can resolve this screen for the current app.
     * @param target - Screen to check, without applying fallback.
     * @returns Current availability; a later launch can still fail.
     */
    readonly isAvailable: (
      target: MuonAndroidSettingsTarget,
    ) => Promise<boolean>;
    /**
     * Opens an Android settings screen from the foreground Activity.
     * @param target - Screen requested for this app.
     * @param options - Explicit fallback policy; no fallback by default.
     * @returns The accepted destination, not a settings-change result.
     * @remarks Read permission and system bar state again when the app resumes.
     * Rejects when the Activity or destination is unavailable.
     */
    readonly open: (
      target: MuonAndroidSettingsTarget,
      options?: MuonAndroidSettingsOptions,
    ) => Promise<MuonAndroidSettingsResult>;
  }

  /** Android notification channel operations, exposed only when notifications are enabled. */
  interface MuonAndroidNotificationsApi {
    /**
     * Reads availability of Android-only notification features.
     * @returns Channel support independently of user permission.
     */
    readonly getCapabilities: () => Promise<MuonAndroidNotificationCapabilities>;
    /**
     * Registers a channel, preserving existing OS and user settings.
     * @param options - New channel definition; existing channels are left unchanged.
     * @returns Current effective channel settings; rejects on API 24/25.
     */
    readonly ensureChannel: (
      options: MuonAndroidNotificationChannelOptions,
    ) => Promise<MuonAndroidNotificationChannel>;
    /**
     * Reads the current OS channel settings.
     * @param id - Category/channel ID to query.
     * @returns The channel or null when absent; rejects on API 24/25.
     */
    readonly getChannel: (
      id: string,
    ) => Promise<MuonAndroidNotificationChannel | null>;
  }

  /** Placement of web content relative to system bars and display cutouts. */
  type MuonAndroidContentLayout = "safe-area" | "edge-to-edge";

  /** Color of the system bar icons, independently of the content background. */
  type MuonAndroidSystemBarIcons = "light" | "dark";

  /** Partial configuration of one Android system bar. */
  interface MuonAndroidSystemBarOptions {
    /** Whether the bar should be visible; omission preserves its request. */
    readonly visible?: boolean;
    /** Icon color; omission preserves the current appearance. */
    readonly icons?: MuonAndroidSystemBarIcons;
  }

  /** Partial Android system bar configuration. */
  interface MuonAndroidSystemBarsOptions {
    /** Top status bar configuration. */
    readonly statusBar?: MuonAndroidSystemBarOptions;
    /** Bottom navigation bar configuration. */
    readonly navigationBar?: MuonAndroidSystemBarOptions;
    /** Placement policy; omission preserves the current layout. */
    readonly contentLayout?: MuonAndroidContentLayout;
  }

  /** Requested layout and requested and observed Android system bar appearance. */
  interface MuonAndroidSystemBarsState {
    /** Application requests, unaffected by transient system bar reveals. */
    readonly requested: {
      /** Requested web content placement. */
      readonly contentLayout: MuonAndroidContentLayout;
      /** Status bar request. */
      readonly statusBar: {
        /** Whether the application requests the bar to remain visible. */
        readonly visible: boolean;
        /** Requested icon color, or null when inherited from the theme. */
        readonly icons: MuonAndroidSystemBarIcons | null;
      };
      /** Navigation bar request. */
      readonly navigationBar: {
        /** Whether the application requests the bar to remain visible. */
        readonly visible: boolean;
        /** Requested icon color, or null when inherited from the theme. */
        readonly icons: MuonAndroidSystemBarIcons | null;
      };
    };
    /**
     * Visibility and icon appearance reported by Android's public window APIs.
     * @remarks Null means window insets are not available yet. Visibility is an
     * OS-reported value, not a measurement of rendered screen pixels. Transient
     * swipe overlays may remain reported as hidden. On API 29 and earlier,
     * AndroidX approximates visibility from the available inset information.
     * @see https://developer.android.com/reference/android/view/WindowInsets#isVisible(int)
     * @see https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java
     */
    readonly actual: {
      /** Status bar state reported by Android. */
      readonly statusBar: {
        /** Whether Android reports the bar as visible; null before insets are available. */
        readonly visible: boolean | null;
        /** Icon appearance reported by Android, or null before insets are available. */
        readonly icons: MuonAndroidSystemBarIcons | null;
      };
      /** Navigation bar state reported by Android. */
      readonly navigationBar: {
        /** Whether Android reports the bar as visible; null before insets are available. */
        readonly visible: boolean | null;
        /** Icon appearance reported by Android, or null before insets are available. */
        readonly icons: MuonAndroidSystemBarIcons | null;
      };
    };
  }

  /** Android system bar operations. */
  interface MuonAndroidSystemBarsApi {
    /**
     * Updates bar visibility, icon colors, and web content placement.
     * @param options - Partial configuration; omitted settings retain their request.
     * @returns Completion of the request, before any OS animation finishes.
     * @remarks Unsupported keys and invalid values are rejected. Hidden bars
     * remain available through the system's transient swipe gesture.
     */
    readonly configure: (
      options: MuonAndroidSystemBarsOptions,
    ) => Promise<void>;
    /**
     * Reads requested layout and bar appearance without changing the request.
     * @returns Current system bar state, including unknown observations.
     */
    readonly getState: () => Promise<MuonAndroidSystemBarsState>;
    /**
     * Read the current geometry after the first window insets become available.
     * @returns Insets in CSS pixels at the current page scale.
     */
    readonly getInsets: () => Promise<MuonAndroidSystemBarsInsets>;
    /**
     * Subscribe to the initial geometry and subsequent changes without polling.
     * @param listener - Receives CSS-pixel snapshots serially.
     * @returns A handle that releases the subscription and cancels its pending wait.
     * @remarks The first callback runs after the caller receives the handle.
     * Changes may be coalesced while the listener is running. Listener
     * errors are logged and do not stop later updates. Transport errors are logged
     * and close the subscription. Page destruction also releases subscriptions.
     */
    readonly watchInsets: (
      listener: MuonAndroidInsetsListener,
    ) => Promise<MuonAndroidInsetsWatcher>;
  }

  /** Insets measured from each edge, in CSS pixels. */
  interface MuonAndroidInsets {
    /** Distance from the top edge. */
    readonly top: number;
    /** Distance from the right edge. */
    readonly right: number;
    /** Distance from the bottom edge. */
    readonly bottom: number;
    /** Distance from the left edge. */
    readonly left: number;
  }

  /** Native insets and the remaining web content clearance at the current scale. */
  interface MuonAndroidSystemBarsInsets {
    /** Monotonic revision within the current WebView host. */
    readonly revision: number;
    /** Unit of all edge distances after applying the WebView page scale. */
    readonly unit: "css-px";
    /** Current web content placement policy. */
    readonly contentLayout: MuonAndroidContentLayout;
    /** Insets occupied by visible system bars. */
    readonly systemBars: MuonAndroidInsets;
    /** Insets needed to avoid the display cutout. */
    readonly displayCutout: MuonAndroidInsets;
    /** Areas reserved for system navigation gestures. */
    readonly systemGestures: MuonAndroidInsets;
    /** Software keyboard insets, independent of the safe area. */
    readonly ime: MuonAndroidInsets;
    /** Per-edge maximum of systemBars and displayCutout. */
    readonly safeArea: MuonAndroidInsets;
    /** Remaining clearance for web content; zero in safe-area layout. */
    readonly contentSafeArea: MuonAndroidInsets;
  }

  /** Receives one insets snapshot, with updates serialized until it settles. */
  type MuonAndroidInsetsListener = (
    insets: MuonAndroidSystemBarsInsets,
  ) => void | Promise<void>;

  /** Owns a page-local Android insets subscription. */
  interface MuonAndroidInsetsWatcher {
    /**
     * Release the subscription without waiting for another geometry change.
     * @returns Completion of release; repeated calls share the same operation.
     * @remarks May be awaited from inside a listener. It prevents further listener
     * calls, but does not wait for a listener that is already executing.
     */
    readonly close: () => Promise<void>;
  }

  /**
   * JavaScript proxy for a native function returned by a muon plugin.
   *
   * @typeParam TArgs - Arguments accepted by the native function.
   * @typeParam TResult - Value produced by the native function.
   * @remarks Calls are asynchronous and return a promise. Release the proxy
   * deterministically when it is no longer needed. Calling a released proxy
   * returns a rejected promise, and passing it back to a plugin is a validation
   * error.
   */
  interface MuonPluginFunctionProxy<
    TArgs extends readonly unknown[],
    TResult,
  > extends Releaseable {
    /**
     * Invoke the native function.
     *
     * @param args - Arguments passed to the native function.
     * @returns A promise for the native function result.
     */
    (...args: TArgs): Promise<TResult>;
  }

  /** Synchronously releasable resource handle. */
  interface Releaseable extends Disposable {
    /**
     * Release the resource.
     *
     * @remarks Release is synchronous and idempotent. This method and
     * `[Symbol.dispose]` perform the same operation.
     */
    readonly release: () => void;
  }

  /** Asynchronously releasable resource handle. */
  interface AsyncReleaseable extends AsyncDisposable {
    /**
     * Release the resource.
     *
     * @returns A promise that resolves after the resource is released.
     */
    readonly release: () => Promise<void>;
  }

  /** CEF version selection policy used by muon-launcher. */
  type MuonCefVersionPolicy =
    "tested" | "same-major-latest" | "compat-latest" | "exact";

  /** Automatic CEF operations allowed after the first browser opens. */
  type MuonCefUpdateMode = "auto" | "prepare-only" | "check-only" | "manual";

  /** A specific catalog entry. Its API compatibility is checked during preparation. */
  interface MuonCefUpdateCandidate {
    /** Opaque identity for the displayed candidate and effective settings. */
    readonly id: string;
    /** Full CEF version in the catalog. */
    readonly version: string;
    /** Size of the compressed download. */
    readonly sizeBytes: number;
  }

  /** Snapshot of the launcher-managed update for this application. */
  interface MuonCefUpdateState {
    /** Effective level of automation. */
    readonly mode: MuonCefUpdateMode;
    /** CEF loaded by the running browser process. */
    readonly currentVersion: string;
    /** Only a scheduled candidate is tried at the next eligible launch. */
    readonly phase:
      | "idle"
      | "pinned"
      | "checking"
      | "up-to-date"
      | "available"
      | "downloading"
      | "verifying"
      | "extracting"
      | "ready"
      | "scheduled"
      | "failed"
      | "cancelled"
      | "unsupported";
    /** Candidate under consideration, when present. */
    readonly candidate?: MuonCefUpdateCandidate;
    /** Opaque ID of the cancellable operation. */
    readonly operationId?: string;
    /** Download progress in bytes. */
    readonly receivedBytes?: number;
    /** Download length, when known. */
    readonly totalBytes?: number;
    /** Reason a scheduled activation has been deferred. */
    readonly blockedReason?: "in-use";
    /** Reason the last operation failed. */
    readonly error?:
      | "network"
      | "catalog"
      | "integrity"
      | "disk-full"
      | "extraction"
      | "incompatible"
      | "worker";
    /** Result of the most recent activation attempt, retained across checks. */
    readonly lastActivation?: {
      readonly status: "applied" | "rolled-back" | "failed";
      readonly candidateId: string;
      readonly version: string;
      readonly error?: string;
    };
  }

  /** Launcher settings for the current installation. */
  interface MuonLauncherSettings {
    /** Effective CEF automation level. Defaults to auto. */
    readonly cefUpdateMode?: MuonCefUpdateMode;
    /**
     * CEF version selection policy.
     *
     * @defaultValue The configured launcher default version policy, normally `"tested"`.
     */
    readonly cefVersionPolicy?: MuonCefVersionPolicy;
    /**
     * Exact CEF version used when cefVersionPolicy is exact.
     *
     * @defaultValue `""`
     */
    readonly cefExactVersion?: string;
    /**
     * Minimum seconds between automatic CEF catalog refresh attempts.
     *
     * @defaultValue `604800`
     */
    readonly catalogRefreshIntervalSeconds?: number;
  }

  /** Partial launcher settings update. */
  interface MuonLauncherSettingsPatch {
    /** Set null to inherit the packaged update mode. */
    readonly cefUpdateMode?: MuonCefUpdateMode | null;
    /**
     * CEF version selection policy.
     *
     * @remarks Set `null` to restore the default version policy.
     * @defaultValue Omit to keep the current setting.
     */
    readonly cefVersionPolicy?: MuonCefVersionPolicy | null;
    /**
     * Exact CEF version used when cefVersionPolicy is exact.
     *
     * @remarks Set `null` to restore the default empty value.
     * @defaultValue Omit to keep the current setting.
     */
    readonly cefExactVersion?: string | null;
    /**
     * Minimum seconds between automatic CEF catalog refresh attempts.
     *
     * @remarks Set `null` to restore the default interval.
     * @defaultValue Omit to keep the current setting.
     */
    readonly catalogRefreshIntervalSeconds?: number | null;
  }

  /** Launcher update controls exposed by muon. */
  interface MuonLauncherApi {
    /** Read the current snapshot without checking the network. */
    readonly getCefUpdateState: () => Promise<MuonCefUpdateState>;
    /** Observe current and changed snapshots until close or page disposal. */
    readonly watchCefUpdate: (
      listener: (state: MuonCefUpdateState) => void,
    ) => Promise<{ readonly close: () => Promise<void> }>;
    /** Check now. Automatic preparation still follows the effective mode. */
    readonly checkCefUpdate: () => Promise<MuonCefUpdateState>;
    /** Download, verify and extract the identified candidate in the background. */
    readonly prepareCefUpdate: (
      candidateId: string,
    ) => Promise<MuonCefUpdateState>;
    /** Reserve the identified ready candidate without restarting. Stale or duplicate requests return false. */
    readonly scheduleCefUpdate: (candidateId: string) => Promise<boolean>;
    /** Cancel an active check or preparation, leaving existing reservations intact. */
    readonly cancelCefUpdate: (operationId: string) => Promise<boolean>;
    /**
     * Read the effective launcher settings for this installation.
     *
     * @returns A promise for the effective launcher settings.
     */
    readonly getSettings: () => Promise<MuonLauncherSettings>;
    /**
     * Save launcher settings. Changing the CEF mode or selection policy
     * invalidates earlier candidate IDs and activation reservations.
     *
     * @param settings - Partial settings to persist. Null values clear explicit settings.
     * @returns A promise that resolves when settings are written.
     */
    readonly setSettings: (
      settings?: MuonLauncherSettingsPatch,
    ) => Promise<void>;
    /**
     * Request a refresh of the CEF and applicable Node.js catalogs on the
     * next launch. Downloads and activation still follow the CEF update mode.
     *
     * @returns A promise that resolves when the refresh request is persisted.
     */
    readonly triggerUpdate: () => Promise<void>;
  }

  /** Top-level muon window bounds in DIP screen coordinates. */
  interface MuonWindowBounds {
    /** Left edge of the window in screen coordinates. */
    readonly x: number;
    /** Top edge of the window in screen coordinates. */
    readonly y: number;
    /** Width of the top-level window. */
    readonly width: number;
    /** Height of the top-level window. */
    readonly height: number;
  }

  /** Placement slot for muon browser context menu items. */
  type MuonBrowserContextMenuPlacement = "start" | "afterEdit" | "end";

  /** Visibility conditions for a muon browser context menu item. */
  interface MuonBrowserContextMenuWhen {
    /** Match editable targets when specified. */
    readonly editable?: boolean;
    /** Match text selection state when specified. */
    readonly selection?: boolean;
    /** Match link targets when specified. */
    readonly link?: boolean;
    /** Match image targets when specified. */
    readonly image?: boolean;
    /** Match copy availability when specified. */
    readonly canCopy?: boolean;
    /** Match paste availability when specified. */
    readonly canPaste?: boolean;
  }

  /** Command item inserted into the muon browser native context menu. */
  interface MuonBrowserContextMenuCommandItem {
    /**
     * Item type. Omit for normal command items.
     *
     * @defaultValue `"item"`
     */
    readonly type?: "item";
    /**
     * Application command id.
     *
     * @remarks Must be non-empty, must not contain control characters, and
     * must not start with `muon.` or `standard.`.
     */
    readonly id: string;
    /** User-visible command label. */
    readonly label: string;
    /**
     * Whether the command can be selected.
     *
     * @defaultValue `true`
     */
    readonly enabled?: boolean;
    /**
     * Placement slot relative to standard CEF menu groups.
     *
     * @defaultValue `"end"`
     */
    readonly placement?: MuonBrowserContextMenuPlacement;
    /** Optional visibility conditions. */
    readonly when?: MuonBrowserContextMenuWhen;
  }

  /** Separator inserted into the muon browser native context menu. */
  interface MuonBrowserContextMenuSeparatorItem {
    /** Separator item type. */
    readonly type: "separator";
    /**
     * Placement slot relative to standard CEF menu groups.
     *
     * @defaultValue `"end"`
     */
    readonly placement?: MuonBrowserContextMenuPlacement;
    /** Optional visibility conditions. */
    readonly when?: MuonBrowserContextMenuWhen;
  }

  /** Item inserted into the muon browser native context menu. */
  type MuonBrowserContextMenuItem =
    MuonBrowserContextMenuCommandItem | MuonBrowserContextMenuSeparatorItem;

  /** Context captured when a muon browser context menu command is selected. */
  interface MuonBrowserContextMenuCommand {
    /** Application command id selected by the user. */
    readonly id: string;
    /** X coordinate in the page view where the menu was invoked. */
    readonly x: number;
    /** Y coordinate in the page view where the menu was invoked. */
    readonly y: number;
    /** Top-level page URL reported by CEF. */
    readonly pageUrl: string;
    /** Frame URL reported by CEF. */
    readonly frameUrl: string;
    /** Link URL at the invocation target, when present. */
    readonly linkUrl: string;
    /** Source URL for media at the invocation target, when present. */
    readonly sourceUrl: string;
    /** Selection text at the invocation target, when present. */
    readonly selectionText: string;
    /** Whether the target was editable. */
    readonly editable: boolean;
    /** Whether text was selected. */
    readonly selection: boolean;
    /** Whether the target was inside a link. */
    readonly link: boolean;
    /** Whether the target was an image. */
    readonly image: boolean;
    /** Whether copy was available. */
    readonly canCopy: boolean;
    /** Whether paste was available. */
    readonly canPaste: boolean;
  }

  /** Receives muon browser context menu command selections. */
  type MuonBrowserContextMenuHandler = (
    command: MuonBrowserContextMenuCommand,
  ) => void;

  /** Normal command item inserted into a muon browser system tray menu. */
  interface MuonBrowserTrayCommandMenuItem {
    /**
     * Item type. Omit for normal command items.
     *
     * @defaultValue `"item"`
     */
    readonly type?: "item";
    /**
     * Application command id.
     *
     * @remarks Must be non-empty, must not contain control characters, and
     * must not start with `muon.` or `standard.`.
     */
    readonly id: string;
    /** User-visible command label. */
    readonly label: string;
    /**
     * Whether the command can be selected.
     *
     * @defaultValue `true`
     */
    readonly enabled?: boolean;
  }

  /** Checkbox command item inserted into a muon browser system tray menu. */
  interface MuonBrowserTrayCheckboxMenuItem {
    /** Checkbox item type. */
    readonly type: "checkbox";
    /**
     * Application command id.
     *
     * @remarks Must be non-empty, must not contain control characters, and
     * must not start with `muon.` or `standard.`.
     */
    readonly id: string;
    /** User-visible command label. */
    readonly label: string;
    /**
     * Whether the command can be selected.
     *
     * @defaultValue `true`
     */
    readonly enabled?: boolean;
    /**
     * Whether the item is checked.
     *
     * @defaultValue `false`
     */
    readonly checked?: boolean;
  }

  /** Radio command item inserted into a muon browser system tray menu. */
  interface MuonBrowserTrayRadioMenuItem {
    /** Radio item type. */
    readonly type: "radio";
    /**
     * Application command id.
     *
     * @remarks Must be non-empty, must not contain control characters, and
     * must not start with `muon.` or `standard.`.
     */
    readonly id: string;
    /** User-visible command label. */
    readonly label: string;
    /**
     * Whether the command can be selected.
     *
     * @defaultValue `true`
     */
    readonly enabled?: boolean;
    /**
     * Whether the item is checked.
     *
     * @defaultValue `false`
     */
    readonly checked?: boolean;
  }

  /** Separator inserted into a muon browser system tray menu. */
  interface MuonBrowserTraySeparatorMenuItem {
    /** Separator item type. */
    readonly type: "separator";
  }

  /** Item inserted into a muon browser system tray menu. */
  type MuonBrowserTrayMenuItem =
    | MuonBrowserTrayCommandMenuItem
    | MuonBrowserTrayCheckboxMenuItem
    | MuonBrowserTrayRadioMenuItem
    | MuonBrowserTraySeparatorMenuItem;

  /** Options used when creating a muon browser system tray item. */
  interface MuonBrowserTrayOptions {
    /**
     * Browser-scoped tray id.
     *
     * @remarks When omitted, muon generates and returns a unique id.
     */
    readonly id?: string;
    /**
     * Tray icon asset path.
     *
     * @remarks Accepts `asset://main/...` URLs or `main`-relative asset paths.
     * Native tray icons accept PNG icons. Omit to follow the current title bar
     * icon.
     */
    readonly icon?: string;
    /** Tooltip text shown by the platform shell when supported. */
    readonly tooltip?: string | null;
    /** Initial tray menu items. */
    readonly menu?: readonly MuonBrowserTrayMenuItem[];
  }

  /** Primary or secondary activation event from a muon browser system tray item. */
  interface MuonBrowserTrayActivationEvent {
    /** Event type. */
    readonly type: "activate" | "secondaryActivate";
    /** Browser-scoped tray id. */
    readonly trayId: string;
    /** Screen X coordinate provided by the platform shell. */
    readonly x: number;
    /** Screen Y coordinate provided by the platform shell. */
    readonly y: number;
  }

  /** Menu command event from a muon browser system tray item. */
  interface MuonBrowserTrayMenuEvent {
    /** Event type. */
    readonly type: "menu";
    /** Browser-scoped tray id. */
    readonly trayId: string;
    /** Application command id selected by the user. */
    readonly id: string;
    /** Current checked state for checkbox and radio menu items. */
    readonly checked: boolean;
  }

  /** Event emitted by a muon browser system tray item. */
  type MuonBrowserTrayEvent =
    MuonBrowserTrayActivationEvent | MuonBrowserTrayMenuEvent;

  /** Data supplied by an external application. Never navigate to a URL implicitly. */
  interface MuonActivationEvent {
    /** Stable across reloads until acknowledgment in this process. */
    readonly eventId: string;
    /** User operation that launched or reactivated this application. */
    readonly type: "open-files" | "open-url" | "share";
    /** Untrusted title offered by the sender. */
    readonly title?: string;
    /** Shared plain text. */
    readonly text?: string;
    /** Untrusted custom URL when opening a link. */
    readonly url?: string;
    /** Read-only grants scoped to the receiving page. */
    readonly documents: readonly MuonDocument[];
    /** At least one document is unavailable and may require selection. */
    readonly unavailable?: boolean;
  }

  /** OS sharing support. */
  interface MuonShareApi {
    /** @returns Separate capabilities for sending and receiving. */
    getCapabilities(): Promise<{
      send: MuonFeatureSupport;
      receive: MuonFeatureSupport;
    }>;
    /**
     * @param options Optional title, plain text and app-local file paths.
     * @returns Confirmation that the chooser opened. Completion by another app is unknown.
     */
    send(options: {
      title?: string;
      text?: string;
      files?: readonly string[];
    }): Promise<{ status: "opened" }>;
  }

  /** Launch requests independent of local notification interactions. */
  interface MuonActivationApi {
    /** @returns Declared operations, dispatch support and retention across process restarts. */
    getCapabilities(): Promise<{
      openFiles: MuonFeatureSupport;
      openUrl: MuonFeatureSupport;
      whileRunning: MuonFeatureSupport;
      launch: MuonFeatureSupport;
      persistence: MuonFeatureSupport;
    }>;
    /** @returns All unacknowledged requests. */
    getPendingEvents(): Promise<readonly MuonActivationEvent[]>;
    /** @param eventId Request that the application has handled. */
    acknowledgeEvent(eventId: string): Promise<void>;
    /**
     * @param listener Receives pending and subsequently arriving events.
     * @returns A subscription that stops on close or navigation.
     */
    watchEvents(
      listener: (event: MuonActivationEvent) => void,
    ): Promise<AsyncDisposable & { close(): Promise<void> }>;
  }

  /** Aggregated observable window state. Null means unknown. */
  interface MuonAppState {
    /** Whether any application window is visible. */
    readonly foreground: boolean | null;
    /** Whether any window is active. */
    readonly active: boolean | null;
    /** Number of application windows. */
    readonly windowCount: number | null;
    /** Number of visible, non-minimized windows. */
    readonly visibleWindowCount: number | null;
  }

  /** Lifecycle observations with no guarantee of a final shutdown event. */
  interface MuonAppApi {
    /** @returns The latest aggregate state. */
    getState(): Promise<MuonAppState>;
    /** @returns Lifecycle events available on this platform. */
    getCapabilities(): Promise<
      Record<"resumed" | "suspending" | "memoryPressure", boolean>
    >;
    /**
     * @param listener Receives the initial state and subsequent notifications.
     * @returns A subscription scoped to the current page.
     */
    watchState(
      listener: (event: {
        readonly type: "changed" | "resumed" | "suspending" | "memoryPressure";
        readonly state: MuonAppState;
      }) => void,
    ): Promise<AsyncDisposable & { close(): Promise<void> }>;
  }

  /** Receives muon browser system tray activation and menu events. */
  type MuonBrowserTrayEventHandler = (event: MuonBrowserTrayEvent) => void;

  /** Browser and native window operations for the current muon window. */
  interface MuonBrowserApi {
    /** @returns File drag support independently for each direction. */
    getFileDragCapabilities(): Promise<{
      receive: MuonFeatureSupport;
      send: MuonFeatureSupport;
    }>;
    /**
     * Receive confirmed OS file drops as read-only document references.
     * @param listener Receives document references and viewport coordinates in CSS pixels.
     * @param options Explicit authorized filesystem functions for copying in validate mode.
     * @returns A page-owned subscription. Closing it leaves previously received files available.
     */
    watchFileDrops(
      listener: (event: {
        readonly documents: readonly MuonDocument[];
        readonly x: number;
        readonly y: number;
      }) => void,
      options?: { fs?: Pick<MuonFsApi, "writeFile" | "copyFile" | "unlink"> },
    ): Promise<AsyncDisposable & { close(): Promise<void> }>;
    /**
     * Reload the current page.
     *
     * @returns A promise that resolves after the reload request is submitted.
     * @remarks The page context can be destroyed by navigation before callers
     * can observe promise settlement.
     */
    readonly reload: () => Promise<void>;
    /**
     * Reload the current page while ignoring cached data.
     *
     * @returns A promise that resolves after the hard reload request is submitted.
     * @remarks The page context can be destroyed by navigation before callers
     * can observe promise settlement.
     */
    readonly hardReload: () => Promise<void>;
    /**
     * Toggle fullscreen mode for the current browser window.
     *
     * @returns A promise that resolves when the fullscreen toggle is requested.
     */
    readonly toggleFullscreen: () => Promise<void>;
    /**
     * Enter fullscreen mode for the current browser window.
     *
     * @returns A promise that resolves when fullscreen mode is requested.
     */
    readonly enterFullscreen: () => Promise<void>;
    /**
     * Exit fullscreen mode for the current browser window.
     *
     * @returns A promise that resolves when leaving fullscreen is requested.
     */
    readonly exitFullscreen: () => Promise<void>;
    /**
     * Increase the current page zoom level.
     *
     * @returns A promise that resolves when the zoom change is requested.
     */
    readonly zoomIn: () => Promise<void>;
    /**
     * Decrease the current page zoom level.
     *
     * @returns A promise that resolves when the zoom change is requested.
     */
    readonly zoomOut: () => Promise<void>;
    /**
     * Reset the current page zoom level.
     *
     * @returns A promise that resolves when the zoom reset is requested.
     */
    readonly resetZoom: () => Promise<void>;
    /**
     * Show the current browser window.
     *
     * @returns A promise that resolves when showing the window is requested.
     */
    readonly show: () => Promise<void>;
    /**
     * Hide the current browser window.
     *
     * @returns A promise that resolves when hiding the window is requested.
     */
    readonly hide: () => Promise<void>;
    /**
     * Focus and activate the current browser window.
     *
     * @returns A promise that resolves when focusing the window is requested.
     */
    readonly focus: () => Promise<void>;
    /**
     * Deactivate the current browser window.
     *
     * @returns A promise that resolves when blurring the window is requested.
     */
    readonly blur: () => Promise<void>;
    /**
     * Minimize the current browser window.
     *
     * @returns A promise that resolves when minimizing the window is requested.
     */
    readonly minimize: () => Promise<void>;
    /**
     * Maximize the current browser window.
     *
     * @returns A promise that resolves when maximizing the window is requested.
     */
    readonly maximize: () => Promise<void>;
    /**
     * Restore the current browser window from minimized or maximized state.
     *
     * @returns A promise that resolves when restoring the window is requested.
     */
    readonly restore: () => Promise<void>;
    /**
     * Return bounds for the current top-level muon window.
     *
     * @returns A promise for window bounds in DIP screen coordinates.
     * @remarks The bounds describe the top-level window, not just the browser
     * content area, and therefore include muon custom title bars or native
     * window frames when present.
     */
    readonly getWindowBounds: () => Promise<MuonWindowBounds>;
    /**
     * Request new bounds for the current top-level muon window.
     *
     * @param bounds - New window bounds in DIP screen coordinates.
     * @returns A promise that resolves when the bounds change is requested.
     * @remarks `x`, `y`, `width`, and `height` must be safe integers in the
     * signed 32-bit range. `width` and `height` must be greater than zero.
     * Wayland compositors may ignore or adjust requested position and size.
     */
    readonly setWindowBounds: (bounds: MuonWindowBounds) => Promise<void>;
    /**
     * Replace the current browser window's custom native context menu items.
     *
     * @param items - Command and separator items to insert.
     * @param handler - Optional callback for command selections.
     * @returns A promise that resolves when the registration is stored.
     * @remarks The registration is browser-scoped and is replaced by the next
     * call. It is cleared on main-frame navigation, browser close, or
     * `clearContextMenuItems()`.
     */
    readonly setContextMenuItems: (
      items: readonly MuonBrowserContextMenuItem[],
      handler?: MuonBrowserContextMenuHandler,
    ) => Promise<void>;
    /**
     * Clear custom native context menu items for the current browser window.
     *
     * @returns A promise that resolves when the registration is cleared.
     */
    readonly clearContextMenuItems: () => Promise<void>;
    /**
     * Create a browser-owned system tray item.
     *
     * @param options - Tray icon, tooltip, menu, and optional id.
     * @param handler - Optional callback for activation and menu events.
     * @returns A promise for the normalized or generated tray id.
     * @remarks The tray item is owned by the current browser. It is removed on
     * main-frame navigation, browser close, or `removeTray()`. Hidden initial
     * windows can create tray items while the browser stays alive.
     */
    readonly createTray: (
      options: MuonBrowserTrayOptions,
      handler?: MuonBrowserTrayEventHandler,
    ) => Promise<string>;
    /**
     * Replace menu items for a browser-owned system tray item.
     *
     * @param id - Browser-scoped tray id.
     * @param items - Command and separator items.
     * @param handler - Optional callback replacing the current tray handler.
     * @returns A promise that resolves when the menu is updated.
     */
    readonly setTrayMenu: (
      id: string,
      items: readonly MuonBrowserTrayMenuItem[],
      handler?: MuonBrowserTrayEventHandler,
    ) => Promise<void>;
    /**
     * Replace the icon for a browser-owned system tray item.
     *
     * @param id - Browser-scoped tray id.
     * @param iconPath - PNG icon asset path.
     * @returns A promise that resolves when the icon is updated.
     */
    readonly setTrayIcon: (id: string, iconPath: string) => Promise<void>;
    /**
     * Replace or clear the tooltip for a browser-owned system tray item.
     *
     * @param id - Browser-scoped tray id.
     * @param tooltip - Tooltip text, or `null` to clear it.
     * @returns A promise that resolves when the tooltip is updated.
     */
    readonly setTrayTooltip: (
      id: string,
      tooltip: string | null,
    ) => Promise<void>;
    /**
     * Remove a browser-owned system tray item.
     *
     * @param id - Browser-scoped tray id.
     * @returns A promise that resolves when the tray item is removed.
     */
    readonly removeTray: (id: string) => Promise<void>;
    /**
     * Show or hide the current muon custom title bar.
     *
     * @param visible - Whether the title bar should be visible.
     * @returns A promise that resolves when the title bar visibility is requested.
     * @remarks Native title bars are not affected.
     */
    readonly setTitleBarVisibility: (visible: boolean) => Promise<void>;
    /**
     * Set or clear the current window title bar icon.
     *
     * @param path - Asset path for an icon, or `null` to clear the icon.
     * @returns A promise that resolves when the title bar icon is requested.
     * @remarks Accepts `asset://main/...` URLs or `main`-relative asset paths.
     * The icon is loaded from the configured muon asset storage. muon custom
     * title bars accept browser-displayable image formats. Native title bars
     * accept PNG icons only and reject other formats.
     */
    readonly setTitleBarIcon: (path: string | null) => Promise<void>;
    /**
     * Close the current browser window.
     *
     * @returns A promise that resolves after the close request is submitted.
     * @remarks Modal filesystem dialogs owned by this browser are aborted before
     * closing. The page context can be destroyed before callers can observe
     * promise settlement.
     */
    readonly close: () => Promise<void>;
    /**
     * Shut down the muon process.
     *
     * @param exitCode - Process exit code. Omit to use `0`.
     * @returns A promise that resolves after the shutdown request is submitted.
     */
    readonly shutdown: (exitCode?: number) => Promise<void>;
    /**
     * Recycle the muon process by requesting an automatic restart.
     *
     * @returns A promise that resolves after the recycle request is submitted.
     * @remarks The page context can be destroyed by process shutdown before
     * callers can observe promise settlement.
     */
    readonly recycle: () => Promise<void>;
  }

  /**
   * Filesystem operations exposed by the built-in muon filesystem plugin.
   *
   * @remarks Linux accepts local paths or GIO/GVfs URI values for filesystem
   * location arguments. Other platforms accept local filesystem paths.
   */
  interface MuonFsApi {
    /** @returns Backend support, independent of page and path permissions. */
    readonly getCapabilities: () => Promise<MuonFsCapabilities>;
    /**
     * Query the volume containing an existing directory.
     * @param directory - Directory path or supported URI.
     * @param options - Optional abort signal.
     * @returns A snapshot in bytes. This does not reserve space.
     */
    readonly getSpace: (
      directory: string,
      options?: MuonFsOperationOptions,
    ) => Promise<MuonFsSpace>;
    /**
     * Read a file as binary data.
     *
     * @param path - Filesystem path, or a URI on Linux, to read.
     * @param options - Optional read range and abort signal.
     * @returns A promise for an `ArrayBuffer` containing the selected bytes.
     * @remarks `options.position` and `options.length` must be non-negative
     * safe integers. The native per-operation limit is configured by the
     * internal plugin's `fs.readFile.maxBytes` string value and defaults to
     * 67108864 bytes (64 MiB). An explicit `length` above the limit rejects
     * before source access. When `length` is omitted, all bytes from `position`
     * through the end of the file must fit within the limit; muon never
     * silently truncates the result. When `position` is past the end of the
     * file, the returned buffer is empty. The limit applies only to `readFile`
     * and not to an aggregate of concurrent operations. `readTextFile` uses
     * its separate `fs.readTextFile.maxBytes` limit.
     */
    readonly readFile: (
      path: string,
      options?: MuonFsReadFileOptions,
    ) => Promise<ArrayBuffer>;
    /**
     * Write binary data to a file.
     *
     * @param path - Filesystem path, or a URI on Linux, to write.
     * @param data - Binary data to write.
     * @param options - Optional write offset and abort signal.
     * @returns A promise that resolves when the write completes.
     * @remarks Omitting `options.position` replaces the whole file. Supplying
     * `options.position` writes at that byte offset and creates the file when it
     * does not exist.
     */
    readonly writeFile: (
      path: string,
      data: BufferSource,
      options?: MuonFsWriteFileOptions,
    ) => Promise<void>;
    /**
     * Read a UTF-8 text file.
     *
     * @param path - Filesystem path, or a URI on Linux, to read.
     * @param encoding - Text encoding. Only `"utf8"` and `"utf-8"` are supported.
     * @param options - Optional abort signal.
     * @returns A promise for the decoded text.
     * @remarks The file must contain valid UTF-8 text without NUL bytes. The
     * native per-operation raw byte limit is configured by the internal
     * plugin's `fs.readTextFile.maxBytes` string value and defaults to 67108864
     * bytes (64 MiB). A source exactly at the limit is accepted; a larger
     * source rejects instead of being truncated or decoded. This limit is
     * independent from `fs.readFile.maxBytes` and does not aggregate concurrent
     * operations.
     */
    readonly readTextFile: (
      path: string,
      encoding: "utf8" | "utf-8",
      options?: MuonFsOperationOptions,
    ) => Promise<string>;
    /**
     * Write a UTF-8 text file.
     *
     * @param path - Filesystem path, or a URI on Linux, to write.
     * @param data - Text to write.
     * @param encoding - Text encoding. Only `"utf8"` and `"utf-8"` are supported.
     * @param options - Optional abort signal.
     * @returns A promise that resolves when the write completes.
     * @remarks The whole file is replaced.
     */
    readonly writeTextFile: (
      path: string,
      data: string,
      encoding: "utf8" | "utf-8",
      options?: MuonFsOperationOptions,
    ) => Promise<void>;
    /**
     * Return metadata for a path, following symbolic links.
     *
     * @param path - Filesystem path, or a URI on Linux, to inspect.
     * @param options - Optional abort signal.
     * @returns A promise for filesystem metadata.
     * @remarks Rejects when the path does not exist.
     */
    readonly stat: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<MuonFsStats>;
    /**
     * Return metadata for a path without following symbolic links.
     *
     * @param path - Filesystem path, or a URI on Linux, to inspect.
     * @param options - Optional abort signal.
     * @returns A promise for filesystem metadata.
     * @remarks A symbolic link is reported as type `"symlink"` instead of the
     * target entry type.
     */
    readonly lstat: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<MuonFsStats>;
    /**
     * Return whether a path exists.
     *
     * @param path - Filesystem path, or a URI on Linux, to check.
     * @param options - Optional abort signal.
     * @returns A promise for `true` when the path exists and can be inspected.
     * @remarks Filesystem errors are reported as `false`.
     */
    readonly exists: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<boolean>;
    /**
     * Return whether a path is accessible for the requested modes.
     *
     * @param path - Filesystem path, or a URI on Linux, to check.
     * @param options - Optional access modes and abort signal.
     * @returns A promise for `true` when all requested modes are allowed.
     * @remarks Omitting `options.mode` checks existence only. Permission checks
     * are based on filesystem permission bits.
     */
    readonly access: (
      path: string,
      options?: MuonFsAccessOptions,
    ) => Promise<boolean>;
    /**
     * Read directory entry names.
     *
     * @param path - Directory path, or a URI on Linux, to read.
     * @param options - Optional directory read options and abort signal.
     * @returns A promise for entry names relative to `path`.
     * @remarks This overload is selected when `withFileTypes` is omitted or false.
     */
    readdir(
      path: string,
      options?: MuonFsReadDirectoryOptions & { withFileTypes?: false },
    ): Promise<string[]>;
    /**
     * Read directory entries with metadata helpers.
     *
     * @param path - Directory path, or a URI on Linux, to read.
     * @param options - Directory read options with `withFileTypes: true`.
     * @returns A promise for directory entries with metadata helper methods.
     */
    readdir(
      path: string,
      options: MuonFsReadDirectoryOptions & { withFileTypes: true },
    ): Promise<MuonFsDirent[]>;
    /**
     * Create a directory.
     *
     * @param path - Directory path, or a URI on Linux, to create.
     * @param options - Optional recursive flag and abort signal.
     * @returns A promise that resolves when the directory is created.
     * @remarks With `recursive: false` or omitted, rejects if the path already
     * exists or a parent is missing.
     */
    readonly mkdir: (
      path: string,
      options?: MuonFsMakeDirectoryOptions,
    ) => Promise<void>;
    /**
     * Remove a file or directory.
     *
     * @param path - Filesystem path, or a URI on Linux, to remove.
     * @param options - Optional recursive, force, and abort options.
     * @returns A promise that resolves when removal completes.
     * @remarks Directories require `recursive: true`. `force: true` suppresses a
     * missing-path error.
     */
    readonly rm: (path: string, options?: MuonFsRemoveOptions) => Promise<void>;
    /**
     * Remove a file or symbolic link.
     *
     * @param path - File or symbolic link path, or a URI on Linux, to remove.
     * @param options - Optional abort signal.
     * @returns A promise that resolves when removal completes.
     * @remarks Rejects when `path` is a directory.
     */
    readonly unlink: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<void>;
    /**
     * Remove an empty directory.
     *
     * @param path - Directory path, or a URI on Linux, to remove.
     * @param options - Optional abort signal.
     * @returns A promise that resolves when the directory is removed.
     * @remarks Rejects when `path` is not an empty directory.
     */
    readonly rmdir: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<void>;
    /**
     * Rename or move a path.
     *
     * @param oldPath - Existing filesystem path, or a URI on Linux.
     * @param newPath - Destination filesystem path, or a URI on Linux.
     * @param options - Optional abort signal.
     * @returns A promise that resolves when the path is renamed.
     */
    readonly rename: (
      oldPath: string,
      newPath: string,
      options?: MuonFsOperationOptions,
    ) => Promise<void>;
    /**
     * Copy a regular file.
     *
     * @param source - Existing regular file path, or a URI on Linux.
     * @param destination - Destination file path, or a URI on Linux.
     * @param options - Overwrite flag, progress observer and abort signal.
     * @returns A promise that resolves when the copy completes.
     * @remarks Rejects when `source` is not a regular file. Existing
     * destinations are replaced unless `options.overwrite` is false.
     */
    readonly copyFile: (
      source: string,
      destination: string,
      options?: MuonFsCopyFileOptions,
    ) => Promise<void>;
    /**
     * Append binary data to a file.
     *
     * @param path - Filesystem path, or a URI on Linux, to append to.
     * @param data - Binary data to append.
     * @param options - Optional abort signal.
     * @returns A promise that resolves when append completes.
     * @remarks Creates the file when it does not exist.
     */
    readonly appendFile: (
      path: string,
      data: BufferSource,
      options?: MuonFsOperationOptions,
    ) => Promise<void>;
    /**
     * Append UTF-8 text to a file.
     *
     * @param path - Filesystem path, or a URI on Linux, to append to.
     * @param data - Text to append.
     * @param encoding - Text encoding. Only `"utf8"` and `"utf-8"` are supported.
     * @param options - Optional abort signal.
     * @returns A promise that resolves when append completes.
     * @remarks Creates the file when it does not exist.
     */
    readonly appendTextFile: (
      path: string,
      data: string,
      encoding: "utf8" | "utf-8",
      options?: MuonFsOperationOptions,
    ) => Promise<void>;
    /** Truncate or extend a file. */
    readonly truncate: {
      /**
       * Truncate or extend a file to the requested byte length.
       *
       * @param path - File path, or a URI on Linux, to resize.
       * @param length - Target byte length. Omit to truncate to zero bytes.
       * @param options - Optional abort signal.
       * @returns A promise that resolves when the file size is updated.
       * @remarks `length` must be a non-negative safe integer.
       */
      (
        path: string,
        length?: number,
        options?: MuonFsOperationOptions,
      ): Promise<void>;
      /**
       * Truncate a file to zero bytes using operation options as the second argument.
       *
       * @param path - File path, or a URI on Linux, to resize.
       * @param options - Optional abort signal.
       * @returns A promise that resolves when the file is truncated to zero bytes.
       */
      (path: string, options: MuonFsOperationOptions): Promise<void>;
    };
    /**
     * Resolve a path to its canonical absolute path.
     *
     * @param path - Filesystem path, or a URI on Linux, to resolve.
     * @param options - Optional abort signal.
     * @returns A promise for the canonical absolute path.
     * @remarks Rejects when the path or a path component does not exist.
     */
    readonly realpath: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<string>;
    /**
     * Read the target of a symbolic link.
     *
     * @param path - Symbolic link path, or a URI on Linux, to inspect.
     * @param options - Optional abort signal.
     * @returns A promise for the symbolic link target path.
     */
    readonly readlink: (
      path: string,
      options?: MuonFsOperationOptions,
    ) => Promise<string>;
    /** Create a symbolic link. */
    readonly symlink: {
      /**
       * Create a symbolic link.
       *
       * @param target - Link target path string.
       * @param path - Symbolic link path, or a URI on Linux, to create.
       * @param type - Symbolic link kind. Omit to create a file link.
       * @param options - Optional abort signal.
       * @returns A promise that resolves when the link is created.
       * @remarks `"dir"` and `"junction"` create a directory link. On Linux,
       * only `path` is interpreted as a path-or-URI location; `target` is the
       * symlink target string.
       */
      (
        target: string,
        path: string,
        type?: MuonFsSymlinkType,
        options?: MuonFsOperationOptions,
      ): Promise<void>;
      /**
       * Create a file symbolic link using operation options as the third argument.
       *
       * @param target - Link target path string.
       * @param path - Symbolic link path, or a URI on Linux, to create.
       * @param options - Optional abort signal.
       * @returns A promise that resolves when the link is created.
       * @remarks On Linux, only `path` is interpreted as a path-or-URI
       * location; `target` is the symlink target string.
       */
      (
        target: string,
        path: string,
        options: MuonFsOperationOptions,
      ): Promise<void>;
    };
    /**
     * Watch a path for changes until the returned watcher is closed.
     *
     * @param path - File or directory path, or a URI on Linux, to watch.
     * @param listener - Listener invoked for change, rename, and error events.
     * @param options - Optional abort signal.
     * @returns A promise for a watcher handle.
     * @remarks muon currently watches by polling snapshots. Listener exceptions
     * and rejected promises are ignored. Aborting before the watcher is created
     * rejects; aborting after creation closes the watcher. A renderer V8
     * context can hold up to 16 active filesystem watchers.
     */
    readonly watch: (
      path: string,
      listener: MuonFsWatchListener,
      options?: MuonFsOperationOptions,
    ) => Promise<MuonFsWatcher>;
    /** Native filesystem dialogs exposed by the built-in muon filesystem plugin. */
    readonly dialogs: MuonFsDialogsApi;
  }

  /** Native filesystem dialogs exposed by the built-in muon filesystem plugin. */
  interface MuonFsDialogsApi {
    /**
     * Show a native file open dialog and return the selected local path or URI.
     *
     * @param options - Optional native dialog options and abort signal.
     * @returns A promise for the selected path or URI, or `null` when canceled.
     * @remarks GTK can return URI values when `options.gtk.localOnly` is false.
     */
    readonly selectFile: (
      options?: MuonFsOpenDialogOptions,
    ) => Promise<string | null>;
    /**
     * Show a native multi-file open dialog and return selected local paths or URIs.
     *
     * @param options - Optional native dialog options and abort signal.
     * @returns A promise for selected paths or URIs, or an empty array when canceled.
     * @remarks GTK can return URI values when `options.gtk.localOnly` is false.
     */
    readonly selectFiles: (
      options?: MuonFsOpenDialogOptions,
    ) => Promise<string[]>;
    /**
     * Show a native directory selection dialog and return the selected local path or URI.
     *
     * @param options - Optional native dialog options and abort signal.
     * @returns A promise for the selected path or URI, or `null` when canceled.
     * @remarks GTK can return URI values when `options.gtk.localOnly` is false.
     */
    readonly selectDirectory: (
      options?: MuonFsOpenDialogOptions,
    ) => Promise<string | null>;
    /**
     * Show a native multi-directory selection dialog and return selected local paths or URIs.
     *
     * @param options - Optional native dialog options and abort signal.
     * @returns A promise for selected paths or URIs, or an empty array when canceled.
     * @remarks GTK can return URI values when `options.gtk.localOnly` is false.
     */
    readonly selectDirectories: (
      options?: MuonFsOpenDialogOptions,
    ) => Promise<string[]>;
    /**
     * Show a native save dialog and return the selected local path or URI.
     *
     * @param options - Optional native dialog options and abort signal.
     * @returns A promise for the selected path or URI, or `null` when canceled.
     * @remarks The dialog only returns a path or URI; it does not create or
     * overwrite the file.
     */
    readonly selectSaveFile: (
      options?: MuonFsSaveDialogOptions,
    ) => Promise<string | null>;
  }

  /** Options shared by built-in filesystem operations. */
  interface MuonFsOperationOptions {
    /**
     * Signal used to abort the filesystem operation.
     *
     * @remarks If the signal is already aborted, the operation rejects with the
     * signal reason or an `AbortError`. If it aborts while the operation is
     * pending, muon requests native cancellation when possible.
     * @defaultValue No abort signal.
     */
    readonly signal?: AbortSignal;
  }

  /** Options for reading a binary file. */
  interface MuonFsReadFileOptions extends MuonFsOperationOptions {
    /**
     * Byte offset where reading starts.
     *
     * @remarks Must be a non-negative safe integer.
     * @defaultValue `0`
     */
    readonly position?: number;
    /**
     * Maximum number of bytes to read.
     *
     * @remarks Must be a non-negative safe integer and no greater than the
     * configured `fs.readFile.maxBytes` limit. Omit to request all bytes through
     * the end of the file; the operation rejects instead of truncating when the
     * remaining byte count exceeds that limit.
     * @defaultValue Reads through the end of the file when the result is within
     * the configured limit.
     */
    readonly length?: number;
  }

  /** Options for writing a binary file. */
  interface MuonFsWriteFileOptions extends MuonFsOperationOptions {
    /**
     * Byte offset where writing starts.
     *
     * @remarks Must be a non-negative safe integer. Omit to replace the whole file.
     * @defaultValue Replaces the whole file.
     */
    readonly position?: number;
  }

  /** Access modes checked by muon filesystem access. */
  type MuonFsAccessMode = "read" | "write" | "execute";

  /** Options for checking path accessibility. */
  interface MuonFsAccessOptions extends MuonFsOperationOptions {
    /**
     * Requested access modes.
     *
     * @remarks Omit to check only existence. Every listed mode must be allowed
     * for `access()` to return true.
     * @defaultValue Checks existence only.
     */
    readonly mode?: readonly MuonFsAccessMode[];
  }

  /** Options for reading a directory. */
  interface MuonFsReadDirectoryOptions extends MuonFsOperationOptions {
    /**
     * Return entries with metadata helpers instead of names.
     *
     * @remarks Use `true` to select the `MuonFsDirent[]` overload.
     * @defaultValue `false`
     */
    readonly withFileTypes?: boolean;
  }

  /** Options for creating a directory. */
  interface MuonFsMakeDirectoryOptions extends MuonFsOperationOptions {
    /**
     * Create parent directories as needed.
     *
     * @defaultValue `false`
     */
    readonly recursive?: boolean;
  }

  /** Options for removing a path. */
  interface MuonFsRemoveOptions extends MuonFsOperationOptions {
    /**
     * Remove directory trees recursively.
     *
     * @defaultValue `false`
     */
    readonly recursive?: boolean;
    /**
     * Do not fail when the path is missing.
     *
     * @defaultValue `false`
     */
    readonly force?: boolean;
  }

  /** Availability of one feature, independent of current permissions. */
  interface MuonFeatureSupport {
    /** Whether the implementation and environment support the feature. */
    readonly state: "supported" | "unsupported" | "unknown";
    /** Diagnostic reason, when known. */
    readonly reason: string | null;
  }

  /** Filesystem features the backend can provide. */
  interface MuonFsCapabilities {
    /** Native byte counts for copies. */
    readonly copyProgress: MuonFeatureSupport;
    /** Interrupting a copy in progress. */
    readonly copyCancellation: MuonFeatureSupport;
    /** Volume capacity queries. */
    readonly space: MuonFeatureSupport;
  }

  /** Byte counts for the selected filesystem. */
  interface MuonFsSpace {
    /** Volume capacity, or null if unavailable. */
    readonly total: bigint | null;
    /** Bytes currently available to the caller, or null if unavailable. */
    readonly available: bigint | null;
  }

  /** Progress snapshot of a native copy. */
  interface MuonCopyProgress {
    /** Number of bytes copied. */
    readonly transferred: bigint;
    /** Expected byte count, or null if unknown. */
    readonly total: bigint | null;
  }

  /** Options for copying a regular file. */
  interface MuonFsCopyFileOptions extends MuonFsOperationOptions {
    /** Receives coalesced native byte counts while the copy is active. */
    readonly onProgress?: (progress: MuonCopyProgress) => void;
    /**
     * Replace an existing destination file.
     *
     * @defaultValue `true`
     */
    readonly overwrite?: boolean;
  }

  /** File type filter shown in native file dialogs. */
  interface MuonFsDialogFilter {
    /** Human-readable filter name. */
    readonly name: string;
    /**
     * File extensions accepted by this filter.
     *
     * @remarks Entries may be plain extensions such as "png", dotted
     * extensions such as ".png", wildcard patterns such as "*.png", or "*".
     */
    readonly extensions: readonly string[];
  }

  /** GTK-specific native dialog options. */
  interface MuonFsGtkDialogOptions {
    /**
     * Restrict selection to local files.
     *
     * @remarks GTK/GVfs locations can return URI values when this is false.
     * @defaultValue `false`
     */
    readonly localOnly?: boolean;
    /**
     * Allow creating folders from save and folder chooser dialogs.
     *
     * @remarks Applies only when supported by the GTK backend.
     * @defaultValue `true`
     */
    readonly createFolders?: boolean;
    /**
     * Additional GTK MIME type filters.
     *
     * @remarks Entries must be non-empty strings.
     * @defaultValue No additional MIME type filters.
     */
    readonly mimeTypes?: readonly string[];
  }

  /** Win32-specific native dialog options. */
  interface MuonFsWin32DialogOptions {
    /**
     * Force selections to filesystem-backed shell items.
     *
     * @defaultValue `true`
     */
    readonly forceFilesystem?: boolean;
    /**
     * Return shortcut/link items themselves instead of their targets.
     *
     * @defaultValue `false`
     */
    readonly noDereferenceLinks?: boolean;
    /**
     * Do not add selected locations to the recent documents list.
     *
     * @defaultValue `false`
     */
    readonly dontAddToRecent?: boolean;
    /**
     * Allow paths that do not pass normal shell validation.
     *
     * @defaultValue `false`
     */
    readonly noValidate?: boolean;
    /**
     * Restrict typed filenames to the configured file types.
     *
     * @defaultValue `false`
     */
    readonly strictFileTypes?: boolean;
    /**
     * Require selected paths to exist.
     *
     * @defaultValue `false`
     */
    readonly pathMustExist?: boolean;
    /**
     * Require selected files to exist.
     *
     * @defaultValue `false`
     */
    readonly fileMustExist?: boolean;
  }

  /** Common options for native filesystem dialogs. */
  interface MuonFsDialogOptions extends MuonFsOperationOptions {
    /**
     * Dialog title.
     *
     * @defaultValue The native backend default title.
     */
    readonly title?: string;
    /**
     * Initial path or URI shown by the dialog.
     *
     * @remarks GTK accepts GVfs URI values when gtk.localOnly is false.
     * @defaultValue No explicit initial path.
     */
    readonly defaultPath?: string;
    /**
     * Accept button label.
     *
     * @defaultValue The native backend default button label.
     */
    readonly buttonLabel?: string;
    /**
     * Whether to disable the calling browser view while the dialog is open.
     *
     * @defaultValue `true`
     */
    readonly modal?: boolean;
    /**
     * Show hidden files when supported by the backend.
     *
     * @defaultValue `false`
     */
    readonly showHidden?: boolean;
    /**
     * File filters shown by the dialog.
     *
     * @remarks Every filter requires a non-empty name and at least one extension.
     * @defaultValue No file filters.
     */
    readonly filters?: readonly MuonFsDialogFilter[];
    /**
     * GTK-specific dialog flags.
     *
     * @defaultValue GTK option defaults.
     */
    readonly gtk?: MuonFsGtkDialogOptions;
    /**
     * Win32-specific dialog flags.
     *
     * @defaultValue Win32 option defaults.
     */
    readonly win32?: MuonFsWin32DialogOptions;
  }

  /** Options for open and directory selection dialogs. */
  interface MuonFsOpenDialogOptions extends MuonFsDialogOptions {}

  /** Options for save file dialogs. */
  interface MuonFsSaveDialogOptions extends MuonFsDialogOptions {
    /**
     * Initial file name shown by the save dialog.
     *
     * @defaultValue No explicit initial file name.
     */
    readonly defaultName?: string;
    /**
     * Ask before replacing an existing file.
     *
     * @defaultValue `true`
     */
    readonly confirmOverwrite?: boolean;
  }

  /** Filesystem entry type reported by muon. */
  type MuonFsEntryType =
    | "file"
    | "directory"
    | "symlink"
    | "blockDevice"
    | "characterDevice"
    | "fifo"
    | "socket"
    | "other";

  /** Metadata returned for filesystem entries. */
  interface MuonFsStats {
    /** Entry type. */
    readonly type: MuonFsEntryType;
    /** Entry size in bytes for regular files, otherwise zero. */
    readonly size: number;
    /** Last modification time as milliseconds since the Unix epoch. */
    readonly mtimeMs: number;
    /** Whether no write permission bits are set. */
    readonly readonly: boolean;
    /**
     * Return whether this entry is a regular file.
     *
     * @returns `true` when `type` is `"file"`.
     */
    readonly isFile: () => boolean;
    /**
     * Return whether this entry is a directory.
     *
     * @returns `true` when `type` is `"directory"`.
     */
    readonly isDirectory: () => boolean;
    /**
     * Return whether this entry is a symbolic link.
     *
     * @returns `true` when `type` is `"symlink"`.
     */
    readonly isSymbolicLink: () => boolean;
  }

  /** Directory entry with metadata helpers. */
  interface MuonFsDirent extends MuonFsStats {
    /** Entry name relative to the listed directory. */
    readonly name: string;
  }

  /** Symbolic link creation mode. */
  type MuonFsSymlinkType = "file" | "dir" | "junction";

  /** Filesystem watch event delivered to a watch listener. */
  interface MuonFsWatchEvent {
    /** Event kind. */
    readonly eventType: "rename" | "change" | "error";
    /** Changed entry name, or null for the watched path itself. */
    readonly filename: string | null;
    /** Error message when eventType is error. */
    readonly message?: string;
  }

  /**
   * Listener invoked for filesystem watch events.
   *
   * @param event - Watch event emitted by muon.
   * @returns Ignored by muon. Rejected promises are ignored.
   */
  type MuonFsWatchListener = (event: MuonFsWatchEvent) => void | Promise<void>;

  /** Active filesystem watcher. */
  interface MuonFsWatcher {
    /**
     * Stop watching.
     *
     * @returns A promise that resolves after the watcher is closed.
     * @remarks Calling `close()` more than once is allowed.
     */
    readonly close: () => Promise<void>;
  }

  /** Runtime metadata for the current muon process. */
  type MuonRuntimeInfo = MuonDesktopRuntimeInfo | MuonAndroidRuntimeInfo;

  /** Runtime metadata reported by the desktop CEF backend. */
  interface MuonDesktopRuntimeInfo {
    /** Selects the desktop CEF arm of MuonRuntimeInfo. */
    readonly backend: "cef";
    /** Runtime package name. */
    readonly name: string;
    /** Native executable file name included in the runtime payload. */
    readonly executableName: string;
    /** muon runtime target name. */
    readonly target: string;
    /** Internal CEF target name used for catalog lookup. */
    readonly cefTarget: string;
    /** muon-core build identity. */
    readonly muonCore: MuonCoreRuntimeInfo;
    /** CEF build selected when muon-core was built. */
    readonly cefReference: MuonCefReferenceInfo;
    /** CEF build loaded by the current process. */
    readonly cefRuntime: MuonCefRuntimeInfo;
    /** Runtime payload entries copied with muon-core. */
    readonly corePayload: readonly string[];
  }

  /** Runtime metadata reported by the Android WebView backend. */
  interface MuonAndroidRuntimeInfo {
    /** Selects the Android WebView arm of MuonRuntimeInfo. */
    readonly backend: "android-webview";
    /** Android operating-system identifier. */
    readonly os: "android";
    /** User-visible Android release string. */
    readonly osVersion: string;
    /** Android SDK level running this application process. */
    readonly apiLevel: number;
    /** Primary ABI selected for this process. */
    readonly abi: string;
    /** Android application package name. */
    readonly applicationId: string;
    /** Android application version name. */
    readonly applicationVersion: string;
    /** Package providing WebView to this process. */
    readonly webViewPackage: string;
    /** Version of the WebView provider package. */
    readonly webViewVersion: string;
  }

  /** muon-core build identity. */
  interface MuonCoreRuntimeInfo {
    /** muon-core package version embedded at build time. */
    readonly version: string;
    /** Git commit hash embedded at build time. */
    readonly gitCommitHash: string;
    /** Build date embedded at build time. */
    readonly buildDate: string;
    /** Git commit date embedded at build time. */
    readonly gitCommitDate: string;
  }

  /** CEF build selected when muon-core was built. */
  interface MuonCefReferenceInfo {
    /** CEF binary distribution version. */
    readonly version: string;
    /** CEF binary distribution kind. */
    readonly distribution: string;
    /** Stable CEF API version used by muon-core. */
    readonly apiVersion: number;
    /** Platform API hash for the selected CEF API version. */
    readonly apiHash: string;
    /** Downloadable CEF artifact metadata. */
    readonly artifact: MuonCefArtifactInfo;
  }

  /** CEF artifact metadata used by muon prepare. */
  interface MuonCefArtifactInfo {
    /** CEF archive file name. */
    readonly fileName: string;
    /** CEF archive download URL. */
    readonly url: string;
    /** Expected SHA-1 digest for the CEF archive. */
    readonly sha1: string;
    /** Expected CEF archive size in bytes. */
    readonly size: number;
  }

  /** CEF build loaded by the current muon process. */
  interface MuonCefRuntimeInfo {
    /** Runtime CEF version reported by libcef. */
    readonly version: string;
    /** Runtime CEF API version configured by libcef. */
    readonly apiVersion: number;
    /** Runtime platform API hash for the configured CEF API version. */
    readonly apiHash: string;
  }

  /** Environment information exposed by muon. */
  interface MuonEnvironmentsApi {
    /**
     * Return the merged application configuration from muon config files.
     *
     * @returns A promise for a copy of the application string key-value map.
     */
    readonly getConfigValues: () => Promise<Record<string, string>>;
    /**
     * Return the current process environment variables.
     *
     * @returns A promise for a key-value map of environment variables.
     */
    readonly getVariables: () => Promise<Record<string, string>>;
    /**
     * Return the command line captured when the current muon process started.
     *
     * @returns A promise for the process command line, including `argv[0]` when available.
     */
    readonly getCommandLine: () => Promise<string[]>;
    /**
     * Return the native muon process id.
     *
     * @returns A promise for the current process id.
     */
    readonly getProcessId: () => Promise<number>;
    /**
     * Return runtime metadata for the current muon process.
     *
     * @returns A promise for backend-specific runtime metadata.
     */
    readonly getRuntimeInfo: () => Promise<MuonRuntimeInfo>;
    /**
     * Return whether login automatically displays this application's UI.
     *
     * @returns The saved UI preference, or `undefined` for an unsupported launch source.
     * @remarks Service residency is configured independently with `services.setAutostart`.
     * The OS login entry is retained while UI auto-display or any service autostart is enabled.
     */
    readonly getAutostart: () => Promise<boolean | undefined>;
    /**
     * Configure automatic UI display at the next user login.
     *
     * @param enabled - Whether login should display the UI.
     * @returns A promise that resolves after the UI preference is saved.
     * @remarks Service residency and the current UI lifetime are independent of this preference.
     */
    readonly setAutostart: (enabled: boolean) => Promise<void>;
  }

  /** Child process execution operations exposed by muon. */
  interface MuonExecutorApi {
    /**
     * Spawn a child process without invoking a shell.
     *
     * @param options - Process launch options.
     * @returns A promise for the started child process handle.
     * @remarks The returned process handle controls stdin, termination, and
     * completion observation. Use `wait()` to receive the exit result.
     */
    readonly spawn: (
      options: MuonExecutorSpawnOptions,
    ) => Promise<MuonExecutorProcess>;
    /**
     * Load a native dynamic library for ad-hoc FFI calls.
     *
     * @param path - Path or platform loader name for the library.
     * @returns A promise for the loaded library handle.
     * @remarks Calls made through the returned handle are executed on temporary
     * worker threads. Pointer values are opaque and are not owned by muon.
     */
    readonly loadLibrary: (path: string) => Promise<MuonAdhocLibrary>;
    /** Native `void` type descriptor. */
    readonly voidType: MuonAdhocType<void>;
    /** Native `bool` type descriptor. */
    readonly boolType: MuonAdhocType<boolean>;
    /** Native signed 8-bit integer type descriptor. */
    readonly int8Type: MuonAdhocType<number>;
    /** Native unsigned 8-bit integer type descriptor. */
    readonly uint8Type: MuonAdhocType<number>;
    /** Native signed 16-bit integer type descriptor. */
    readonly int16Type: MuonAdhocType<number>;
    /** Native unsigned 16-bit integer type descriptor. */
    readonly uint16Type: MuonAdhocType<number>;
    /** Native signed 32-bit integer type descriptor. */
    readonly int32Type: MuonAdhocType<number>;
    /** Native unsigned 32-bit integer type descriptor. */
    readonly uint32Type: MuonAdhocType<number>;
    /** Native signed 64-bit integer type descriptor. */
    readonly int64Type: MuonAdhocType<MuonAdhocIntegerValue>;
    /** Native unsigned 64-bit integer type descriptor. */
    readonly uint64Type: MuonAdhocType<MuonAdhocIntegerValue>;
    /** Native 32-bit floating-point type descriptor. */
    readonly float32Type: MuonAdhocType<number>;
    /** Native 64-bit floating-point type descriptor. */
    readonly float64Type: MuonAdhocType<number>;
    /** Native UTF-8 string pointer type descriptor. */
    readonly stringType: MuonAdhocType<string | null>;
    /** Native pointer type descriptor. */
    readonly pointerType: MuonAdhocType<MuonNativePointer | null>;
    /** Native mutable byte buffer view type descriptor. */
    readonly bufferViewType: MuonAdhocType<Uint8Array>;
    /** Native `size_t` type descriptor. */
    readonly usizeType: MuonAdhocType<MuonAdhocIntegerValue>;
  }

  /** Integer value accepted by ad-hoc native calls. */
  type MuonAdhocIntegerValue = number | bigint | string;

  /** Opaque native pointer value returned by ad-hoc native calls. */
  interface MuonNativePointer {
    /** Decimal string representation of the native address. */
    readonly value: string;
    /**
     * Return the decimal string representation of the native address.
     *
     * @returns The native address as a decimal string.
     */
    readonly toString: () => string;
  }

  /** Type descriptor used by ad-hoc native signatures. */
  interface MuonAdhocType<TValue = unknown> {
    /** Stable type name consumed by the muon executor runtime. */
    readonly name: string;
  }

  /** Function signature used by ad-hoc native calls. */
  interface MuonAdhocSignature {
    /** Native argument type descriptors. */
    readonly argTypes: readonly MuonAdhocType[];
    /** Native return type descriptor. */
    readonly returnType: MuonAdhocType;
  }

  /** Dynamic library handle used by ad-hoc native calls. */
  interface MuonAdhocLibrary extends AsyncReleaseable {
    /**
     * Resolve a native function from the loaded library.
     *
     * @param name - Native symbol name.
     * @param signature - Native function signature.
     * @returns A promise for an async JavaScript proxy function.
     * @remarks The proxy function does not own pointer return values.
     */
    readonly getFunction: <T extends (...args: any[]) => Promise<unknown>>(
      name: string,
      signature: MuonAdhocSignature,
    ) => Promise<T>;
    /**
     * Release the native library handle.
     *
     * @returns A promise that resolves after in-flight calls finish and the
     * library is unloaded.
     */
    readonly release: () => Promise<void>;
  }

  /** Options for spawning a child process through muon. */
  interface MuonExecutorSpawnOptions {
    /**
     * Executable path or executable name resolved through `PATH`.
     *
     * @remarks Required, non-empty, and must not contain NUL.
     */
    readonly command: string;
    /**
     * Command line arguments passed as separate values.
     *
     * @remarks Values are not interpreted by a shell and must not contain NUL.
     * @defaultValue `[]`
     */
    readonly args?: readonly string[];
    /**
     * Detach the process tree from muon's lifecycle when the handle is released.
     *
     * @remarks When `false`, muon owns the process tree and terminates it after
     * the root process exits or when the handle, its context, or muon itself is
     * released. When `true`, those releases close muon's standard-I/O
     * connections and detach the process tree without sending it a termination
     * signal. Call `kill()` before releasing the handle to explicitly terminate
     * a daemon process tree.
     * @defaultValue `false`
     */
    readonly daemon?: boolean;
    /**
     * Receives stdout chunks as the child process writes them.
     *
     * @remarks When specified, `wait()` omits `stdout` from its result. The
     * callback receives a fresh `Uint8Array` for each chunk.
     */
    readonly onStdout?: (chunk: Uint8Array) => void;
    /**
     * Receives stderr chunks as the child process writes them.
     *
     * @remarks When specified, `wait()` omits `stderr` from its result. The
     * callback receives a fresh `Uint8Array` for each chunk.
     */
    readonly onStderr?: (chunk: Uint8Array) => void;
    /**
     * Working directory used for the child process.
     *
     * @remarks Must not contain NUL. On POSIX, failure to change directory makes
     * the child exit with code `126`.
     * @defaultValue The current process working directory.
     */
    readonly cwd?: string;
    /**
     * Environment variable overrides for the child process.
     *
     * @remarks Entries are merged with the current process environment. Keys
     * must be non-empty and must not contain `=` or NUL; values must not contain
     * NUL.
     * @defaultValue No environment overrides.
     */
    readonly env?: Record<string, string>;
  }

  /** Started child process handle. */
  interface MuonExecutorProcess extends AsyncReleaseable {
    /** Child process id. */
    readonly processId: number;
    /**
     * Write bytes to the child process stdin.
     *
     * @param data - UTF-8 text or raw bytes to write.
     * @returns A promise that resolves after the bytes are written.
     * @remarks Calls are processed in call order. Strings are UTF-8 encoded.
     */
    readonly writeStdin: (data: string | BufferSource) => Promise<void>;
    /**
     * Close child process stdin after all pending writes are processed.
     *
     * @returns A promise that resolves when stdin is closed.
     */
    readonly closeStdin: () => Promise<void>;
    /**
     * Wait for the child process to exit.
     *
     * @returns A promise for the completed child process result.
     * @remarks The same promise is reused for repeated calls. It resolves even
     * when the child exits with a non-zero exit code. Completion observes the
     * root process only. After it exits, descendants of a non-daemon process are
     * terminated, while descendants of a daemon process may continue running.
     * Waiting also releases the handle and therefore detaches a daemon process
     * tree.
     */
    readonly wait: () => Promise<MuonExecutorSpawnResult>;
    /**
     * Request process termination.
     *
     * @returns A promise that resolves when the termination request is issued.
     * @remarks Terminates the process tree for both daemon and non-daemon
     * processes. This operation is only available while the handle remains
     * connected.
     */
    readonly kill: () => Promise<void>;
    /**
     * Release the native handle.
     *
     * @returns A promise that resolves after release is requested.
     * @remarks For a non-daemon process, release terminates the process tree.
     * For a daemon process, release detaches the process tree without sending a
     * termination signal. In either mode, muon closes its standard-I/O
     * connections and callbacks; a surviving process can therefore observe EOF
     * or write failures.
     */
    readonly release: () => Promise<void>;
  }

  /** Completed child process result. */
  interface MuonExecutorSpawnResult {
    /** Child process id. */
    readonly processId: number;
    /** Child process exit code. */
    readonly exitCode: number;
    /** Captured stdout bytes when `onStdout` was not specified. */
    readonly stdout?: Uint8Array;
    /** Captured stderr bytes when `onStderr` was not specified. */
    readonly stderr?: Uint8Array;
  }
}
