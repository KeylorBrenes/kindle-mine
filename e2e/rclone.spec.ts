import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { KindleReaderClient } from "../src/amazon/KindleReaderClient";
import { run } from "../src/cli/run";
import "../src/node/domShim";
import { RcloneRemote } from "../src/remote/rclone";
import { Store } from "../src/state/Store";
import { pageHtml, type Row } from "../src/tests/notebookHtml";

/** Two computers sharing a queue through the real rclone. */
function hasRclone(): boolean {
  try {
    execFileSync("rclone", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const SENTENCE = "She held a grudge.";
let root: string;
let served: string;
let server: ChildProcess;
let webdav: string;
let rows: Row[];
let warnings: string[];

const client: KindleReaderClient = {
  fetchBookListHtml: () =>
    Promise.resolve(`<html><body><div id="kp-notebook-library"><div id="B1"
      class="kp-notebook-library-each-book"><h2 class="kp-notebook-searchable">Novel</h2></div></div></body></html>`),
  fetchBookAnnotationsHtml: () => Promise.resolve(pageHtml(rows)),
};

function computer(name: string) {
  const store = new Store(join(root, name));
  return async (...argv: string[]) => {
    let printed = "";
    await run([...argv, "--json"], {
      store,
      client,
      auth: {
        signIn: () => Promise.resolve("success"),
        signOut: () => Promise.resolve(),
        cancelPendingSignIn: () => undefined,
      },
      openRemote: (target, device) => new RcloneRemote(target, store.sharedCacheDir, device),
      warn: (message) => warnings.push(message),
      now: () => new Date(),
      out: (text) => (printed += text),
    });
    return JSON.parse(printed) as {
      ok: boolean;
      items: { id: string; text: string }[];
      waiting: number;
      leftToday: number;
      followed: unknown[];
      otherDevices: string[];
      error?: { code: string };
    };
  };
}

describe.skipIf(!hasRclone())("sharing between two computers", () => {
  beforeAll(async () => {
    served = mkdtempSync(join(tmpdir(), "kindle-mine-dav-"));
    const port = await new Promise<number>((resolve) => {
      const probe = createServer().listen(0, "127.0.0.1", () => {
        const { port } = probe.address() as AddressInfo;
        probe.close(() => resolve(port));
      });
    });
    server = spawn("rclone", ["serve", "webdav", served, "--addr", `127.0.0.1:${port}`], {
      stdio: "ignore",
    });
    process.env["RCLONE_CONFIG_DAV_TYPE"] = "webdav";
    process.env["RCLONE_CONFIG_DAV_URL"] = `http://127.0.0.1:${port}`;
    process.env["NO_PROXY"] = "127.0.0.1";
    webdav = "dav:kindle-mine";
    for (let i = 0; i < 50; i += 1) {
      try {
        execFileSync("rclone", ["lsf", "dav:", "--retries=1"], { stdio: "ignore" });
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    throw new Error("The WebDAV server did not start.");
  });
  afterAll(() => {
    server.kill();
    rmSync(served, { recursive: true, force: true });
  });
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "kindle-mine-two-"));
    rows = [{ text: "Old one.", location: 1 }];
    warnings = [];
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it.each(["folder", "webdav"])(
    "agrees on books, cards, dismissals and the cap (%s)",
    async (kind) => {
      const target = kind === "webdav" ? webdav : join(root, "shared");
      const folder = kind === "webdav" ? join(served, "kindle-mine") : target;
      const [cachy, windows] = [computer("cachy"), computer("windows")];

      expect(await cachy("share", target)).toMatchObject({ ok: true, otherDevices: [] });
      await cachy("follow", "B1");
      const joined = await windows("share", target);
      expect(joined.otherDevices).toHaveLength(1);
      expect((await windows("status")).followed).toEqual([{ id: "B1", title: "Novel" }]);

      rows.push({ text: SENTENCE, location: 2 }, { text: "Boring.", location: 3 });
      rows.push({ text: "Still waiting.", location: 4 });
      await cachy("sync");
      await windows("sync");
      const queue = (await windows("pending")).items;
      // "Old one." predates the follow made on the other computer.
      expect(queue.map((i) => i.text)).toEqual([SENTENCE, "Boring.", "Still waiting."]);

      await cachy("done", queue[0]?.id ?? "", "--note-id", "42");
      await windows("skip", queue[1]?.id ?? "");
      for (const pc of [cachy, windows]) {
        const { items, leftToday } = await pc("pending");
        expect(items.map((i) => i.text)).toEqual(["Still waiting."]);
        expect(leftToday).toBe(4);
      }

      await windows("unfollow", "B1");
      await cachy("sync");
      expect((await cachy("status")).followed).toEqual([]);

      const files = readdirSync(folder);
      expect(files).toHaveLength(2);
      const published = files.map((name) => readFileSync(join(folder, name), "utf8")).join();
      expect(published).not.toContain(SENTENCE);
      expect(warnings).toEqual([]);
    },
  );

  it("keeps working offline and publishes what it did once back", async () => {
    const shared = join(root, "shared");
    const [cachy, windows] = [computer("cachy"), computer("windows")];
    await cachy("share", shared);
    await windows("share", shared);
    await cachy("follow", "B1", "--include-old");
    await windows("sync");

    // A file where the folder was: every rclone call fails.
    rmSync(shared, { recursive: true });
    writeFileSync(shared, "");
    const [item] = (await cachy("pending")).items;
    expect(await cachy("done", item?.id ?? "", "--note-id", "1")).toMatchObject({ ok: true });
    expect(warnings.join()).toContain("continuing locally");

    rmSync(shared);
    mkdirSync(shared);
    await cachy("sync");
    expect((await windows("pending")).waiting).toBe(0);
  });

  it("ignores a damaged file and refuses a target it cannot reach", async () => {
    const shared = join(root, "shared");
    mkdirSync(shared);
    writeFileSync(join(shared, "broken.json"), '{"version":1,"device":"x","follows":{"B1":1}}');
    const pc = computer("cachy");
    await pc("share", shared);
    expect(await pc("sync")).toMatchObject({ ok: true });
    expect(warnings.join()).toContain("broken.json");

    const other = computer("other");
    expect(await other("share", "missing-remote:x")).toMatchObject({
      error: { code: "remote_unavailable" },
    });
    expect(await other("share", "--config=/tmp/x")).toMatchObject({ ok: false });
    expect(await other("status")).toMatchObject({ remote: null });
  });
});
