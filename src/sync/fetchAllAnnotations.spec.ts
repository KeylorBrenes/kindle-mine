import { describe, expect, it, vi } from "vitest";
import { getAmazonRegion } from "../amazon/AmazonRegion";
import { KindleParseError } from "../amazon/KindleParseError";
import type { KindleReaderClient } from "../amazon/KindleReaderClient";
import { fragmentHtml, pageHtml } from "../tests/notebookHtml";
import { fetchAllAnnotations } from "./fetchAllAnnotations";

const region = getAmazonRegion("global");
const book = { id: "B1", asin: "B1", title: "Novel", authors: [], region: "global" };

function clientReturning(...pages: string[]) {
  const fetchBookAnnotationsHtml = vi.fn<KindleReaderClient["fetchBookAnnotationsHtml"]>();
  for (const page of pages) {
    fetchBookAnnotationsHtml.mockResolvedValueOnce(page);
  }
  return { fetchBookListHtml: vi.fn(), fetchBookAnnotationsHtml };
}

describe("fetchAllAnnotations", () => {
  it("follows every page, with or without the container, and reads the colors", async () => {
    const client = clientReturning(
      pageHtml([{ text: "One.", location: 1 }], "t2"),
      fragmentHtml([{ text: "Two.", color: "blue", location: 2 }], "t3"),
      fragmentHtml([{ text: "Three.", color: "orange", note: "why?", location: 3 }]),
    );

    const { annotations } = await fetchAllAnnotations(client, region, book);

    expect(annotations.map((a) => [a.text, a.color, a.note])).toEqual([
      ["One.", "yellow", undefined],
      ["Two.", "blue", undefined],
      ["Three.", "orange", "why?"],
    ]);
    expect(client.fetchBookAnnotationsHtml).toHaveBeenNthCalledWith(2, region, "B1", {
      token: "t2",
      contentLimitState: "limit",
    });
  });

  it("fails instead of looping when Amazon repeats a token", async () => {
    const page = pageHtml([{ text: "One.", location: 1 }], "same");
    await expect(fetchAllAnnotations(clientReturning(page, page), region, book)).rejects.toThrow(
      KindleParseError,
    );
  });

  it("counts highlights whose text the publisher's limit hides", async () => {
    const client = clientReturning(pageHtml([{ text: "Seen.", location: 1 }, { location: 2 }]));
    const result = await fetchAllAnnotations(client, region, book);
    expect(result.annotations).toHaveLength(1);
    expect(result.hidden).toBe(1);
  });
});
