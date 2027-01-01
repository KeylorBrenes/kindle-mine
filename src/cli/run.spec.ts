import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AmazonSessionExpiredError } from "../amazon/AmazonSessionService";
import { HttpTooManyRequestsError, type KindleReaderClient } from "../amazon/KindleReaderClient";
import { RemoteError } from "../remote/rclone";
import { Store } from "../state/Store";
import { pageHtml, type Row } from "../tests/notebookHtml";
import { run } from "./run";

interface Pending {
  items: { id: string; text: string; note?: string }[];
  waiting: number;
  leftToday: number;
}

let dir: string;
let rows: Row[];
let now: Date;
let failure: Error | undefined;
let warnings: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kindle-mine-"));
  rows = [{ text: "Old one.", location: 1 }];
  now = new Date(2026, 11, 24, 20, 0);
  failure = undefined;
  warnings = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const client: KindleReaderClient = {
  fetchBookListHtml: () =>
    failure
      ? Promise.reject(failure)
      : Promise.resolve(`<html><body><div id="kp-notebook-library">
          <div id="B1" class="kp-notebook-library-each-book"><h2 class="kp-notebook-searchable">Novel</h2></div>
          <div id="B2" class="kp-notebook-library-each-book"><h2 class="kp-notebook-searchable">Other</h2></div>
        </div></body></html>`),
  fetchBookAnnotationsHtml: () => Promise.resolve(pageHtml(rows)),
};

async function cli<T = Record<string, unknown>>(...argv: string[]) {
  let printed = "";
  const code = await run([...argv, "--json"], {
    store: new Store(dir),
    client,
    auth: {
      signIn: () => Promise.resolve("success"),
      signOut: () => Promise.resolve(),
      cancelPendingSignIn: () => undefined,
    },
    openRemote: () => ({
      pull: () => Promise.reject(new RemoteError("offline")),
      push: () => Promise.reject(new RemoteError("offline")),
    }),
    warn: (message) => warnings.push(message),
    now: () => now,
    out: (text) => (printed += text),
  });
  return { code, ...(JSON.parse(printed) as { ok: boolean; error?: { code: string } } & T) };
}

const pending = () => cli<Pending>("pending");

