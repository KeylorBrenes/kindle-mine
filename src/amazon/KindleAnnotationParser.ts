import type { AnnotationType, HighlightColor, KindleAnnotation } from "../models/KindleAnnotation";
import { normalizeForHash, sha256Hex } from "../utils/hash";
import type { AmazonRegion } from "./AmazonRegion";
import { elementAttr, elementText, parseHtmlDocument } from "./htmlDocument";
import { KindleParseError } from "./KindleParseError";

const ANNOTATIONS_CONTAINER_SELECTOR = "#kp-notebook-annotations";
/**
 * Confirmed against a real, live account on 2026-08-07 (see
 * docs/upstream/risks.md R-02): Amazon no longer marks up an individual
 * annotation with a semantic `.kp-notebook-annotation` class - each is
 * a `div` with a generated `id` and Amazon's generic layout classes
 * `a-row a-spacing-base`, as a direct child of `#kp-notebook-annotations`
 * alongside two unrelated hidden `<input>`s (pagination state) and an
 * `#empty-annotations-pane` shown only when the book has none. The `>`
 * (direct child) and compound class match are both load-bearing here:
 * `a-row`/`a-spacing-base` alone are generic Amazon utility classes used
 * all over the page, so an unscoped match would false-positive - notably
 * for CdpPage.waitForSelector(), which resolves on the *first* DOM match
 * anywhere on the page, not just within this container.
 */
export const ANNOTATION_SELECTOR = "#kp-notebook-annotations > div.a-row.a-spacing-base";

/** Pages after the first may come back as a bare fragment, without the
 * container, so rows there are recognized by the annotation input that
 * only they carry. */
export const CONTINUATION_SELECTOR = "div.a-row.a-spacing-base #kp-annotation-location";
const FRAGMENT_ROW_SELECTOR = "div.a-row.a-spacing-base";
const NEXT_PAGE_TOKEN_SELECTOR = ".kp-notebook-annotations-next-page-start";
const CONTENT_LIMIT_STATE_SELECTOR = ".kp-notebook-content-limit-state";
const HIGHLIGHT_COLOR_PATTERN = /kp-notebook-highlight-(yellow|blue|pink|orange)\b/;

export interface NextPage {
  token: string;
  contentLimitState: string;
}

/** Where the next page of a book's annotations starts, or `undefined`
 * on the last one. Amazon leaves the field empty when there is no more. */
export function parseNextPage(html: string): NextPage | undefined {
  const document = parseHtmlDocument(html);
  const token = firstNonEmpty(
    elementAttr(document.querySelector(NEXT_PAGE_TOKEN_SELECTOR), "value"),
  );
  if (!token) {
    return undefined;
  }
  return {
    token,
    contentLimitState:
      elementAttr(document.querySelector(CONTENT_LIMIT_STATE_SELECTOR), "value") ?? "",
  };
}

/** Annotations Amazon lists without their text, which is what it does
 * past the publisher's export limit. */
export function countHiddenAnnotations(html: string): number {
  return annotationRows(parseHtmlDocument(html)).filter(
    (el) =>
      el.querySelector("#kp-annotation-location") !== null &&
      elementText(el.querySelector("#highlight")).length === 0 &&
      elementText(el.querySelector("#note")).length === 0,
  ).length;
}

function annotationRows(document: Document): Element[] {
  const scoped = Array.from(document.querySelectorAll(ANNOTATION_SELECTOR));
  if (scoped.length > 0 || document.querySelector(ANNOTATIONS_CONTAINER_SELECTOR)) {
    return scoped;
  }
  return Array.from(document.querySelectorAll(FRAGMENT_ROW_SELECTOR)).filter(
    (el) => el.querySelector("#kp-annotation-location") !== null,
  );
}

function parseColor(el: Element): HighlightColor | undefined {
  const className = elementAttr(el.querySelector(".kp-notebook-highlight"), "class") ?? "";
  return HIGHLIGHT_COLOR_PATTERN.exec(className)?.[1] as HighlightColor | undefined;
}

/**
 * Pure function: HTML string + owning book id in, KindleAnnotation[]
 * out. No network, no Electron, no Obsidian API - unit tested against
 * static HTML fixtures in src/tests/fixtures. Also owns deterministic
 * annotation id / content hash generation (docs/upstream/architecture.md §6):
 * Amazon exposes no stable per-annotation id in the scraped HTML, so
 * `id` is derived from region + book + type + location + text (see
 * below re: date), while `contentHash` covers only the mutable
 * text/note content so a future differential sync (Phase 4+) can
 * distinguish "moved" from "edited". Selectors are best-effort per
 * docs/upstream/risks.md R-02.
 *
 * `page` and `createdAt` are always left `undefined` (both are already
 * optional on `KindleAnnotation` - see R-10): as of the 2026-08-07
 * confirmation above, the live page exposes neither a page number nor a
 * per-annotation date anywhere in an individual annotation's markup -
 * only `Location: N` remains as a hidden `<input>` value. If Amazon
 * reintroduces either, only this file needs to change.
 */
export function parseAnnotations(
  html: string,
  bookId: string,
  region: AmazonRegion,
): KindleAnnotation[] {
  if (html.trim().length === 0) {
    throw new KindleParseError("received empty annotations page HTML");
  }

  const document = parseHtmlDocument(html);

  const rows = annotationRows(document);

  if (
    rows.length === 0 &&
    !document.querySelector(ANNOTATIONS_CONTAINER_SELECTOR) &&
    !document.querySelector(NEXT_PAGE_TOKEN_SELECTOR)
  ) {
    throw new KindleParseError(
      `could not find the annotations container ("${ANNOTATIONS_CONTAINER_SELECTOR}") for book "${bookId}" in region "${region.id}"`,
    );
  }

  const annotations: KindleAnnotation[] = [];

  for (const el of rows) {
    const highlightText = elementText(el.querySelector("#highlight"));
    const noteTextRaw = elementText(el.querySelector("#note"));
    const note = noteTextRaw.length > 0 ? noteTextRaw : undefined;

    // Amazon's UI can't produce a note without an underlying highlight,
    // but defensively drop any block with neither so a stray/empty row
    // never becomes a phantom annotation.
    if (highlightText.length === 0 && !note) {
      continue;
    }

    const type: AnnotationType = highlightText.length > 0 ? "highlight" : "note";
    const text = highlightText.length > 0 ? highlightText : (note ?? "");

    const location = firstNonEmpty(
      elementAttr(el.querySelector("#kp-annotation-location"), "value"),
    );

    const id = sha256Hex(
      [region.id, bookId, type, location ?? "", normalizeForHash(text)].join("|"),
    );
    const contentHash = sha256Hex([normalizeForHash(text), normalizeForHash(note ?? "")].join("|"));

    annotations.push({
      id,
      bookId,
      type,
      text,
      note: type === "highlight" ? note : undefined,
      color: parseColor(el),
      location,
      sourceUrl: location
        ? `${region.kindleReaderUrl}/notebook?asin=${bookId}&location=${location}`
        : `${region.kindleReaderUrl}/notebook?asin=${bookId}`,
      contentHash,
    });
  }

  return annotations;
}

function firstNonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
