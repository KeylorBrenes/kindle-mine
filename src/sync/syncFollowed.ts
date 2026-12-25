import type { AmazonRegion } from "../amazon/AmazonRegion";
import { parseBookList } from "../amazon/KindleBookParser";
import { KindleParseError } from "../amazon/KindleParseError";
import type { KindleReaderClient } from "../amazon/KindleReaderClient";
import type { KindleBook } from "../models/KindleBook";
import { hasItems, mergeBook, type MergeResult, type QueueState } from "../state/highlightQueue";
import { fetchAllAnnotations } from "./fetchAllAnnotations";
import { needsSync } from "./needsSync";

const DATE_MARGIN_DAYS = 2;

export interface BookSyncReport extends MergeResult {
  id: string;
  title: string;
  hidden: number;
}

export interface SyncReport {
  books: BookSyncReport[];
  upToDate: number;
  /** Followed, but no longer listed in the Kindle notebook. */
  missing: string[];
}

export async function fetchBooks(
  client: KindleReaderClient,
  region: AmazonRegion,
): Promise<KindleBook[]> {
  return parseBookList(await client.fetchBookListHtml(region), region);
}

export async function syncBook(
  client: KindleReaderClient,
  region: AmazonRegion,
  state: QueueState,
  book: KindleBook,
  now: string,
  markOld = false,
): Promise<BookSyncReport> {
  const { annotations, hidden } = await fetchAllAnnotations(client, region, book);
  // Amazon only lists books that have annotations, so an empty result for
  // one we already know means the page changed, not that it was cleared.
  if (annotations.length === 0 && hidden === 0 && hasItems(state, book.id)) {
    throw new KindleParseError(
      `"${book.title}" had highlights before and now shows none; Amazon's page may have changed`,
    );
  }
  const merged = mergeBook(state, book, annotations, { now, hidden, markOld });
  return { id: book.id, title: book.title, hidden, ...merged };
}

/** Syncs followed books only. `save` runs after each one, so a failure
 * halfway keeps the books already fetched. */
export async function syncFollowed(
  client: KindleReaderClient,
  region: AmazonRegion,
  state: QueueState,
  followed: { id: string; title: string }[],
  now: string,
  save: () => void,
): Promise<SyncReport> {
  const report: SyncReport = { books: [], upToDate: 0, missing: [] };
  if (followed.length === 0) {
    return report;
  }

  const listed = new Map(
    (await fetchBooks(client, region)).map((book): [string, KindleBook] => [book.id, book]),
  );

  for (const { id, title } of followed) {
    const book = listed.get(id);
    if (!book) {
      report.missing.push(title);
      continue;
    }
    if (!needsSync(book.lastAnnotatedAt, state.syncedAt[id], DATE_MARGIN_DAYS)) {
      report.upToDate += 1;
      continue;
    }
    report.books.push(await syncBook(client, region, state, book, now));
    save();
  }
  return report;
}
