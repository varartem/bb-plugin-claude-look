import {
  BRIDGE_INBOUND_REQUEST_METHODS,
  BRIDGE_JSON_RPC_ERRORS,
  BRIDGE_NOTIFICATION_METHODS,
  BRIDGE_REQUEST_METHODS,
  PROVIDER_BRIDGE_PROTOCOL_VERSION,
  THREAD_DELTA_GRAMMAR_V3,
  THREAD_DELTA_NOTIFICATION_METHOD,
  ZERO_TOKEN_USAGE,
  createBridgeIo,
  experimental_defineProviderBridge,
  runBridgeRequest,
  type ThreadDelta,
} from "@get-bb/plugin-sdk/provider-bridge";
import { ID } from "./id.js";
import { MODELS } from "./models.js";
import { scriptFor, type Step } from "./scripts.js";

/**
 * An agent that reads its answers from scripts.ts. It keeps to the protocol of
 * bb's provider bridge and does nothing else, so a run of the tests costs no
 * tokens and says the same every time.
 */
interface Session {
  threadId: string;
  providerThreadId: string;
  turns: number;
  timer: NodeJS.Timeout | null;
  isRunning: boolean;
  ask: (() => void) | null;
  /** What bb adds to the environment of the agent. */
  env: Record<string, string>;
}
type Id = string | number;
type Params = Record<string, any>;

const DATABASE = {
  id: "database",
  shortLabel: "Database",
  prompt: "Which database should the tests use?",
  options: [{ value: "sqlite", label: "SQLite", description: "In memory." }, { value: "postgres", label: "PostgreSQL", description: "In a container." }],
  multiSelect: false,
  allowFreeText: true,
  required: true,
};
/** In the words of the tool of bb's plugin "Ask User Question": the only questions with previews go through it. */
const THREE = [
  {
    header: "Delivery",
    question: "How should events be sent, so that none is lost when the other side is down?",
    multiSelect: false,
    options: [
      { label: "Outbox table (Recommended)", description: "The event is written in one transaction with the order, and a worker of its own sends it. More reliable, but there is a new table and a process to look after." },
      { label: "Celery with retries", description: "Easier to add, no new tables." },
      { label: "Leave it", description: "As it is now." },
    ],
  },
  {
    header: "Events",
    question: "Which events are sent?",
    multiSelect: true,
    options: [
      { label: "A new order", description: "Paid ones only." },
      { label: "A cancelled order", description: "By the buyer or by the shop." },
      { label: "A refund", description: "In full or in part." },
    ],
  },
  {
    header: "Status",
    question: "How is the status shown?",
    multiSelect: false,
    options: [
      { label: "Card", description: "All in one block.", preview: "+----------------+\n| Order 1024     |\n| * On its way   |\n+----------------+" },
      { label: "Steps", description: "The whole way.", preview: "[x] Paid\n[x] Packed\n[ ] Delivered" },
      { label: "JSON", description: "As it is stored.", preview: '{ "id": 1024, "status": "sent" }' },
    ],
  },
];

const sessions = new Map<string, Session>();
const questions = new Map<Id, Session>();
const io = createBridgeIo<{ jsonrpc: "2.0" } & Record<string, unknown>>();
let count = 0;

const notify = (method: string, params: Params) => io.send({ jsonrpc: "2.0", method, params });
const emit = ({ threadId }: Session, deltas: ThreadDelta[]) => notify(THREAD_DELTA_NOTIFICATION_METHOD, { threadId, deltas });

const envOf = ({ options, config }: Params): Record<string, string> | undefined => options?.envVars ?? config?.envVars;

function open(params: Params, providerThreadId: string): Session {
  const { threadId } = params;
  const session: Session = { threadId, providerThreadId, turns: 0, timer: null, isRunning: false, ask: null, env: envOf(params) ?? {} };
  sessions.set(threadId, session);
  notify(BRIDGE_NOTIFICATION_METHODS.threadIdentity, { threadId, providerThreadId });
  emit(session, [{ kind: "session.reset" } as ThreadDelta]);
  return session;
}

function play(session: Session, steps: readonly Step[]) {
  const [step, ...rest] = steps;
  if (step === undefined || !session.isRunning) return;
  if (step === "hold") return;
  if (step === "ask" || step === "ask-three") {
    const id = `stand-${(count += 1)}`;
    questions.set(id, session);
    session.ask = () => play(session, rest);
    const whose = { threadId: session.threadId, providerThreadId: session.providerThreadId, turnId: null };
    io.send({
      jsonrpc: "2.0",
      id,
      ...(step === "ask"
        ? { method: BRIDGE_INBOUND_REQUEST_METHODS.interactionRequest, params: { ...whose, payload: { kind: "user_question", questions: [DATABASE] } } }
        : { method: BRIDGE_INBOUND_REQUEST_METHODS.toolCall, params: { ...whose, callId: id, tool: "AskUserQuestion", arguments: { questions: THREE } } }),
    });
    return;
  }
  if (typeof step === "number") {
    session.timer = setTimeout(() => play(session, rest), step);
    return;
  }
  emit(session, step);
  play(session, rest);
}

const textOf = (input: { type: string; text?: string }[] | undefined) =>
  (input ?? []).flatMap((item) => (item.type === "text" ? [item.text ?? ""] : [])).join("");