describe("kindle-mine", () => {
  it("queues only what is highlighted after following a book", async () => {
    await cli("follow", "B1");
    expect((await pending()).items).toEqual([]);

    rows.push({ text: "She held a grudge.", note: "grudge", location: 2 });
    expect(await cli("sync")).toMatchObject({ ok: true, added: 1, available: 1 });
    expect((await pending()).items).toMatchObject([{ text: "She held a grudge.", note: "grudge" }]);
    expect(await cli("sync")).toMatchObject({ added: 0 });
  });

  it("passes notes through and leaves out highlights marked with an x", async () => {
    rows = [
      { text: "No note.", location: 1 },
      { text: "Doubt.", note: "no entiendo la estructura", location: 2 },
      { text: "Just liked it.", note: " X ", location: 3 },
    ];
    await cli("follow", "B1", "--include-old");
    expect((await pending()).items.map((i) => [i.text, i.note])).toEqual([
      ["No note.", undefined],
      ["Doubt.", "no entiendo la estructura"],
    ]);

    rows[2] = { text: "Just liked it.", note: "liked", location: 3 };
    await cli("sync");
    expect((await pending()).items.map((i) => i.text)).toContain("Just liked it.");
  });

  it("counts both cards of one highlight towards the cap", async () => {
    rows = Array.from({ length: 5 }, (_, i) => ({ text: `Sentence ${i}.`, location: i + 1 }));
    await cli("follow", "B1", "--include-old");
    const [first] = (await pending()).items;
    await cli("done", first?.id ?? "", "--note-id", "1", "--note-id", "2");
    expect(await pending()).toMatchObject({ waiting: 4, leftToday: 3 });
  });

  it("caps cards per local day and keeps the rest queued", async () => {
    rows = Array.from({ length: 7 }, (_, i) => ({ text: `Sentence ${i}.`, location: i + 1 }));
    await cli("follow", "B1", "--include-old");
    const first = await pending();
    expect(first).toMatchObject({ waiting: 7, leftToday: 5 });
    expect(first.items).toHaveLength(5);

    for (const [i, item] of first.items.entries()) {
      await cli("done", item.id.slice(0, 12), "--note-id", String(1000 + i));
    }
    expect(await pending()).toMatchObject({ items: [], waiting: 2, leftToday: 0 });
    now = new Date(2026, 11, 25, 7, 0);
    expect((await pending()).items).toHaveLength(2);
  });

  it("never re-queues a finished card, even if its note is edited later", async () => {
    await cli("follow", "B1", "--include-old");
    const [item] = (await pending()).items;
    await cli("done", item?.id ?? "", "--note-id", "7");
    rows = [{ text: "Old one.", note: "changed", location: 1 }];
    await cli("sync");
    expect((await pending()).waiting).toBe(0);
    expect(await cli("done", item?.id ?? "", "--note-id", "8")).toMatchObject({ ok: false });
  });

  it("drops a deleted highlight, but not while Amazon is hiding text", async () => {
    rows = [
      { text: "Keep.", location: 1 },
      { text: "Delete me.", location: 2 },
    ];
    await cli("follow", "B1", "--include-old");
    rows = [{ text: "Keep.", location: 1 }, { location: 2 }];
    expect(await cli("sync")).toMatchObject({ hidden: 1 });
    expect((await pending()).waiting).toBe(2);
    rows = [{ text: "Keep.", location: 1 }];
    await cli("sync");
    expect((await pending()).waiting).toBe(1);
  });

  it("reports a changed page instead of 'nothing new' and leaves the queue alone", async () => {
    await cli("follow", "B1", "--include-old");
    rows = [];
    expect(await cli("sync")).toMatchObject({
      code: 6,
      ok: false,
      error: { code: "page_changed" },
    });
    expect((await pending()).waiting).toBe(1);
  });

  it("fetches new highlights right after signing in", async () => {
    await cli("follow", "B1");
    rows.push({ text: "She held a grudge.", location: 2 });
    expect(await cli("login")).toMatchObject({ ok: true, added: 1, available: 1 });
    expect((await pending()).waiting).toBe(1);
  });

  it("says the sign-in worked when the sync after it fails", async () => {
    await cli("follow", "B1");
    failure = new HttpTooManyRequestsError();
    expect(await cli("login")).toMatchObject({ code: 5, error: { code: "rate_limited" } });
    expect(warnings).toContain(
      "Signed in, but new highlights could not be fetched. Try: kindle-mine sync",
    );
  });

  it("tells how to recover when Amazon asks to sign in again", async () => {
    failure = new AmazonSessionExpiredError();
    expect(await cli("books")).toMatchObject({
      error: {
        message: "Amazon wants a recent sign-in to show your highlights. Run: kindle-mine login",
      },
    });
  });

  it("does not follow a book it could not read", async () => {
    failure = new AmazonSessionExpiredError();
    expect(await cli("follow", "B1")).toMatchObject({
      code: 3,
      error: { code: "session_expired" },
    });
    expect(await cli("status")).toMatchObject({ followed: [] });
  });

  it("refuses a second writer but recovers from a dead one", async () => {
    writeFileSync(join(dir, "lock"), String(process.pid));
    expect(await cli("sync")).toMatchObject({ code: 7, error: { code: "busy" } });
    writeFileSync(join(dir, "lock"), "999999999");
    expect(await cli("sync")).toMatchObject({ ok: true });
  });

  it("leaves a corrupt state file untouched", async () => {
    await cli("follow", "B1");
    writeFileSync(join(dir, "state.json"), "{oops");
    expect(await cli("sync")).toMatchObject({ ok: false });
    expect(readFileSync(join(dir, "state.json"), "utf8")).toBe("{oops");
  });

  it("keeps its directory private", async () => {
    await cli("status");
    expect(statSync(dir).mode & 0o777).toBe(0o700);
  });

  it.each([[["nope"]], [["done", "abcdefgh"]], [["pending", "--limit", "x"]], [["--bogus"]]])(
    "rejects %j as a usage error",
    async (argv) => {
      expect(await cli(...argv)).toMatchObject({ code: 2, error: { code: "usage" } });
    },
  );
});
