import React from "react";
import { render, screen } from "@testing-library/react";
import fixture from "../../fixtures/ad-placements.json";
import AdSlot, {
  AD_PLACEMENT_SLOTS,
  AD_TRACKING_ENABLED,
  AdSlotCard,
  validateAdCreative
} from "./index";
import { SideNavigation } from "../SideNavigation";
import ListOfPosts from "../ListOfPosts";
import SingleVideoPost from "../SingleVideoPost";

const populatedMap = fixture.allPopulated.data.adPlacements.reduce(
  (acc, row) => {
    acc[row.slot] = row.ad;
    return acc;
  },
  {}
);

describe("AdSlot contract & validation (#3153 / #3154)", () => {
  it("renders every populated slot from the shared fixture with sponsored rel, target, label, and dimensions", () => {
    fixture.allPopulated.data.adPlacements.forEach(row => {
      const { container, unmount } = render(
        <AdSlot slot={row.slot} ad={row.ad} />
      );
      const aside = container.querySelector(`[data-ad-slot="${row.slot}"]`);
      expect(aside).toBeInTheDocument();
      expect(screen.getByText(row.ad.label)).toBeInTheDocument();
      const link = aside.querySelector("a");
      expect(link).toHaveAttribute("href", row.ad.targetUrl);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "sponsored noopener noreferrer");
      const img = screen.getByAltText(row.ad.alt);
      expect(img).toHaveAttribute("src", row.ad.imageUrl);
      expect(img).toHaveAttribute("width", String(row.ad.imageWidth));
      expect(img).toHaveAttribute("height", String(row.ad.imageHeight));
      unmount();
    });
  });

  it("renders nothing when a slot is empty (mixed & allEmpty fixtures)", () => {
    const emptyRow = fixture.mixed.data.adPlacements.find(
      row => row.slot === AD_PLACEMENT_SLOTS.HOMEPAGE_AFTER_VIDEOS
    );
    expect(emptyRow.ad).toBeNull();
    const { container } = render(
      <AdSlot slot={emptyRow.slot} ad={emptyRow.ad} />
    );
    expect(container.firstChild).toBeNull();

    fixture.allEmpty.data.adPlacements.forEach(row => {
      const res = render(<AdSlot slot={row.slot} ad={row.ad} />);
      expect(res.container.firstChild).toBeNull();
      res.unmount();
    });
  });

  it("rejects missing/disallowed labels, missing alt, and non-http(s) URLs by returning null", () => {
    const valid = populatedMap.SIDEBAR_ABOVE_EDUCATORS;
    expect(validateAdCreative({ ...valid, label: "" })).toBeNull();
    expect(validateAdCreative({ ...valid, label: "Advertisement" })).toBeNull();
    expect(validateAdCreative({ ...valid, alt: "   " })).toBeNull();
    expect(
      validateAdCreative({
        ...valid,
        targetUrl: ["javascript", ":alert(1)"].join("")
      })
    ).toBeNull();
    expect(
      validateAdCreative({ ...valid, imageUrl: "data:image/png;base64,abc" })
    ).toBeNull();

    const { container } = render(
      <AdSlotCard
        slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
        ad={{ ...valid, label: "Advertisement" }}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("ships with ad tracking disabled by default and fires no tracking calls", () => {
    expect(AD_TRACKING_ENABLED).toBe(false);
    const valid = {
      ...populatedMap.SIDEBAR_ABOVE_EDUCATORS,
      impressionId: "imp-123"
    };
    const normalized = validateAdCreative(valid);
    expect(normalized.impressionId).toBeNull();
  });
});

describe("HEC 3-placement layout integration", () => {
  it("renders Placement 1 (SIDEBAR_ABOVE_EDUCATORS) above For Educators in SideNavigation", () => {
    const { container } = render(
      <SideNavigation
        sidebarAd={populatedMap.SIDEBAR_ABOVE_EDUCATORS}
        railPromo={{
          url: "/educators",
          alt: "For Educators",
          image: { sourceUrl: "https://hecmedia.org/educators.png" }
        }}
      >
        <div>Sidebar child</div>
      </SideNavigation>
    );
    const adEl = container.querySelector(
      '[data-ad-slot="SIDEBAR_ABOVE_EDUCATORS"]'
    );
    const promoEl = container.querySelector(".rail-promo");
    expect(adEl).toBeInTheDocument();
    expect(promoEl).toBeInTheDocument();
    const nodes = Array.from(container.querySelectorAll("*"));
    expect(nodes.indexOf(adEl)).toBeLessThan(nodes.indexOf(promoEl));
  });

  it("renders Placement 2 (HOMEPAGE_AFTER_VIDEOS) immediately after the 3 Columns row in ListOfPosts", () => {
    const samplePosts = [1, 2, 3, 4, 5].map(n => ({
      slug: `post-${n}`,
      title: `Post ${n}`,
      categories: { edges: [] },
      postDetails: { isVideo: n <= 4 }
    }));
    const { container } = render(
      <ListOfPosts
        posts={samplePosts}
        link={{ page: "posts" }}
        design={{
          defaultRowLayout: "Single Column",
          defaultDisplayType: "Post",
          newRowLayout: [
            { rowLayout: "Featured", displayType: "Post" },
            { rowLayout: "3 Columns", displayType: "Post" },
            { rowLayout: "Single Column", displayType: "Post" }
          ]
        }}
        homepageAdSlot={AD_PLACEMENT_SLOTS.HOMEPAGE_AFTER_VIDEOS}
        homepageAd={populatedMap.HOMEPAGE_AFTER_VIDEOS}
      />
    );
    const adEl = container.querySelector(
      '[data-ad-slot="HOMEPAGE_AFTER_VIDEOS"]'
    );
    expect(adEl).toBeInTheDocument();
    const rowThreeCols = container.querySelector('[id="1"]');
    expect(rowThreeCols.contains(adEl)).toBe(true);
  });

  it("renders Placement 3 (POST_VIDEO_UNDER_HERO) under the top video in SingleVideoPost", () => {
    const { container } = render(
      <SingleVideoPost
        post={{
          title: "Sample Video",
          videoUrl: "https://youtu.be/dQw4w9WgXcQ",
          link: "https://hecmedia.org/posts/sample-video",
          content: "<p>Video body</p>"
        }}
        postAd={populatedMap.POST_VIDEO_UNDER_HERO}
      />
    );
    const adEl = container.querySelector(
      '[data-ad-slot="POST_VIDEO_UNDER_HERO"]'
    );
    const contentEl = container.querySelector(".blog-content");
    expect(adEl).toBeInTheDocument();
    expect(contentEl).toBeInTheDocument();
    const nodes = Array.from(container.querySelectorAll("*"));
    expect(nodes.indexOf(adEl)).toBeLessThan(nodes.indexOf(contentEl));
  });
});