function run(session: Session, params: Params) {
  session.turns += 1;
  // A session that is still alive hears of a changed environment with the next message.
  session.env = envOf(params) ?? session.env;
  session.isRunning = true;
  const key = (name: string) => `${session.providerThreadId}-${session.turns}-${name}`;
  const { steps, used, window = 200_000 } = scriptFor(textOf(params.input), key, session.env);
  const snapshot = {
    capturedAt: new Date().toISOString(),
    providerSessionId: session.providerThreadId,
    providerTurnId: null,
    model: "opus",
    usedTokens: used,
    contextWindowTokens: window,
    autoCompactAtTokens: null,
    estimated: false,
    categories: [
      { id: "messages", label: "Messages", kind: "used", tokens: Math.round(used * 0.7), entries: [] },
      { id: "tools", label: "System tools", kind: "used", tokens: Math.round(used * 0.2), entries: [] },
      { id: "prompt", label: "System prompt", kind: "used", tokens: used - Math.round(used * 0.7) - Math.round(used * 0.2), entries: [] },
      { id: "free", label: "Free space", kind: "free", tokens: window - used, entries: [] },
    ],
  };
  const last = { ...ZERO_TOKEN_USAGE, inputTokens: used, totalTokens: used };
  const start: ThreadDelta[] = [
    ...(params.clientRequestId ? [{ kind: "input.accepted", clientRequestId: params.clientRequestId } as ThreadDelta] : []),
    { kind: "turn.open" },
  ];
  const usage: ThreadDelta[] = [
    { kind: "usage", total: last, last, modelContextWindow: window },
    { kind: "contextWindow", used, size: window, estimated: false, snapshot, attach: "open" } as ThreadDelta,
  ];
  play(session, [start, ...steps, usage, [{ kind: "turn.boundary", status: "completed", providerCheckpointId: key("checkpoint") }]]);
}

function stop(session: Session | undefined) {
  if (!session) return;
  if (session.timer) clearTimeout(session.timer);
  if (session.isRunning) emit(session, [{ kind: "turn.boundary", status: "interrupted" }]);
  session.isRunning = false;
}

const nextId = () => `stand_${process.pid}_${(count += 1)}`;
const handlers: Record<string, (id: Id, params: Params) => void> = {
  [BRIDGE_REQUEST_METHODS.initialize]: (id) =>
    io.sendResult(id, {
      protocolVersion: PROVIDER_BRIDGE_PROTOCOL_VERSION,
      capabilities: {
        grammarVersions: [THREAD_DELTA_GRAMMAR_V3, THREAD_DELTA_GRAMMAR_V3],
        sessionRestore: true,
        threadArchive: false,
        threadRename: false,
        threadGoalClear: false,
        fork: "checkpoint",
        approvalEnforcedBy: "runtime",
        steerMode: "queue",
      },
    }),
  [BRIDGE_REQUEST_METHODS.modelList]: (id) => io.sendResult(id, { models: MODELS[ID], selectedOnlyModels: [] }),
  [BRIDGE_REQUEST_METHODS.providerHealth]: (id) =>
    io.sendResult(id, {
      supported: true,
      health: { status: "ready", statusMessage: null, accountEmail: null, planLabel: null, installedVersion: null, minimumSupportedVersion: null, canInstall: false, canUpdate: false, loginCommand: null },
    }),
  [BRIDGE_REQUEST_METHODS.threadStart]: (id, params) => {
    const session = open(params, nextId());
    io.sendResult(id, { providerThreadId: session.providerThreadId, sessionRestorable: true });
    if (params.input?.length) run(session, params);
  },
  [BRIDGE_REQUEST_METHODS.threadResume]: (id, params) => {
    open(params, params.providerThreadId);
    io.sendResult(id, { providerThreadId: params.providerThreadId, sessionRestorable: true });
  },
  [BRIDGE_REQUEST_METHODS.threadFork]: (id, params) => {
    const session = open(params, nextId());
    io.sendResult(id, { providerThreadId: session.providerThreadId, sessionRestorable: true });
  },
  [BRIDGE_REQUEST_METHODS.turnStart]: (id, params) => {
    const session = sessions.get(params.threadId);
    if (!session) return io.sendError(id, BRIDGE_JSON_RPC_ERRORS.INVALID_PARAMS, "No such session");
    io.sendResult(id, {});
    run(session, params);
  },
  [BRIDGE_REQUEST_METHODS.turnSteer]: (id) => io.sendError(id, BRIDGE_JSON_RPC_ERRORS.NO_ACTIVE_TURN, "Nothing to steer"),
  [BRIDGE_REQUEST_METHODS.threadStop]: (id, params) => {
    stop(sessions.get(params.threadId));
    sessions.delete(params.threadId);
    io.sendResult(id, {});
  },
};

export function handleLine(line: string): void {
  const message = JSON.parse(line) as { id?: Id; method?: string; params?: Params };
  if (message.method === undefined) {
    const session = message.id === undefined ? undefined : questions.get(message.id);
    if (message.id !== undefined) questions.delete(message.id);
    session?.ask?.();
    return;
  }
  const { id, method, params } = message;
  if (id === undefined) return;
  const handler = handlers[method];
  if (!handler) return void io.sendError(id, BRIDGE_JSON_RPC_ERRORS.METHOD_NOT_FOUND, `Method not found: ${method}`);
  runBridgeRequest({ request: { id, method, params }, sendError: io.sendError, handleRequest: async () => handler(id, params ?? {}) });
}

export const experimental_providerBridge = experimental_defineProviderBridge({ handleLine });
