import {
  CSS_PX_PER_INCH,
  computeBlockIndexForInches,
  computeBlockIndexForPercent,
  normalizePostAdSettings,
  splitAtManualAdMarker,
  splitTopLevelHtmlBlocks
} from "./blogAdPlacement";

describe("blogAdPlacement helpers", () => {
  it("normalizes global and per-post settings with safe bounds", () => {
    expect(normalizePostAdSettings(null)).toEqual({
      disablePostAd: false,
      disableSidebarAd: false,
      positionMode: "default",
      positionUnit: "percent",
      positionValue: 33
    });
    expect(
      normalizePostAdSettings({
        disablePostAd: true,
        disableSidebarAd: true,
        positionMode: "custom",
        positionUnit: "inches",
        positionValue: 25
      })
    ).toEqual({
      disablePostAd: true,
      disableSidebarAd: true,
      positionMode: "custom",
      positionUnit: "inches",
      positionValue: 12
    });
  });

  it("splits HTML cleanly at an explicit [hec_ad] marker", () => {
    const html = "<p>Intro</p><p>[hec_ad]</p><p>Body</p>";
    expect(splitAtManualAdMarker(html)).toEqual({
      before: "<p>Intro</p>",
      after: "<p>Body</p>"
    });
    expect(splitAtManualAdMarker("<p>No marker</p>")).toBeNull();
  });

  it("splits WordPress HTML into balanced top-level blocks", () => {
    const html =
      "<!-- wp:paragraph --><p>One <strong>bold</strong></p><!-- /wp:paragraph -->" +
      "<figure><img src=\"a.jpg\" alt=\"a\" /><figcaption>Cap</figcaption></figure>" +
      "<p>Three</p>";
    const blocks = splitTopLevelHtmlBlocks(html);
    expect(blocks.length).toBe(3);
    expect(blocks[0]).toContain("One");
    expect(blocks[1]).toContain("<figure>");
    expect(blocks[2]).toContain("Three");
  });

  it("computes block split index for percentage positions", () => {
    expect(computeBlockIndexForPercent(9, 0)).toBe(0);
    expect(computeBlockIndexForPercent(9, 33)).toBe(3);
    expect(computeBlockIndexForPercent(9, 50)).toBe(5);
    expect(computeBlockIndexForPercent(9, 100)).toBe(9);
  });

  it("computes block split index for inch positions using 96px/in", () => {
    expect(CSS_PX_PER_INCH).toBe(96);
    expect(computeBlockIndexForInches([60, 60, 80, 100], 0)).toBe(0);
    expect(computeBlockIndexForInches([60, 60, 80, 100], 1)).toBe(2);
    expect(computeBlockIndexForInches([60, 60, 80, 100], 2)).toBe(3);
    expect(computeBlockIndexForInches([60, 60], 5)).toBe(2);
  });
});
