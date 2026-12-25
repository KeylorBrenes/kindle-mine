export type AnnotationType = "highlight" | "note";

/** Highlight colors offered by the Kindle apps. */
export type HighlightColor = "yellow" | "blue" | "pink" | "orange";

export interface KindleAnnotation {
  id: string;
  bookId: string;
  type: AnnotationType;
  text: string;
  note?: string;
  color?: HighlightColor;
  location?: string;
  page?: string;
  createdAt?: string;
  sourceUrl?: string;
  contentHash: string;
}
