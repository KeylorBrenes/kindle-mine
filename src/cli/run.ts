import { parseArgs } from "node:util";
import type { AmazonAuthService } from "../amazon/AmazonAuthService";
import { AmazonAuthUnsupportedError } from "../amazon/AmazonAuthTypes";
import { getAmazonRegion } from "../amazon/AmazonRegion";
import { AmazonSessionExpiredError } from "../amazon/AmazonSessionService";
import { KindleParseError } from "../amazon/KindleParseError";
import { HttpTooManyRequestsError, type KindleReaderClient } from "../amazon/KindleReaderClient";
import {
  allPending,
  doneToday,
  findItem,
  markDone,
  markSkipped,
  takePending,
} from "../state/highlightQueue";
import { StoreBusyError, type Store } from "../state/Store";
import { fetchBooks, syncBook, syncFollowed } from "../sync/syncFollowed";

export const HELP = `kindle-mine: mine your Kindle highlights into Anki

  login                         Sign in to Amazon in a browser window
  logout                        Forget the Amazon session
  books                         List books that have highlights
  follow <id> [--include-old]   Mine a book (existing highlights are left out by default)
  unfollow <id>                 Stop mining a book
  sync                          Fetch new highlights from followed books
  pending [--limit N] [--all]   Highlights waiting for a card, within today's cap
  done <id> --note-id <N>       Record the Anki note made from a highlight
  skip <id>                     Dismiss a highlight
  status                        Queue summary (does not contact Amazon)

  --json                        Print one JSON object: {"ok":true,...} or {"ok":false,"error":{...}}
`;

export interface CliDeps {
  store: Store;
  client: KindleReaderClient;
  auth: AmazonAuthService;
  now: () => Date;
  out: (text: string) => void;
}

class UsageError extends Error {}
class CommandError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Output = Record<string, unknown>;

/** Runs one command and returns the exit code. */
export async function run(argv: string[], deps: CliDeps): Promise<number> {
  const json = argv.includes("--json");
  try {
    const { data, text } = await dispatch(argv, deps);
    deps.out(json ? JSON.stringify({ ok: true, ...data }, null, 2) : text);
    return 0;
  } catch (error) {
    const { code, exit } = classify(error);
    const message = error instanceof Error ? error.message : String(error);
    deps.out(
      json ? JSON.stringify({ ok: false, error: { code, message } }, null, 2) : `Error: ${message}`,
    );
    return exit;
  }
}

