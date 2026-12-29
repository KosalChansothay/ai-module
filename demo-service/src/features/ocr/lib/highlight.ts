import type { OcrBbox, OcrBlock, OcrTableCell } from "@/features/ocr/lib/types";

export interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildHighlightRegex(query: string | null | undefined): RegExp | null {
  if (!query) return null;
  const normalized = query.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  const pattern = normalized
    .split(" ")
    .map((part) => escapeRegex(part))
    .join("\\s+");
  return new RegExp(pattern, "gi");
}

export function matchExists(text: string, query: string | null | undefined): boolean {
  const regex = buildHighlightRegex(query);
  if (!regex) return false;
  return regex.test(text);
}

function splitText(value: string, regex: RegExp): HastNode[] | null {
  const local = new RegExp(regex.source, regex.flags);
  const parts: HastNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = local.exec(value)) !== null) {
    if (match[0].length === 0) {
      local.lastIndex += 1;
      continue;
    }
    if (match.index > last) {
      parts.push({ type: "text", value: value.slice(last, match.index) });
    }
    parts.push({
      type: "element",
      tagName: "mark",
      properties: { className: ["ocr-preview-hl"] },
      children: [{ type: "text", value: match[0] }],
    });
    last = match.index + match[0].length;
  }
  if (parts.length === 0) return null;
  if (last < value.length) {
    parts.push({ type: "text", value: value.slice(last) });
  }
  return parts;
}

function walkTree(node: HastNode, regex: RegExp, inCode: boolean): void {
  if (!node.children || node.children.length === 0) return;
  const skipChildren = inCode || node.tagName === "pre" || node.tagName === "code";
  const nextChildren: HastNode[] = [];
  for (const child of node.children) {
    if (child.type === "text" && !skipChildren && child.value) {
      const parts = splitText(child.value, regex);
      if (parts) {
        nextChildren.push(...parts);
        continue;
      }
    } else if (child.type === "element") {
      walkTree(child, regex, skipChildren);
    }
    nextChildren.push(child);
  }
  node.children = nextChildren;
}

export function createHighlightPlugin(query: string | null | undefined) {
  const regex = buildHighlightRegex(query);
  return () => (tree: HastNode) => {
    if (!regex) return;
    walkTree(tree, regex, false);
  };
}

function tableCells(block: OcrBlock): OcrTableCell[] {
  const cells: OcrTableCell[] = [];
  if (Array.isArray(block.header)) {
    for (const cell of block.header) {
      if (cell && typeof cell === "object") cells.push(cell);
    }
  }
  if (Array.isArray(block.rows)) {
    for (const row of block.rows) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        if (cell && typeof cell === "object") cells.push(cell);
      }
    }
  }
  return cells;
}

function bboxContains(bbox: OcrBbox, x: number, y: number): boolean {
  return (
    x >= bbox.x &&
    x <= bbox.x + bbox.width &&
    y >= bbox.y &&
    y <= bbox.y + bbox.height
  );
}

export function pickHighlightQuery(
  itemText: string,
  item: { x: number; y: number; width: number; height: number },
  block: OcrBlock | undefined,
  markdown: string,
): string | null {
  const candidates: string[] = [];
  const trimmedItem = itemText.trim();
  if (trimmedItem) candidates.push(trimmedItem);

  if (block) {
    const centerX = item.x + item.width / 2;
    const centerY = item.y + item.height / 2;
    for (const cell of tableCells(block)) {
      const cellText = cell.text?.trim();
      if (!cellText) continue;
      if (cell.bbox && bboxContains(cell.bbox, centerX, centerY)) {
        candidates.push(cellText);
      }
    }
    const blockText = block.text?.trim();
    if (blockText) candidates.push(blockText);
  }

  for (const candidate of candidates) {
    if (matchExists(markdown, candidate)) return candidate;
  }
  return trimmedItem || null;
}
