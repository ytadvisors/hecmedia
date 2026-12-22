export const CSS_PX_PER_INCH = 96;

export const DEFAULT_BLOG_AD_SETTINGS = {
  disablePostAd: false,
  disableSidebarAd: false,
  positionMode: "default",
  positionUnit: "percent",
  positionValue: 33
};

const MANUAL_AD_MARKER_RE = /(?:<p[^>]*>\s*)?\[hec_ad\](?:\s*<\/p>)?/i;
const MANUAL_AD_MARKER_GLOBAL_RE = /(?:<p[^>]*>\s*)?\[hec_ad\](?:\s*<\/p>)?/gi;
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
]);

export function normalizePostAdSettings(raw) {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_BLOG_AD_SETTINGS };
  }
  const knownUnit =
    raw.positionUnit === "percent" || raw.positionUnit === "inches";
  const positionUnit = knownUnit ? raw.positionUnit : "percent";
  let positionValue = 33;
  if (knownUnit) {
    const fallbackVal = positionUnit === "inches" ? 2 : 33;
    const numVal = Number(raw.positionValue);
    const parsed = Number.isFinite(numVal) ? numVal : fallbackVal;
    positionValue =
      positionUnit === "inches"
        ? Math.max(0, Math.min(12, parsed))
        : Math.max(0, Math.min(100, parsed));
  }
  return {
    disablePostAd: Boolean(raw.disablePostAd),
    disableSidebarAd: Boolean(raw.disableSidebarAd),
    positionMode: raw.positionMode === "custom" ? "custom" : "default",
    positionUnit,
    positionValue
  };
}

export function stripManualAdMarkers(html) {
  if (typeof html !== "string" || !html) return "";
  return html.replace(MANUAL_AD_MARKER_GLOBAL_RE, "");
}

export function splitAtManualAdMarker(html) {
  if (typeof html !== "string" || !html) return null;
  const match = MANUAL_AD_MARKER_RE.exec(html);
  if (!match) return null;
  const before = html.slice(0, match.index);
  const after = html.slice(match.index + match[0].length);
  return { before, after };
}

/**
 * Split WordPress post HTML into balanced top-level blocks so ads always snap
 * cleanly between paragraphs/figures/headings and never split nested tags.
 */
export function splitTopLevelHtmlBlocks(html) {
  if (typeof html !== "string" || !html.trim()) return [];
  const blocks = [];
  const len = html.length;
  let idx = 0;
  let depth = 0;
  let current = "";

  const flush = () => {
    if (current.trim()) {
      blocks.push(current);
    }
    current = "";
  };

  while (idx < len) {
    const ch = html[idx];
    if (ch !== "<") {
      const nextLt = html.indexOf("<", idx);
      const end = nextLt === -1 ? len : nextLt;
      current += html.slice(idx, end);
      idx = end;
      if (depth === 0 && current.trim() && nextLt !== -1) {
        flush();
      }
      // eslint-disable-next-line no-continue
      continue;
    }

    // HTML comment (e.g. Gutenberg <!-- wp:paragraph -->)
    if (html.startsWith("<!--", idx)) {
      const closeComment = html.indexOf("-->", idx + 4);
      const end = closeComment === -1 ? len : closeComment + 3;
      current += html.slice(idx, end);
      idx = end;
      // eslint-disable-next-line no-continue
      continue;
    }

    const closeGt = html.indexOf(">", idx + 1);
    if (closeGt === -1) {
      current += html.slice(idx);
      break;
    }

    const rawTag = html.slice(idx, closeGt + 1);
    current += rawTag;
    idx = closeGt + 1;

    const tagMatch = /^<\s*(\/)?\s*([a-z0-9-]+)/i.exec(rawTag);
    if (tagMatch) {
      const isClosing = Boolean(tagMatch[1]);
      const tagName = tagMatch[2].toLowerCase();
      const isSelfClosing = rawTag.endsWith("/>") || VOID_TAGS.has(tagName);

      if (isClosing) {
        if (depth > 0) depth -= 1;
        if (depth === 0) {
          flush();
        }
      } else if (!isSelfClosing) {
        depth += 1;
      } else if (depth === 0) {
        flush();
      }
    }
  }

  flush();
  return blocks;
}

export function computeBlockIndexForPercent(blockCount, percent) {
  if (!Number.isFinite(blockCount) || blockCount <= 0) return 0;
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  return Math.min(blockCount, Math.max(0, Math.round((blockCount * clamped) / 100)));
}

export function computeBlockIndexForInches(blockHeightsPx, inches) {
  if (!Array.isArray(blockHeightsPx) || blockHeightsPx.length === 0) return 0;
  const targetPx = Math.max(0, Number(inches) || 0) * CSS_PX_PER_INCH;
  if (targetPx <= 0) return 0;
  let acc = 0;
  for (let i = 0; i < blockHeightsPx.length; i += 1) {
    acc += Math.max(0, Number(blockHeightsPx[i]) || 0);
    if (acc >= targetPx) {
      return i + 1;
    }
  }
  return blockHeightsPx.length;
}
