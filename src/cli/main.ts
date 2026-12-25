import "../node/domShim";
import { CdpAmazonAuthService } from "../amazon/AmazonAuthService";
import { CdpKindleReaderClient } from "../amazon/KindleReaderClient";
import { RcloneRemote } from "../remote/rclone";
import { defaultDataDir, Store } from "../state/Store";
import { Logger } from "../utils/logger";
import { run } from "./run";

const logger = new Logger({ level: process.env["KINDLE_MINE_DEBUG"] ? "debug" : "warn" });
const store = new Store(defaultDataDir());
const profileDir = () => store.profileDir;

void run(process.argv.slice(2), {
  store,
  client: new CdpKindleReaderClient(profileDir, logger),
  auth: new CdpAmazonAuthService(profileDir, logger),
  openRemote: (target, device) => new RcloneRemote(target, store.sharedCacheDir, device),
  warn: (message) => logger.warn(message),
  now: () => new Date(),
  out: (text) => process.stdout.write(`${text}\n`),
}).then((code) => {
  process.exitCode = code;
});
