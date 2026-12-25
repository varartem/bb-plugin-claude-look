import { vi } from "vitest";

// The functions under test need nothing of bb's page, only the modules around them do.
vi.mock("@get-bb/plugin-sdk/app", () => new Proxy({ __esModule: true }, { get: (target, name) => (name in target ? target[name as never] : name === "then" ? undefined : () => undefined), has: () => true }));
