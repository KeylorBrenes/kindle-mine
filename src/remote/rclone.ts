import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDeviceFile, type DeviceFile } from "../state/shared";

export class RemoteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RemoteError";
  }
}

export interface Remote {
  /** Other devices' files; `invalid` names the ones that were ignored. */
  pull(): Promise<{ files: DeviceFile[]; invalid: string[] }>;
  push(file: DeviceFile): Promise<void>;
}

/** `name:folder` as configured in rclone, or an absolute local folder
 * that some other program syncs. */
export function isValidTarget(target: string): boolean {
  return /^[A-Za-z0-9_][\w .+@-]*:[^\0\n]+$/.test(target) || /^\/[^\0\n]+$/.test(target);
}

/** Everything goes through rclone, so Google Drive, MEGA, Nextcloud, SFTP
 * and a plain folder need no code or credentials of their own here. */
export class RcloneRemote implements Remote {
  constructor(
    private readonly target: string,
    private readonly cacheDir: string,
    private readonly device: string,
  ) {
    mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
  }

  async pull(): Promise<{ files: DeviceFile[]; invalid: string[] }> {
    const own = `${this.device}.json`;
    // The folder must exist for the first device's copy to succeed.
    await rclone("mkdir", this.target);
    await rclone(
      "copy",
      "--max-depth=1",
      "--max-size=20M",
      `--filter=- /${own}`,
      "--filter=+ /*.json",
      "--filter=- *",
      this.target,
      this.cacheDir,
    );

    const files: DeviceFile[] = [];
    const invalid: string[] = [];
    for (const name of readdirSync(this.cacheDir)) {
      if (!name.endsWith(".json") || name === own) {
        continue;
      }
      const file = parseDeviceFile(readFileSync(join(this.cacheDir, name), "utf8"));
      if (file) {
        files.push(file);
      } else {
        invalid.push(name);
      }
    }
    return { files, invalid };
  }

  async push(file: DeviceFile): Promise<void> {
    const name = `${this.device}.json`;
    const path = join(this.cacheDir, name);
    writeFileSync(path, `${JSON.stringify(file)}\n`, { mode: 0o600 });
    await rclone("copyto", path, `${this.target.replace(/\/$/, "")}/${name}`);
  }
}

const RCLONE_TIMEOUT_MS = 60_000;

function rclone(command: "mkdir" | "copy" | "copyto", ...args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      "rclone",
      [command, "--retries=1", "--low-level-retries=2", "--contimeout=10s", ...args],
      { timeout: RCLONE_TIMEOUT_MS },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve();
        } else if (error.code === "ENOENT") {
          reject(new RemoteError("rclone is not installed."));
        } else {
          const reason = stderr.trim().split("\n").at(-1) ?? error.message;
          reject(new RemoteError(`rclone ${command} failed: ${reason}`));
        }
      },
    );
  });
}
