import { parseHTML } from "linkedom";

/**
 * The code inherited from Kindle Bridge was written for Obsidian's
 * renderer, so it expects `window` timers and a global `DOMParser`.
 * Providing both here keeps `src/amazon` close to upstream, which makes
 * it cheap to pull in its fixes when Amazon changes the page.
 */
class HeadlessDomParser {
  parseFromString(markup: string, _type: string): Document {
    return parseHTML(markup).document as Document;
  }
}

Object.defineProperty(globalThis, "window", {
  value: globalThis,
  configurable: true,
  writable: true,
});
Object.defineProperty(globalThis, "DOMParser", {
  value: HeadlessDomParser,
  configurable: true,
  writable: true,
});
