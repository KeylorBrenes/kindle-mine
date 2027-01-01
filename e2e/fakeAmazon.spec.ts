import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fragmentHtml, rowHtml } from "../src/tests/notebookHtml";

/**
 * Runs the built CLI with a real browser against a local stand-in for
 * read.amazon.com. The stand-in renders highlights after `load`, sets a
 * session cookie at sign-in, and splits the book in two pages. It proves
 * the plumbing, not that Amazon's own page still looks like this.
 */
const BROWSER = [
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((path) => existsSync(path));

let dir: string;
let server: Server;
let signedIn = false;
/** Lets exactly one cookieless notebook request in: the sign-in window's. */
let signInOnce = false;
const env: NodeJS.ProcessEnv = { ...process.env };

function page(url: URL): string {
  if (!url.searchParams.has("asin")) {
    return `<div id="kp-notebook-library"><div id="B1" class="kp-notebook-library-each-book">
      <h2 class="kp-notebook-searchable">Novel</h2></div></div>`;
  }
  if (url.searchParams.get("token") === "p2") {
    return fragmentHtml([{ text: "He had been waiting.", location: 90 }]);
  }
  const rows = rowHtml({ text: "She held a grudge.", note: "grudge", location: 10 });
  return `<div id="kp-notebook-annotations"></div><script>
    addEventListener("load", () => setTimeout(() => {
      document.getElementById("kp-notebook-annotations").innerHTML = ${JSON.stringify(
        `<input class="kp-notebook-content-limit-state" value="s"><input class="kp-notebook-annotations-next-page-start" value="p2">${rows}`,
      )};
    }, 700));</script>`;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "kindle-mine-e2e-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=read.amazon.com",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "ignore" },
  );
  server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    const url = new URL(req.url ?? "/", "https://read.amazon.com");
    const signingIn = url.pathname === "/notebook" && signInOnce;
    if (signingIn) signInOnce = false;
    const known = signedIn || signingIn || req.headers.cookie?.includes("s=1");
    if (url.pathname === "/notebook" && !known) {
      res.writeHead(302, { location: "https://www.amazon.com/ap/signin" }).end();
      return;
    }
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      ...(signedIn || signingIn
        ? { "set-cookie": "s=1; Max-Age=86400; Secure; HttpOnly; Path=/" }
        : {}),
    });
    res.end(url.pathname === "/notebook" ? page(url) : "<h1>Sign in</h1>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  // Only this wrapper relaxes the browser; the CLI has no such option.
  const wrapper = join(dir, "browser.sh");
  writeFileSync(
    wrapper,
    `#!/bin/sh\nexec ${BROWSER} --no-sandbox --no-proxy-server --ignore-certificate-errors ` +
      `--host-resolver-rules="MAP *.amazon.com:443 127.0.0.1:${port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" "$@"\n`,
    { mode: 0o755 },
  );
  Object.assign(env, { KINDLE_MINE_HOME: join(dir, "home"), KINDLE_MINE_BROWSER: wrapper });
});

afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function cli(...argv: string[]): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    execFile(
      "node",
      ["dist/kindle-mine.cjs", ...argv, "--json"],
      { env },
      (_error, stdout, stderr) => {
        try {
          resolve(JSON.parse(stdout) as Record<string, unknown>);
        } catch {
          reject(new Error(`Not JSON: ${stdout}\n${stderr}`));
        }
      },
    );
  });
}

describe.skipIf(!BROWSER)("built CLI with a real browser", () => {
  it("reports an expired session before signing in", async () => {
    expect(await cli("books")).toMatchObject({ ok: false, error: { code: "session_expired" } });
  });

  it.skipIf(!process.env["DISPLAY"])(
    "keeps the session from the sign-in window to later syncs",
    async () => {
      signedIn = true;
      expect(await cli("login")).toMatchObject({ ok: true });
      signedIn = false;
      expect(await cli("books")).toMatchObject({ books: [{ id: "B1", title: "Novel" }] });
    },
  );

  it.skipIf(!process.env["DISPLAY"])("forgets the session on logout", async () => {
    signedIn = false;
    expect(await cli("logout")).toMatchObject({ ok: true });
    expect(await cli("books")).toMatchObject({ error: { code: "session_expired" } });
  });

  it("reads both pages and queues them once", async () => {
    signedIn = true;
    expect(await cli("follow", "B1", "--include-old")).toMatchObject({ book: { added: 2 } });
    expect(await cli("sync")).toMatchObject({ ok: true, added: 0 });
    expect(await cli("pending")).toMatchObject({
      items: [{ text: "She held a grudge.", note: "grudge" }, { text: "He had been waiting." }],
    });
  });

  it.skipIf(!process.env["DISPLAY"])("syncs as soon as the sign-in window closes", async () => {
    signedIn = false;
    await cli("logout");
    for (let attempt = 0; attempt < 5; attempt++) {
      signInOnce = true;
      // `upToDate` or `books` only appear if the sync got past the sign-in wall.
      expect(await cli("login")).toMatchObject({ ok: true, added: 0, missing: [] });
      await cli("logout");
    }
  });
});
