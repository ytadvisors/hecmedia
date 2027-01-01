import React from "react";
import { act, fireEvent, render, screen, wait } from "@testing-library/react";
import { ApolloClient } from "apollo-client";
import { InMemoryCache } from "apollo-cache-inmemory";
import { ApolloLink, Observable } from "apollo-link";
import { ApolloProvider } from "@apollo/react-hooks";
import fixture from "../../fixtures/ad-placements.json";
import AdSlot, {
  AD_PLACEMENT_SLOTS,
  AD_TRACKING_ENABLED,
  AdSlotCard,
  validateAdCreative,
  parseImpressionId,
  getAdTrackingEndpoint,
  sendAdTrackingEvent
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

// Stand-in for the browser's IntersectionObserver (jsdom has none).
let observers = [];
class MockIntersectionObserver {
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.element = null;
    observers.push(this);
  }

  observe(element) {
    this.element = element;
  }

  disconnect() {
    this.element = null;
  }
}

function setAdVisibility(ratio) {
  act(() => {
    observers
      .filter(observer => observer.element)
      .forEach(observer =>
        observer.callback([
          {
            target: observer.element,
            isIntersecting: ratio > 0,
            intersectionRatio: ratio
          }
        ])
      );
  });
}

beforeEach(() => {
  observers = [];
  window.IntersectionObserver = MockIntersectionObserver;
});

afterEach(() => {
  delete window.IntersectionObserver;
});

