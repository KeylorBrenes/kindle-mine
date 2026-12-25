import type { AmazonRegion } from "../amazon/AmazonRegion";
import {
  countHiddenAnnotations,
  parseAnnotations,
  parseNextPage,
  type NextPage,
} from "../amazon/KindleAnnotationParser";
import { KindleParseError } from "../amazon/KindleParseError";
import type { KindleReaderClient } from "../amazon/KindleReaderClient";
import type { KindleAnnotation } from "../models/KindleAnnotation";
import type { KindleBook } from "../models/KindleBook";

export interface BookAnnotations {
  annotations: KindleAnnotation[];
  /** Listed by Amazon but without text (publisher's export limit). */
  hidden: number;
}

/** Follows Amazon's pagination until the last page. Highlights appear in
 * reading order, so stopping early would lose exactly the newest ones. */
export async function fetchAllAnnotations(
  client: KindleReaderClient,
  region: AmazonRegion,
  book: KindleBook,
): Promise<BookAnnotations> {
  const byId = new Map<string, KindleAnnotation>();
  const seenTokens = new Set<string>();
  let hidden = 0;
  let page: NextPage | undefined;

  do {
    const html = await client.fetchBookAnnotationsHtml(region, book.asin ?? book.id, page);
    for (const annotation of parseAnnotations(html, book.id, region)) {
      byId.set(annotation.id, annotation);
    }
    hidden += countHiddenAnnotations(html);
    page = parseNextPage(html);
    if (page && seenTokens.has(page.token)) {
      throw new KindleParseError(`Amazon repeated a page token for book "${book.id}"`);
    }
    if (page) {
      seenTokens.add(page.token);
    }
  } while (page);

  return { annotations: [...byId.values()], hidden };
}
