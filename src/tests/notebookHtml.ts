export interface Row {
  text?: string;
  note?: string;
  color?: string;
  location: number;
}

export function rowHtml({ text = "", note = "", color = "yellow", location }: Row): string {
  return `<div id="a${location}" class="a-row a-spacing-base">
    <input type="hidden" value="${location}" id="kp-annotation-location" />
    <div class="a-row kp-notebook-highlight kp-notebook-selectable kp-notebook-highlight-${color}"><span id="highlight">${text}</span></div>
    <div class="a-row kp-notebook-note"><span id="note">${note}</span></div>
  </div>`;
}

function pagination(token: string): string {
  return `<input type="hidden" class="kp-notebook-content-limit-state" value="${token ? "limit" : ""}" />
    <input type="hidden" class="kp-notebook-annotations-next-page-start" value="${token}" />`;
}

export function pageHtml(rows: Row[], nextToken = ""): string {
  return `<html><body><div id="kp-notebook-annotations">${pagination(nextToken)}${rows
    .map(rowHtml)
    .join("")}</div></body></html>`;
}

/** The shape without a container that later pages may use. */
export function fragmentHtml(rows: Row[], nextToken = ""): string {
  return `<html><body>${pagination(nextToken)}${rows.map(rowHtml).join("")}</body></html>`;
}
