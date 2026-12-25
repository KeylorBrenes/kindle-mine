import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { emptyState, type QueueState } from "./highlightQueue";

export interface Config {
  region: string;
  dailyCap: number;
  /** Names this installation's file in the shared folder. */
  device: string;
  /** rclone target shared between devices, if any. */
  remote?: string;
}

export class StoreBusyError extends Error {
  constructor(pid: string) {
    super(`Another kindle-mine command is running (pid ${pid}).`);
    this.name = "StoreBusyError";
  }
}

export class StoreCorruptError extends Error {
  constructor(path: string) {
    super(`${path} is not valid JSON. Fix or restore it; it was left untouched.`);
    this.name = "StoreCorruptError";
  }
}

const defaultConfig = (): Config => ({
  region: "global",
  dailyCap: 5,
  device: `${hostname().replace(/[^A-Za-z0-9-]/g, "-")}-${randomBytes(3).toString("hex")}`,
});

export function defaultDataDir(): string {
  return (
    process.env["KINDLE_MINE_HOME"] ??
    join(process.env["XDG_DATA_HOME"] ?? join(homedir(), ".local", "share"), "kindle-mine")
  );
}

/** Everything kindle-mine keeps on disk. The directory is private to the
 * user because the browser profile inside it holds the Amazon session. */
export class Store {
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
  }

  get profileDir(): string {
    const dir = join(this.dir, "browser-profile");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
  }

  /** Signing out deletes the whole browser profile: cookies, history and
   * cache, not just what one browser command would clear. */
  deleteProfile(): void {
    rmSync(join(this.dir, "browser-profile"), { recursive: true, force: true });
  }

  readConfig(): Config {
    const saved = this.read<Partial<Config>>("config.json");
    const config = { ...defaultConfig(), ...saved };
    if (!saved?.device) {
      // Dual-boot systems often share a hostname, hence the random part;
      // saved at once so it never changes.
      this.writeConfig(config);
    }
    return config;
  }

  writeConfig(config: Config): void {
    this.write("config.json", config);
  }

  get sharedCacheDir(): string {
    return join(this.dir, "shared");
  }

  readState(): QueueState {
    return { ...emptyState(), ...this.read<Partial<QueueState>>("state.json") };
  }

  writeState(state: QueueState): void {
    this.write("state.json", state);
  }

  /** Runs `task` as the only writer. A lock left by a dead process is
   * taken over, so a crash never blocks the next run. */
  async withLock<T>(task: () => Promise<T>): Promise<T> {
    const path = join(this.dir, "lock");
    this.acquire(path);
    try {
      return await task();
    } finally {
      rmSync(path, { force: true });
    }
  }

  private acquire(path: string, retried = false): void {
    try {
      const fd = openSync(path, "wx", 0o600);
      writeSync(fd, String(process.pid));
      closeSync(fd);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      const pid = readFileSync(path, "utf8").trim();
      if (retried || isAlive(Number(pid))) {
        throw new StoreBusyError(pid);
      }
      rmSync(path, { force: true });
      this.acquire(path, true);
    }
  }

  private read<T>(name: string): T | undefined {
    const path = join(this.dir, name);
    if (!existsSync(path)) {
      return undefined;
    }
    try {
      return JSON.parse(readFileSync(path, "utf8")) as T;
    } catch {
      throw new StoreCorruptError(path);
    }
  }

  /** Write-then-rename: an interrupted write never truncates the queue. */
  private write(name: string, value: unknown): void {
    const path = join(this.dir, name);
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, path);
  }
}

function isAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    // Just created and not yet written by its owner: assume it is live.
    return true;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}
