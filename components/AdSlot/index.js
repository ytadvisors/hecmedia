import React, { useContext, useEffect, useRef } from "react";
import { getApolloContext } from "@apollo/react-common";
import { useQuery } from "@apollo/react-hooks";
import { GET_AD_PLACEMENTS } from "../../lib/graphql";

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

export function validateAdCreative(ad, trackingEnabled = AD_TRACKING_ENABLED) {
  if (!ad || typeof ad !== "object") return null;
  const id = typeof ad.id === "string" ? ad.id.trim() : "";
  const alt = typeof ad.alt === "string" ? ad.alt.trim() : "";
  let label = "";
  if (ad.label === null) {
    label = null;
  } else if (typeof ad.label === "string") {
    label = ad.label.trim();
  }
  const imageUrl = typeof ad.imageUrl === "string" ? ad.imageUrl.trim() : "";
  const targetUrl = typeof ad.targetUrl === "string" ? ad.targetUrl.trim() : "";

  if (!id || !alt) return null;
  if (label !== null && !ALLOWED_AD_LABELS.has(label)) return null;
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

  useEffect(() => {
    if (
      !trackingEnabled ||
      !creative ||
      !creative.impressionId ||
      typeof onImpression !== "function"
    ) {
      return;
    }
    const key = `${slot}:${creative.id}:${creative.impressionId}`;
    if (lastImpressedKeyRef.current === key) {
      return;
    }
    lastImpressedKeyRef.current = key;
    onImpression({
      slot,
      adId: creative.id,
      impressionId: creative.impressionId
    });
  }, [trackingEnabled, slot, creative, onImpression]);

  if (!creative) return null;

  const handleLinkClick = () => {
    if (
      !trackingEnabled ||
      !creative.impressionId ||
      typeof onClick !== "function"
    ) {
      return;
    }
    onClick({
      slot,
      adId: creative.id,
      impressionId: creative.impressionId,
      targetUrl: creative.targetUrl
    });
  };

  return (
    <aside
      className={`hec-ad-slot ${className}`.trim()}
      data-ad-slot={slot}
      data-ad-id={creative.id}
      aria-label={creative.label || creative.alt}
      style={{
        margin: "12px auto",
        textAlign: "center",
        maxWidth: creative.imageWidth ? `${creative.imageWidth}px` : "100%"
      }}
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
