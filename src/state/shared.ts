import type { QueueState, SkipReason } from "./highlightQueue";

/** A verdict about one highlight. Carries no book text: a device that
 * reads it fetches the sentence from Amazon itself. */
export interface Decision {
  status: "done" | "skipped";
  skipReason?: Extract<SkipReason, "old" | "manual">;
  ankiNoteIds?: number[];
  doneAt?: string;
}

/** Whether a book is followed; the latest change wins across devices. */
export interface FollowRecord {
  title: string;
  following: boolean;
  at: string;
}

/** What one device publishes. Each device writes only its own file, so
 * no storage provider ever has two versions of the same one to settle. */
export interface DeviceFile {
  version: 1;
  device: string;
  follows: Record<string, FollowRecord>;
  decisions: Record<string, Decision>;
}

const HIGHLIGHT_ID = /^[0-9a-f]{64}$/;

export function exportDevice(state: QueueState, device: string): DeviceFile {
  const decisions: Record<string, Decision> = { ...state.decisions };
  for (const item of Object.values(state.items)) {
    if (item.status === "done") {
      decisions[item.id] = strongest(decisions[item.id], {
        status: "done",
        ankiNoteIds: item.ankiNoteIds,
        doneAt: item.doneAt,
      });
    } else if (item.skipReason === "old" || item.skipReason === "manual") {
      decisions[item.id] = strongest(decisions[item.id], {
        status: "skipped",
        skipReason: item.skipReason,
      });
    }
  }
  return { version: 1, device, follows: state.follows, decisions };
}

function rank(decision: Decision): number {
  return decision.status === "done" ? 2 : decision.skipReason === "manual" ? 1 : 0;
}

/** A card that exists outweighs a dismissal; of two cards, the first. */
function strongest(a: Decision | undefined, b: Decision): Decision {
  if (!a) return b;
  if (rank(a) !== rank(b)) return rank(a) > rank(b) ? a : b;
  return (a.doneAt ?? "") <= (b.doneAt ?? "") ? a : b;
}

/** Takes in another device's file. Merging in any order, or twice,
 * gives the same result. */
export function importDevice(state: QueueState, file: DeviceFile): void {
  for (const [id, incoming] of Object.entries(file.follows)) {
    const current = state.follows[id];
    if (!current || incoming.at > current.at) {
      state.follows[id] = incoming;
    }
  }
  for (const [id, incoming] of Object.entries(file.decisions)) {
    state.decisions[id] = strongest(state.decisions[id], incoming);
  }
  applyDecisions(state);
}

/** Settles pending highlights that some device already dealt with. */
export function applyDecisions(state: QueueState): void {
  for (const [id, decision] of Object.entries(state.decisions)) {
    const item = state.items[id];
    if (item?.status === "pending") {
      Object.assign(item, decision);
    }
  }
}

/** The shared folder is outside our control, so anything malformed is
 * rejected whole rather than half-merged. */
export function parseDeviceFile(text: string): DeviceFile | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(value) || value["version"] !== 1 || typeof value["device"] !== "string") {
    return undefined;
  }
  const { follows, decisions } = value;
  if (!isRecord(follows) || !isRecord(decisions)) {
    return undefined;
  }
  const valid =
    Object.values(follows).every(
      (f) =>
        isRecord(f) &&
        typeof f["title"] === "string" &&
        typeof f["following"] === "boolean" &&
        isInstant(f["at"]),
    ) &&
    Object.entries(decisions).every(
      ([id, d]) =>
        HIGHLIGHT_ID.test(id) &&
        isRecord(d) &&
        (d["status"] === "done"
          ? isNoteIds(d["ankiNoteIds"]) && isInstant(d["doneAt"])
          : d["status"] === "skipped" && ["old", "manual"].includes(d["skipReason"] as string)),
    );
  return valid ? (value as unknown as DeviceFile) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNoteIds(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(Number.isSafeInteger);
}

function isInstant(value: unknown): boolean {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}