function createMockApolloClient(responder) {
  const link = new ApolloLink(
    operation =>
      new Observable(observer => {
        const result = responder(operation);
        if (result instanceof Error) {
          observer.error(result);
        } else {
          observer.next(result);
          observer.complete();
        }
      })
  );
  return new ApolloClient({
    link,
    cache: new InMemoryCache()
  });
}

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
    expect(validateAdCreative({ ...valid, label: "   " })).toBeNull();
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

  it("renders no image and no link in any slot when the label is missing, null, blank or invalid (#3154)", () => {
    const valid = populatedMap.HOMEPAGE_AFTER_VIDEOS;
    expect(validateAdCreative(valid)).not.toBeNull();
    const missing = { ...valid };
    delete missing.label;
    const unlabelled = [
      missing,
      { ...valid, label: null },
      { ...valid, label: "" },
      { ...valid, label: "   " },
      { ...valid, label: "None" },
      { ...valid, label: "Advertisement" },
      { ...valid, label: 42 }
    ];
    Object.values(AD_PLACEMENT_SLOTS).forEach(slot => {
      unlabelled.forEach(ad => {
        expect(validateAdCreative(ad)).toBeNull();
        const { container, unmount } = render(<AdSlot slot={slot} ad={ad} />);
        expect(container.querySelector("img")).toBeNull();
        expect(container.querySelector("a")).toBeNull();
        expect(container.firstChild).toBeNull();
        unmount();
      });
    });
  });

  it("keeps every allowed label visible next to its ad (#3154)", () => {
    const valid = populatedMap.HOMEPAGE_AFTER_VIDEOS;
    ["Sponsored", "Underwriter", "Supported"].forEach(label => {
      const { container, unmount } = render(
        <AdSlot
          slot={AD_PLACEMENT_SLOTS.HOMEPAGE_AFTER_VIDEOS}
          ad={{ ...valid, label }}
        />
      );
      expect(screen.getByText(label)).toBeVisible();
      expect(container.querySelector("img")).not.toBeNull();
      expect(container.querySelector("a")).not.toBeNull();
      unmount();
    });
  });

  it("ships with ad tracking disabled by default and fires zero impression or click callbacks", () => {
    expect(AD_TRACKING_ENABLED).toBe(false);
    const valid = {
      ...populatedMap.SIDEBAR_ABOVE_EDUCATORS,
      impressionId: "imp-123"
    };
    expect(validateAdCreative(valid).impressionId).toBeNull();

    const onImpression = jest.fn();
    const onClick = jest.fn();
    const { container, rerender } = render(
      <AdSlot
        slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
        ad={valid}
        onImpression={onImpression}
        onClick={onClick}
      />
    );
    rerender(
      <AdSlot
        slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
        ad={{ ...valid }}
        onImpression={onImpression}
        onClick={onClick}
      />
    );
    fireEvent.click(container.querySelector("a"));
    expect(onImpression).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("fires one impression across ordinary rerenders and fires click hook when tracking is explicitly enabled", () => {
    const valid = {
      ...populatedMap.SIDEBAR_ABOVE_EDUCATORS,
      impressionId: "imp-enabled-1"
    };
    const onImpression = jest.fn();
    const onClick = jest.fn();

    const { container, rerender } = render(
      <AdSlot
        slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
        ad={valid}
        trackingEnabled
        onImpression={onImpression}
        onClick={onClick}
      />
    );

    expect(onImpression).not.toHaveBeenCalled();
    setAdVisibility(0.5);
    expect(onImpression).toHaveBeenCalledTimes(1);
    expect(onImpression).toHaveBeenCalledWith({
      slot: AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS,
      adId: valid.id,
      impressionId: "imp-enabled-1"
    });

    rerender(
      <AdSlot
        slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
        ad={{ ...valid }}
        trackingEnabled
        onImpression={onImpression}
        onClick={onClick}
      />
    );
    expect(onImpression).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector("a"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledWith({
      slot: AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS,
      adId: valid.id,
      impressionId: "imp-enabled-1",
      targetUrl: valid.targetUrl
    });

    rerender(
      <AdSlot
        slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
        ad={{ ...valid, impressionId: "imp-enabled-2" }}
        trackingEnabled
        onImpression={onImpression}
        onClick={onClick}
      />
    );
    expect(onImpression).toHaveBeenCalledTimes(1);
    setAdVisibility(0.5);
    expect(onImpression).toHaveBeenCalledTimes(2);
  });

  describe("impression at 50% visibility (#3321)", () => {
    const renderAd = props => {
      const onImpression = jest.fn();
      render(
        <AdSlot
          slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS}
          ad={{
            ...populatedMap.SIDEBAR_ABOVE_EDUCATORS,
            impressionId: "imp-visible-1"
          }}
          trackingEnabled
          onImpression={onImpression}
          {...props}
        />
      );
      return onImpression;
    };

    it("sends nothing below 50%", () => {
      const onImpression = renderAd();
      expect(observers).toHaveLength(1);
      expect(observers[0].options.threshold).toBe(0.5);
      setAdVisibility(0);
      setAdVisibility(0.49);
      expect(onImpression).not.toHaveBeenCalled();
    });

    it("sends exactly one at 50%", () => {
      const onImpression = renderAd();
      setAdVisibility(0.5);
      expect(onImpression).toHaveBeenCalledTimes(1);
    });

    it("still has one after scrolling away and back", () => {
      const onImpression = renderAd();
      // Keep the callback, so a late event after disconnect is covered too.
      const { callback } = observers[0];
      setAdVisibility(0.5);
      setAdVisibility(0);
      setAdVisibility(1);
      act(() => callback([{ isIntersecting: true, intersectionRatio: 1 }]));
      expect(onImpression).toHaveBeenCalledTimes(1);
    });

    it("sends nothing when tracking is disabled", () => {
      const onImpression = renderAd({ trackingEnabled: false });
      setAdVisibility(1);
      expect(observers).toHaveLength(0);
      expect(onImpression).not.toHaveBeenCalled();
    });

    it("sends nothing when the browser cannot measure visibility", () => {
      delete window.IntersectionObserver;
      const onImpression = renderAd();
      const { alt } = populatedMap.SIDEBAR_ABOVE_EDUCATORS;
      expect(screen.getByAltText(alt)).toBeInTheDocument();
      expect(onImpression).not.toHaveBeenCalled();
    });
  });

  it("renders nothing when the connected GraphQL query fails", async () => {
    const client = createMockApolloClient(
      () => new Error("GraphQL unavailable")
    );
    const { container } = render(
      <ApolloProvider client={client}>
        <AdSlot slot={AD_PLACEMENT_SLOTS.SIDEBAR_ABOVE_EDUCATORS} />
      </ApolloProvider>
    );

    await wait(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it("collapses cleanly when a populated slot transitions to null", async () => {
    let returnPopulated = true;
    const client = createMockApolloClient(() => ({
      data: {
        adPlacements: [
          {
            __typename: "AdPlacement",
            slot: AD_PLACEMENT_SLOTS.HOMEPAGE_AFTER_VIDEOS,
            ad: returnPopulated
              ? {
                  __typename: "AdCreative",
                  ...populatedMap.HOMEPAGE_AFTER_VIDEOS
                }
              : null
          }
        ]
      }
    }));

    const { container } = render(
      <ApolloProvider client={client}>
        <AdSlot slot={AD_PLACEMENT_SLOTS.HOMEPAGE_AFTER_VIDEOS} />
      </ApolloProvider>
    );

    await wait(() => {
      expect(
        container.querySelector('[data-ad-slot="HOMEPAGE_AFTER_VIDEOS"]')
      ).toBeInTheDocument();
    });

    returnPopulated = false;
    await act(async () => {
      await client.reFetchObservableQueries();
    });

    await wait(() => {
      expect(container.firstChild).toBeNull();
    });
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


describe("First-party Advanced Ads Tracking transport", () => {
  it("parses valid <adId>:<placementId>:<hexToken> impressionIds and rejects invalid values", () => {
    expect(parseImpressionId("31177:31178:ff7d78b65241c04dc05c")).toEqual({
      ad_id: 31177,
      placement_id: 31178,
      token: "ff7d78b65241c04dc05c"
    });
    expect(parseImpressionId("0:31178:ff7d78b65241c04dc05c")).toBeNull();
    expect(parseImpressionId("31177:31178:short")).toBeNull();
    expect(parseImpressionId("not-valid")).toBeNull();
  });

  it("derives first-party WordPress REST tracking endpoints and rejects invalid inputs", () => {
    expect(
      getAdTrackingEndpoint(
        "impression",
        "https://hec-wp-staging.ytadvisors.com/graphql"
      )
    ).toBe(
      "https://hec-wp-staging.ytadvisors.com/wp-json/advanced-ads/v1/track/impression"
    );
    expect(
      getAdTrackingEndpoint(
        "click",
        "https://hec-wp-staging.ytadvisors.com/graphql"
      )
    ).toBe(
      "https://hec-wp-staging.ytadvisors.com/wp-json/advanced-ads/v1/track/click"
    );
    expect(getAdTrackingEndpoint("other", "https://hec-wp-staging.ytadvisors.com/graphql")).toBe("");
    expect(getAdTrackingEndpoint("impression", "ftp://example.com/graphql")).toBe("");
  });

  it("sends minimal zero-PII text/plain POST with credentials=omit", () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true });
    const ok = sendAdTrackingEvent(
      "click",
      { impressionId: "31177:31178:ff7d78b65241c04dc05c" },
      {
        graphqlUri: "https://hec-wp-staging.ytadvisors.com/graphql",
        fetchImpl: fetchMock
      }
    );
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://hec-wp-staging.ytadvisors.com/wp-json/advanced-ads/v1/track/click"
    );
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect(init.keepalive).toBe(true);
    expect(init.headers["Content-Type"]).toBe("text/plain");
    expect(JSON.parse(init.body)).toEqual({
      events: [
        {
          ad_id: 31177,
          placement_id: 31178,
          token: "ff7d78b65241c04dc05c"
        }
      ]
    });
  });
});