function classify(error: unknown): { code: string; exit: number } {
  if (
    error instanceof UsageError ||
    (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")
  ) {
    return { code: "usage", exit: 2 };
  }
  if (error instanceof AmazonSessionExpiredError) return { code: "session_expired", exit: 3 };
  if (error instanceof AmazonAuthUnsupportedError) return { code: "browser_not_found", exit: 4 };
  if (error instanceof HttpTooManyRequestsError) return { code: "rate_limited", exit: 5 };
  if (error instanceof KindleParseError) return { code: "page_changed", exit: 6 };
  if (error instanceof StoreBusyError) return { code: "busy", exit: 7 };
  if (error instanceof CommandError) return { code: error.code, exit: 1 };
  return { code: "failed", exit: 1 };
}

async function dispatch(argv: string[], deps: CliDeps): Promise<{ data: Output; text: string }> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      "include-old": { type: "boolean" },
      all: { type: "boolean" },
      limit: { type: "string" },
      "note-id": { type: "string" },
    },
  });
  const [command, target] = positionals;
  if (values.help || !command) {
    return { data: { help: HELP }, text: HELP };
  }
  const { store, client, auth } = deps;
  const config = store.readConfig();
  const region = getAmazonRegion(config.region);
  const now = deps.now();

  switch (command) {
    case "login":
      return store.withLock(async () => {
        const result = await auth.signIn(region);
        if (result !== "success") {
          throw new CommandError("login_failed", `Sign-in did not finish (${result}).`);
        }
        return { data: {}, text: "Signed in." };
      });

    case "logout":
      return store.withLock(async () => {
        store.deleteProfile();
        await Promise.resolve();
        return { data: {}, text: "Signed out." };
      });

    case "books":
      return store.withLock(async () => {
        const followed = new Set(config.followed.map((book) => book.id));
        const books = (await fetchBooks(client, region)).map((book) => ({
          id: book.id,
          title: book.title,
          authors: book.authors,
          followed: followed.has(book.id),
        }));
        return {
          data: { books },
          text:
            books.map((b) => `${b.followed ? "*" : " "} ${b.id}  ${b.title}`).join("\n") ||
            "No books with highlights.",
        };
      });

    case "follow":
      return store.withLock(async () => {
        const id = required(target, "follow <id>");
        if (config.followed.some((book) => book.id === id)) {
          throw new CommandError("already_followed", `Already following ${id}.`);
        }
        const book = (await fetchBooks(client, region)).find((candidate) => candidate.id === id);
        if (!book) {
          throw new CommandError("unknown_book", `No book with highlights has id ${id}.`);
        }
        const state = store.readState();
        // Fetched now rather than on the next sync: highlights made in
        // between would otherwise be mistaken for old ones.
        const report = await syncBook(
          client,
          region,
          state,
          book,
          now.toISOString(),
          !values["include-old"],
        );
        store.writeState(state);
        config.followed.push({ id: book.id, title: book.title });
        store.writeConfig(config);
        return {
          data: { book: report },
          text: `Following "${book.title}": ${report.added} highlight(s) queued.`,
        };
      });

    case "unfollow":
      return store.withLock(async () => {
        const id = required(target, "unfollow <id>");
        const remaining = config.followed.filter((book) => book.id !== id);
        if (remaining.length === config.followed.length) {
          throw new CommandError("not_followed", `Not following ${id}.`);
        }
        store.writeConfig({ ...config, followed: remaining });
        await Promise.resolve();
        return { data: {}, text: `Stopped following ${id}.` };
      });

    case "sync":
      return store.withLock(async () => {
        const state = store.readState();
        const report = await syncFollowed(
          client,
          region,
          state,
          config.followed,
          now.toISOString(),
          () => store.writeState(state),
        );
        const added = report.books.reduce((sum, book) => sum + book.added, 0);
        const hidden = report.books.reduce((sum, book) => sum + book.hidden, 0);
        const available = takePending(state, {
          limit: Infinity,
          dailyCap: config.dailyCap,
          now,
        }).length;
        return {
          data: { added, hidden, available, ...report },
          text: [
            config.followed.length === 0
              ? "No followed books. See: kindle-mine books"
              : `${added} new highlight(s); ${allPending(state).length} waiting.`,
            ...(hidden > 0
              ? [`Warning: Amazon hid the text of ${hidden} highlight(s) (publisher's limit).`]
              : []),
            ...report.missing.map((title) => `Warning: "${title}" is not in your notebook.`),
          ].join("\n"),
        };
      });

    case "pending": {
      const state = store.readState();
      const limit = values.limit === undefined ? Infinity : positive(values.limit, "--limit");
      const waiting = allPending(state);
      const items = values.all
        ? waiting.slice(0, limit)
        : takePending(state, { limit, dailyCap: config.dailyCap, now });
      return {
        data: {
          items: items.map(({ id, kind, text, note, bookTitle, location }) => ({
            id,
            kind,
            text,
            note,
            bookTitle,
            location,
          })),
          waiting: waiting.length,
          leftToday: Math.max(0, config.dailyCap - doneToday(state, now)),
        },
        text:
          items
            .map((i) => `${i.id.slice(0, 12)} [${i.kind}] ${i.text}${i.note ? ` (${i.note})` : ""}`)
            .join("\n") || "Nothing to do.",
      };
    }

    case "done":
      return store.withLock(async () => {
        const id = required(target, "done <id> --note-id <N>");
        const noteId = positive(required(values["note-id"], "--note-id <N>"), "--note-id");
        const state = store.readState();
        const item = findItem(state, id);
        markDone(item, noteId, now.toISOString());
        store.writeState(state);
        await Promise.resolve();
        return { data: { id: item.id }, text: "Recorded." };
      });

    case "skip":
      return store.withLock(async () => {
        const state = store.readState();
        const item = findItem(state, required(target, "skip <id>"));
        markSkipped(item);
        store.writeState(state);
        await Promise.resolve();
        return { data: { id: item.id }, text: "Skipped." };
      });

    case "status": {
      const state = store.readState();
      const lastSync = Object.values(state.syncedAt).sort().at(-1) ?? null;
      const data = {
        followed: config.followed,
        waiting: allPending(state).length,
        doneToday: doneToday(state, now),
        dailyCap: config.dailyCap,
        lastSync,
      };
      return {
        data,
        text: `Books: ${data.followed.length}\nWaiting: ${data.waiting}\nToday: ${data.doneToday}/${data.dailyCap}\nLast sync: ${lastSync ?? "never"}`,
      };
    }

    default:
      throw new UsageError(`Unknown command "${command}". See: kindle-mine --help`);
  }
}

function required(value: string | undefined, usage: string): string {
  if (!value) {
    throw new UsageError(`Missing argument: ${usage}`);
  }
  return value;
}

function positive(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new UsageError(`${name} must be a positive whole number.`);
  }
  return parsed;
}
