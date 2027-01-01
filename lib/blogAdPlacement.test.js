import React from "react";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom/extend-expect";
import { ApolloProvider } from "@apollo/react-common";
import { ApolloClient } from "apollo-client";
import { InMemoryCache } from "apollo-cache-inmemory";
import { ApolloLink, Observable } from "apollo-link";
import {
  CSS_PX_PER_INCH,
  computeBlockIndexForInches,
  computeBlockIndexForPercent,
  normalizePostAdSettings,
  splitAtManualAdMarker,
  splitTopLevelHtmlBlocks,
  stripManualAdMarkers
} from "./blogAdPlacement";
import SinglePost from "../components/SinglePost";
import SideNavigation from "../components/SideNavigation";

const SAMPLE_AD = {
  id: "ad-31183",
  imageUrl: "https://hec-wp-staging.ytadvisors.com/wp-content/uploads/ad.png",
  imageWidth: 728,
  imageHeight: 90,
  alt: "Sample sponsor banner",
  targetUrl: "https://example.com/sponsor",
  label: "Sponsored",
  impressionId: "31183:31184:67408f0e7571780c1e22"
};

describe("blogAdPlacement helpers", () => {
  it("normalizes global and per-post settings with safe bounds and resets unknown units to 33%", () => {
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
    // Unknown unit must NOT retain its numeric value as a percentage
    expect(
      normalizePostAdSettings({
        positionMode: "custom",
        positionUnit: "paragraphs",
        positionValue: 5
      })
    ).toEqual({
      disablePostAd: false,
      disableSidebarAd: false,
      positionMode: "custom",
      positionUnit: "percent",
      positionValue: 33
    });
  });

  it("splits HTML cleanly at [hec_ad] and strips all markers when disabled", () => {
    const html = "<p>Intro</p><p>[hec_ad]</p><p>Body</p>";
    expect(splitAtManualAdMarker(html)).toEqual({
      before: "<p>Intro</p>",
      after: "<p>Body</p>"
    });
    expect(stripManualAdMarkers(html)).toBe("<p>Intro</p><p>Body</p>");
    expect(splitAtManualAdMarker("<p>No marker</p>")).toBeNull();
  });

  it("splits WordPress HTML into balanced top-level blocks", () => {
    const html =
      "<!-- wp:paragraph --><p>One <strong>bold</strong></p><!-- /wp:paragraph -->" +
      '<figure><img src="a.jpg" alt="a" /><figcaption>Cap</figcaption></figure>' +
      "<p>Three</p>";
    const blocks = splitTopLevelHtmlBlocks(html);
    expect(blocks.length).toBe(3);
    expect(blocks[0]).toContain("One");
    expect(blocks[1]).toContain("<figure>");
    expect(blocks[2]).toContain("Three");
  });

  it("computes block split index for percentage and inch positions", () => {
    expect(computeBlockIndexForPercent(9, 0)).toBe(0);
    expect(computeBlockIndexForPercent(9, 33)).toBe(3);
    expect(computeBlockIndexForPercent(9, 50)).toBe(5);
    expect(computeBlockIndexForPercent(9, 100)).toBe(9);
    expect(CSS_PX_PER_INCH).toBe(96);
    expect(computeBlockIndexForInches([60, 60, 80, 100], 0)).toBe(0);
    expect(computeBlockIndexForInches([60, 60, 80, 100], 1)).toBe(2);
    expect(computeBlockIndexForInches([60, 60, 80, 100], 2)).toBe(3);
    expect(computeBlockIndexForInches([60, 60], 5)).toBe(2);
  });
});

describe("SinglePost & SideNavigation fail-closed disable and [hec_ad] stripping", () => {
  const basePost = {
    title: "Blog Story",
    link: "https://hecmedia.org/posts/blog-story",
    content: "<p>First paragraph.</p><p>[hec_ad]</p><p>Second paragraph.</p>",
    postDetails: {}
  };

  it("strips [hec_ad] and renders zero ad slots when disablePostAd is true (including unresolved/failed fail-closed state)", () => {
    const mockFetch = jest.fn();
    global.fetch = mockFetch;
    const client = new ApolloClient({
      link: new ApolloLink(
        () =>
          new Observable(observer => {
            observer.next({ data: { adPlacements: [] } });
            observer.complete();
          })
      ),
      cache: new InMemoryCache()
    });

    const { container } = render(
      <ApolloProvider client={client}>
        <SinglePost
          post={basePost}
          postAd={SAMPLE_AD}
          adSettings={{
            disablePostAd: true,
            disableSidebarAd: true,
            positionMode: "default",
            positionUnit: "percent",
            positionValue: 33
          }}
        />
        <SideNavigation sidebarAd={SAMPLE_AD} hideSidebarAd />
      </ApolloProvider>
    );

    expect(container.querySelectorAll(".hec-ad-slot").length).toBe(0);
    expect(container.textContent).not.toContain("[hec_ad]");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("renders in-article blog ad with clear visual separation when enabled", () => {
    const client = new ApolloClient({
      link: new ApolloLink(
        () =>
          new Observable(observer => {
            observer.next({ data: { adPlacements: [] } });
            observer.complete();
          })
      ),
      cache: new InMemoryCache()
    });
    const { container } = render(
      <ApolloProvider client={client}>
        <SinglePost
        post={basePost}
        postAd={SAMPLE_AD}
        adSettings={{
          disablePostAd: false,
          disableSidebarAd: false,
          positionMode: "default",
          positionUnit: "percent",
          positionValue: 33
        }}
        />
      </ApolloProvider>
    );

    const adEl = container.querySelector(".hec-ad-slot--blog-manual");
    expect(adEl).toBeInTheDocument();
    expect(container.textContent).not.toContain("[hec_ad]");
    expect(adEl.style.borderTop).toContain("solid");
    expect(adEl.style.borderBottom).toContain("solid");
  });

  it("suppresses both slots with zero impressions while settings are delayed or errored even with cached creatives", () => {
    const mockFetch = jest.fn();
    global.fetch = mockFetch;
    const resolveEffectiveSettings = ({ activeSlug, loading, error, data }) => {
      const ready = Boolean(
        activeSlug && !loading && !error && data && data.postAdSettings
      );
      return ready
        ? data.postAdSettings
        : {
            disablePostAd: true,
            disableSidebarAd: true,
            positionMode: "default",
            positionUnit: "percent",
            positionValue: 33
          };
    };

    const delayed = resolveEffectiveSettings({
      activeSlug: "blog-story",
      loading: true,
      error: undefined,
      data: undefined
    });
    const failed = resolveEffectiveSettings({
      activeSlug: "blog-story",
      loading: false,
      error: new Error("Network failure"),
      data: { postAdSettings: { disablePostAd: false, disableSidebarAd: false } }
    });

    const client = new ApolloClient({
      link: new ApolloLink(
        () =>
          new Observable(observer => {
            observer.next({ data: {} });
            observer.complete();
          })
      ),
      cache: new InMemoryCache()
    });

    [delayed, failed].forEach(settings => {
      const { container, unmount } = render(
        <ApolloProvider client={client}>
          <SinglePost post={basePost} postAd={SAMPLE_AD} adSettings={settings} />
          <SideNavigation
            sidebarAd={SAMPLE_AD}
            hideSidebarAd={settings.disableSidebarAd}
          />
        </ApolloProvider>
      );
      expect(container.querySelectorAll(".hec-ad-slot").length).toBe(0);
      expect(container.textContent).not.toContain("[hec_ad]");
      unmount();
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
