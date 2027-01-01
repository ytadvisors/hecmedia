import React, { useContext, useEffect, useRef } from "react";
import { getApolloContext } from "@apollo/react-common";
import { useQuery } from "@apollo/react-hooks";
import { GET_AD_PLACEMENTS } from "../../lib/graphql";
import { getAllowedAdGraphqlUri } from "../../lib/initApollo";

export const AD_PLACEMENT_SLOTS = {
  SIDEBAR_ABOVE_EDUCATORS: "SIDEBAR_ABOVE_EDUCATORS",
  HOMEPAGE_AFTER_VIDEOS: "HOMEPAGE_AFTER_VIDEOS",
  POST_VIDEO_UNDER_HERO: "POST_VIDEO_UNDER_HERO"
};

export const ALLOWED_AD_LABELS = new Set([
  "Sponsored",
  "Underwriter",
  "Supported"
]);

export const AD_TRACKING_ENABLED =
  process.env.NEXT_PUBLIC_HEC_AD_TRACKING === "true";

export function isAllowedHttpUrl(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (err) {
    return false;
  }
}

export const IMPRESSION_VISIBLE_RATIO = 0.5;

const IMPRESSION_ID_RE = /^([1-9]\d*):(\d+):([a-f0-9]{16,64})$/i;

export function parseImpressionId(impressionId) {
  if (typeof impressionId !== "string") return null;
  const match = IMPRESSION_ID_RE.exec(impressionId.trim());
  if (!match) return null;
  return {
    ad_id: parseInt(match[1], 10),
    placement_id: parseInt(match[2], 10),
    token: match[3]
  };
}

export function getAdTrackingEndpoint(
  eventType,
  graphqlUri = getAllowedAdGraphqlUri() || process.env.APOLLO_CLIENT_URI
) {
  if (eventType !== "impression" && eventType !== "click") return "";
  if (!isAllowedHttpUrl(graphqlUri)) return "";
  try {
    const { origin } = new URL(graphqlUri.trim());
    return `${origin}/wp-json/advanced-ads/v1/track/${eventType}`;
  } catch (err) {
    return "";
  }
}

export function sendAdTrackingEvent(
  eventType,
  { impressionId } = {},
  {
    graphqlUri = getAllowedAdGraphqlUri() || process.env.APOLLO_CLIENT_URI,
    fetchImpl
  } = {}
) {
  const parsed = parseImpressionId(impressionId);
  if (!parsed) return false;
  const endpoint = getAdTrackingEndpoint(eventType, graphqlUri);
  if (!endpoint) return false;

  // Minimal first-party payload only: no cookies, no Referer header (Phillip #3153 c39303), no UTM, no tz, no PII.
  const body = JSON.stringify({ events: [parsed] });

  let doFetch = null;
  if (typeof fetchImpl === "function") {
    doFetch = fetchImpl;
  } else if (typeof fetch === "function") {
    doFetch = fetch;
  }

  if (!doFetch) return false;
  try {
    const result = doFetch(endpoint, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: true,
      headers: { "Content-Type": "text/plain" },
      body
    });
    if (result && typeof result.catch === "function") {
      result.catch(() => {});
    }
    return true;
  } catch (err) {
    return false;
  }
}

export function validateAdCreative(ad, trackingEnabled = AD_TRACKING_ENABLED) {
  if (!ad || typeof ad !== "object") return null;
  const id = typeof ad.id === "string" ? ad.id.trim() : "";
  const alt = typeof ad.alt === "string" ? ad.alt.trim() : "";
  let label = "";
  if (typeof ad.label === "string") {
    label = ad.label.trim();
  }
  const imageUrl = typeof ad.imageUrl === "string" ? ad.imageUrl.trim() : "";
  const targetUrl = typeof ad.targetUrl === "string" ? ad.targetUrl.trim() : "";

  if (!id || !alt) return null;
  // An ad with no valid visible label must not render at all (#3154).
  if (!label || !ALLOWED_AD_LABELS.has(label)) return null;
  if (!isAllowedHttpUrl(imageUrl) || !isAllowedHttpUrl(targetUrl)) return null;

  const imageWidth =
    typeof ad.imageWidth === "number" && ad.imageWidth > 0
      ? Math.round(ad.imageWidth)
      : null;
  const imageHeight =
    typeof ad.imageHeight === "number" && ad.imageHeight > 0
      ? Math.round(ad.imageHeight)
      : null;

  const rawImpressionId =
    typeof ad.impressionId === "string" ? ad.impressionId.trim() : "";

  return {
    id,
    imageUrl,
    imageWidth,
    imageHeight,
    alt,
    targetUrl,
    label,
    impressionId: trackingEnabled && rawImpressionId ? rawImpressionId : null
  };
}

