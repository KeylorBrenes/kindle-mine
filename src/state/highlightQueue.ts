import type { KindleAnnotation } from "../models/KindleAnnotation";
import type { KindleBook } from "../models/KindleBook";
import { applyDecisions, type Decision, type FollowRecord } from "./shared";

export type QueueStatus = "pending" | "done" | "skipped";
export type SkipReason = "note" | "old" | "removed" | "manual";

export interface QueueItem {
  id: string;
  contentHash: string;
  bookId: string;
  bookTitle: string;
  text: string;
  note?: string;
  location?: string;
  status: QueueStatus;
  skipReason?: SkipReason;
  ankiNoteIds?: number[];
  addedAt: string;
  doneAt?: string;
}

export interface QueueState {
  version: 1;
  items: Record<string, QueueItem>;
  /** ISO instant of each book's last successful fetch. */
  syncedAt: Record<string, string>;
  follows: Record<string, FollowRecord>;
  /** Verdicts from every device, including on highlights not fetched here. */
  decisions: Record<string, Decision>;
}

export interface MergeResult {
  added: number;
  updated: number;
  removed: number;
}

export class QueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueueError";
  }
}

export function emptyState(): QueueState {
  return { version: 1, items: {}, syncedAt: {}, follows: {}, decisions: {} };
}

/** A lone "x" as the note means "I just liked it": no card. */
function isKeepsake(annotation: KindleAnnotation): boolean {
  return annotation.note?.trim().toLowerCase() === "x";
}

/**
 * Folds one book's complete set of annotations into the queue. Only
 * pending items (and ones skipped by their note) ever change: once a card
 * exists, or the reader dismissed a highlight, a sync leaves it alone.
 */
export function mergeBook(
  state: QueueState,
  book: KindleBook,
  annotations: KindleAnnotation[],
  options: { now: string; hidden: number; markOld?: boolean },
): MergeResult {
  const result: MergeResult = { added: 0, updated: 0, removed: 0 };
  const present = new Set<string>();

  for (const annotation of annotations) {
    // A note without a highlight has no sentence to mine.
    if (annotation.type !== "highlight") {
      continue;
    }
    present.add(annotation.id);
    const existing = state.items[annotation.id];
    if (existing && existing.status !== "pending" && existing.skipReason !== "note") {
      continue;
    }

    const keepsake = isKeepsake(annotation);
    const skipReason: SkipReason | undefined =
      options.markOld && !existing ? "old" : keepsake ? "note" : undefined;
    const next: QueueItem = {
      id: annotation.id,
      contentHash: annotation.contentHash,
      bookId: book.id,
      bookTitle: book.title,
      text: annotation.text,
      note: annotation.note,
      location: annotation.location,
      status: skipReason ? "skipped" : "pending",
      skipReason,
      addedAt: existing?.addedAt ?? options.now,
    };

    if (!existing) {
      if (next.status === "pending") {
        result.added += 1;
      }
    } else if (existing.contentHash !== next.contentHash) {
      result.updated += 1;
    }
    state.items[annotation.id] = next;
  }

  // A pending highlight that disappeared was deleted or re-selected by the
  // reader. When Amazon is hiding text we cannot tell, so nothing is dropped.
  if (options.hidden === 0) {
    for (const item of Object.values(state.items)) {
      if (item.bookId === book.id && item.status === "pending" && !present.has(item.id)) {
        item.status = "skipped";
        item.skipReason = "removed";
        result.removed += 1;
      }
    }
  }

  const before = allPending(state).length;
  applyDecisions(state);
  result.added = Math.max(0, result.added - (before - allPending(state).length));
  state.syncedAt[book.id] = options.now;
  return result;
}

export function hasItems(state: QueueState, bookId: string): boolean {
  return Object.values(state.items).some((item) => item.bookId === bookId);
}

function localDay(instant: Date): string {
  return `${instant.getFullYear()}-${instant.getMonth() + 1}-${instant.getDate()}`;
}

/** Cards already made today on any device, on the reader's own calendar.
 * A highlight can yield two, and both count. */
export function cardsToday(state: QueueState, now: Date): number {
  const today = localDay(now);
  const byHighlight = new Map<string, number>();
  for (const [id, { doneAt, ankiNoteIds }] of [
    ...Object.entries(state.decisions),
    ...Object.entries(state.items),
  ]) {
    if (doneAt !== undefined && localDay(new Date(doneAt)) === today) {
      byHighlight.set(id, ankiNoteIds?.length ?? 1);
    }
  }
  return [...byHighlight.values()].reduce((sum, cards) => sum + cards, 0);
}

export function followedBooks(state: QueueState): { id: string; title: string }[] {
  return Object.entries(state.follows)
    .filter(([, record]) => record.following)
    .map(([id, { title }]) => ({ id, title }));
}

export function allPending(state: QueueState): QueueItem[] {
  return Object.values(state.items)
    .filter((item) => item.status === "pending")
    .sort(
      (a, b) =>
        a.addedAt.localeCompare(b.addedAt) ||
        a.bookId.localeCompare(b.bookId) ||
        Number(a.location ?? 0) - Number(b.location ?? 0),
    );
}

/** Oldest first, never beyond what is left of today's allowance. */
export function takePending(
  state: QueueState,
  options: { limit: number; dailyCap: number; now: Date },
): QueueItem[] {
  const left = Math.max(0, options.dailyCap - cardsToday(state, options.now));
  return allPending(state).slice(0, Math.min(options.limit, left));
}

/** Accepts a unique prefix, so nobody has to copy 64 characters. */
export function findItem(state: QueueState, idOrPrefix: string): QueueItem {
  const matches = Object.values(state.items).filter((item) => item.id.startsWith(idOrPrefix));
  const [match] = matches;
  if (idOrPrefix.length < 8 || !match) {
    throw new QueueError(`No highlight matches "${idOrPrefix}" (use at least 8 characters).`);
  }
  if (matches.length > 1) {
    throw new QueueError(`"${idOrPrefix}" matches ${matches.length} highlights.`);
  }
  return match;
}

export function markDone(item: QueueItem, ankiNoteIds: number[], now: string): void {
  if (item.status !== "pending") {
    throw new QueueError(`Highlight ${item.id.slice(0, 12)} is already ${item.status}.`);
  }
  item.status = "done";
  item.ankiNoteIds = ankiNoteIds;
  item.doneAt = now;
}

export function markSkipped(item: QueueItem): void {
  if (item.status !== "pending") {
    throw new QueueError(`Highlight ${item.id.slice(0, 12)} is already ${item.status}.`);
  }
  item.status = "skipped";
  item.skipReason = "manual";
}