export const AdSlotCard = ({
  slot,
  ad,
  className = "",
  trackingEnabled = AD_TRACKING_ENABLED,
  onImpression,
  onClick
}) => {
  const creative = validateAdCreative(ad, trackingEnabled);
  const lastImpressedKeyRef = useRef(null);
  const adRef = useRef(null);
  const onImpressionRef = useRef(onImpression);
  onImpressionRef.current = onImpression;
  const adId = creative ? creative.id : null;
  const impressionId = creative ? creative.impressionId : null;

  // One impression per impression id, sent when the ad first reaches 50%
  // visibility. Without IntersectionObserver nothing is sent, because we
  // could not show that the ad was seen.
  useEffect(() => {
    const node = adRef.current;
    if (!trackingEnabled || !impressionId || !node) return undefined;
    if (typeof window.IntersectionObserver !== "function") return undefined;
    const key = `${slot}:${adId}:${impressionId}`;
    if (lastImpressedKeyRef.current === key) return undefined;

    const observer = new window.IntersectionObserver(
      entries => {
        const inView = entries.some(
          entry =>
            entry.isIntersecting &&
            entry.intersectionRatio >= IMPRESSION_VISIBLE_RATIO
        );
        if (!inView || lastImpressedKeyRef.current === key) return;
        lastImpressedKeyRef.current = key;
        observer.disconnect();
        if (typeof onImpressionRef.current === "function") {
          onImpressionRef.current({ slot, adId, impressionId });
        } else {
          sendAdTrackingEvent("impression", { impressionId });
        }
      },
      { threshold: IMPRESSION_VISIBLE_RATIO }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [trackingEnabled, slot, adId, impressionId]);

  if (!creative) return null;

  const handleLinkClick = () => {
    if (!trackingEnabled || !creative.impressionId) {
      return;
    }
    if (typeof onClick === "function") {
      onClick({
        slot,
        adId: creative.id,
        impressionId: creative.impressionId,
        targetUrl: creative.targetUrl
      });
    } else {
      sendAdTrackingEvent("click", {
        impressionId: creative.impressionId
      });
    }
  };

  const isInArticle =
    typeof className === "string" && className.indexOf("hec-ad-slot--blog") !== -1;

  return (
    <aside
      ref={adRef}
      className={`hec-ad-slot ${className}`.trim()}
      data-ad-slot={slot}
      data-ad-id={creative.id}
      aria-label={creative.label || creative.alt}
      style={
        isInArticle
          ? {
              margin: "22px auto",
              padding: "12px 10px",
              textAlign: "center",
              background: "#f8f9fa",
              borderTop: "1px solid #d9dfe6",
              borderBottom: "1px solid #d9dfe6",
              maxWidth: creative.imageWidth
                ? `${creative.imageWidth + 20}px`
                : "100%"
            }
          : {
              margin: "12px auto",
              textAlign: "center",
              maxWidth: creative.imageWidth ? `${creative.imageWidth}px` : "100%"
            }
      }
    >
      {creative.label && (
        <div
          className="hec-ad-slot__label"
          style={{
            fontSize: "11px",
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "#666",
            marginBottom: "4px"
          }}
        >
          {creative.label}
        </div>
      )}
      <a
        href={creative.targetUrl}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="hec-ad-slot__link"
        onClick={handleLinkClick}
        style={{ display: "inline-block", maxWidth: "100%" }}
      >
        <img
          src={creative.imageUrl}
          alt={creative.alt}
          width={creative.imageWidth || undefined}
          height={creative.imageHeight || undefined}
          loading="lazy"
          className="hec-ad-slot__image img-responsive"
          style={{
            display: "block",
            maxWidth: "100%",
            height: "auto",
            margin: "0 auto"
          }}
        />
      </a>
    </aside>
  );
};

const ConnectedAdSlot = ({
  slot,
  className,
  trackingEnabled,
  onImpression,
  onClick
}) => {
  const { data, error } = useQuery(GET_AD_PLACEMENTS, {
    variables: { slots: [slot] },
    errorPolicy: "all"
  });

  if (error || !data || !Array.isArray(data.adPlacements)) {
    return null;
  }
  const match = data.adPlacements.find(item => item && item.slot === slot);
  return (
    <AdSlotCard
      slot={slot}
      ad={match && match.ad}
      className={className}
      trackingEnabled={trackingEnabled}
      onImpression={onImpression}
      onClick={onClick}
    />
  );
};

const AdSlot = ({
  slot,
  ad,
  className = "",
  trackingEnabled = AD_TRACKING_ENABLED,
  onImpression,
  onClick
}) => {
  const apolloContext = useContext(getApolloContext());
  if (!slot || !AD_PLACEMENT_SLOTS[slot]) return null;
  if (ad !== undefined) {
    return (
      <AdSlotCard
        slot={slot}
        ad={ad}
        className={className}
        trackingEnabled={trackingEnabled}
        onImpression={onImpression}
        onClick={onClick}
      />
    );
  }
  if (!apolloContext || !apolloContext.client) {
    return null;
  }
  return (
    <ConnectedAdSlot
      slot={slot}
      className={className}
      trackingEnabled={trackingEnabled}
      onImpression={onImpression}
      onClick={onClick}
    />
  );
};

export default AdSlot;
