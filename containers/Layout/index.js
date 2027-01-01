import React, { useContext, useEffect, useState } from "react";
import { connect } from "react-redux";
import { useQuery } from "@apollo/react-hooks";
import { Router } from "../../routes";
import {
  GET_LAYOUT,
  GET_HEADER_MENU,
  GET_LEGACY_HEADER_MENU,
  GET_FOOTER_MENU,
  GET_SOCIAL_MENU,
  GET_LIVE_VIDEOS,
  GET_HEADER_ACTIONS_MENU,
  GET_TOPBAR_CTAS,
  GET_HEC_SITE_SETTINGS,
  GET_HEC_SITE_PRESENTATION,
  GET_HECTV_SITE_CONTENT,
  GET_CURATED_TRENDING_POSTS,
  GET_NEWEST_VIDEOS
} from "../../lib/graphql";
import ProgramViewer from "../../components/ProgramViewer";
import Header, { getMenuItemEdges } from "../../components/Header";
import Banner from "../../components/Banner";
import Footer, { getFooterMenuItemEdges } from "../../components/Footer";
import BottomNav from "../../components/BottomNav/index";
import { setPlayingLiveAction } from "../../store/actions/postActions";
import {
  DEFAULT_FOOTER_MENU_LINKS,
  DEFAULT_TRENDING_MAX_VIDEOS,
  getFallbackTopbarCtas,
  modernWpGraphqlEnabled,
  mergeHecSiteChrome,
  railPromoFromSiteContent,
  orderPostsByIds,
  topbarCtasFromHeaderActionsMenu
} from "../../lib/stagingCompatibility";
import { fetchMenuBySlug } from "../../lib/wpMenuRest";
import RequestTimeContext from "../../lib/requestTime";

import { BasicModal } from "../Modals";

const MAX_REQUEST_TIME_AGE_MS = 60 * 1000;

export const Layout = props => {
  const { pageForm: { search: { values } = {} } = {}, dispatch } = props;

  const [currentlyPlaying, setPlaying] = useState(false);
  // REST fallbacks when WPGraphQL hides unassigned classic menus.
  const [restHeader, setRestHeader] = useState(null);
  const [restFooter, setRestFooter] = useState(null);
  const [restSocial, setRestSocial] = useState(null);

  const searchFunc = () => {
    if (values && values.search) {
      Router.pushRoute(`/search/${values.search}`);
    }
  };

  // Server passes and hydration share the request time. After mount, switch to
  // the browser clock only when that time is stale (a cached page), so a fresh
  // page does not repeat the live video query.
  const requestTime = useContext(RequestTimeContext);
  const [initialTime] = useState(() => Date.now());
  const [browserTime, setBrowserTime] = useState(null);
  useEffect(() => {
    const now = Date.now();
    const isStale =
      Math.abs(now - (requestTime || initialTime)) > MAX_REQUEST_TIME_AGE_MS;
    setBrowserTime(isStale ? now : null);
  }, [requestTime, initialTime]);
  const liveVideoTime = browserTime || requestTime || initialTime;

  // Format current time in America/Chicago (Central Time) to match WordPress ACF
  // display_date / end_date wall-clock values regardless of SSR UTC or viewer TZ.
  const currentDate = (() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Chicago",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    })
      .formatToParts(new Date(liveVideoTime))
      .reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
    const hh = parts.hour === "24" ? "00" : parts.hour;
    return `${parts.year}-${parts.month}-${parts.day} ${hh}:${parts.minute}:${parts.second}`;
  })();

  const compareStart = currentDate;
  const compareEnd = currentDate;
  const keyStart = "display_date";
  const keyEnd = "end_date";
  const modernCms = modernWpGraphqlEnabled();

  const { data } = useQuery(GET_LAYOUT, {
    notifyOnNetworkStatusChange: true
  });

  const headerQuery = modernCms ? GET_HEADER_MENU : GET_LEGACY_HEADER_MENU;
  const { data: headerData } = useQuery(headerQuery, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all"
  });

  // Footer + social menus are dedicated queries (slug: footer / social) so the
  // footer always loads from the WordPress Footer menu under the new GraphQL
  // backend, independent of GET_LAYOUT spotlight data.
  const { data: footerMenuData } = useQuery(GET_FOOTER_MENU, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all"
  });
  const { data: socialMenuData } = useQuery(GET_SOCIAL_MENU, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all"
  });

  // Subscribe / Support: prefer Appearance → Menus → Header Actions
  // (GraphQL location HEADER_ACTIONS). Isolated so missing location enums on
  // older schemas cannot blank the shell.
  const { data: headerActionsData } = useQuery(GET_HEADER_ACTIONS_MENU, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all",
    skip: !modernCms
  });

  // Optional option-backed CTA field — fallback when the menu is empty/unassigned.
  const { data: topbarData } = useQuery(GET_TOPBAR_CTAS, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all"
  });

  // Settings → HEC Site Settings: maxVideos, For Educators, trendingPosts.
  // Headings + mobileDisplay use a separate query so partial schemas cannot
  // blank the whole chrome (same isolation pattern as newsletter settings).
  const {
    data: hecSiteSettingsData,
    loading: hecSiteSettingsLoading
  } = useQuery(GET_HEC_SITE_SETTINGS, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all",
    skip: !modernCms
  });

  const { data: hecPresentationData } = useQuery(GET_HEC_SITE_PRESENTATION, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all",
    skip: !modernCms
  });

  // Legacy staging blob: spotlight title, footer rail links, optional IDs.
  const { data: siteContentData } = useQuery(GET_HECTV_SITE_CONTENT, {
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all"
  });

  const mergedHecSiteSettings =
    hecSiteSettingsData || hecPresentationData
      ? {
          ...(hecSiteSettingsData || {}),
          trendingSettings: {
            ...((hecSiteSettingsData && hecSiteSettingsData.trendingSettings) ||
              {}),
            ...((hecPresentationData && hecPresentationData.trendingSettings) ||
              {})
          }
        }
      : undefined;

  const siteContent = mergeHecSiteChrome(
    mergedHecSiteSettings,
    siteContentData && siteContentData.hectvSiteContent
  );
  const maxVideos = siteContent.maxVideos || DEFAULT_TRENDING_MAX_VIDEOS;

  // CMS trendingPosts already respects maxVideos server-side. When present,
  // use them for Trending Now; otherwise fill from newest video posts.
  const cmsTrendingPosts =
    (hecSiteSettingsData &&
      Array.isArray(hecSiteSettingsData.trendingPosts) &&
      hecSiteSettingsData.trendingPosts) ||
    [];
  const useCmsTrending = modernCms && cmsTrendingPosts.length > 0;

  const {
    data: newestVideosData,
    loading: newestVideosLoading,
    error: newestVideosError
  } = useQuery(GET_NEWEST_VIDEOS, {
    variables: { first: maxVideos },
    skip: useCmsTrending,
    notifyOnNetworkStatusChange: true
  });

  const { data: curatedTrendingData } = useQuery(GET_CURATED_TRENDING_POSTS, {
    variables: { ids: siteContent.trendingPostIds, first: maxVideos },
    skip: useCmsTrending || siteContent.trendingPostIds.length === 0,
    notifyOnNetworkStatusChange: true,
    errorPolicy: "all"
  });

  const { data: videos } = useQuery(GET_LIVE_VIDEOS, {
    variables: { keyStart, keyEnd, compareStart, compareEnd },
    fetchPolicy: "cache-first",
    nextFetchPolicy: "cache-first"
  });

  const { spotLight: { nodes: spotLightPosts = [] } = {} } = data || {};
  const graphqlHeader =
    (headerData && headerData.header) || (data && data.header);
  // Prefer isolated footer/social menu queries; fall back to GET_LAYOUT fields
  // only if an older shell still embeds them.
  const graphqlFooter =
    (footerMenuData && footerMenuData.footer) || (data && data.footer);
  const graphqlSocial =
    (socialMenuData && socialMenuData.social) || (data && data.social);

  // When GraphQL returns no classic-menu items (unassigned menus are private
  // in WPGraphQL), load them via the public wp-api-menus REST API.
  useEffect(() => {
    let cancelled = false;
    const graphqlHasHeader = getMenuItemEdges(graphqlHeader).length > 0;
    if (!graphqlHasHeader && !restHeader) {
      fetchMenuBySlug("header").then(shape => {
        if (!cancelled && shape && getMenuItemEdges(shape).length > 0) {
          setRestHeader(shape);
        }
      });
    }
    const graphqlHasFooter = getFooterMenuItemEdges(graphqlFooter).length > 0;
    if (!graphqlHasFooter && !restFooter) {
      fetchMenuBySlug("footer").then(shape => {
        if (!cancelled && shape && getFooterMenuItemEdges(shape).length > 0) {
          setRestFooter(shape);
        }
      });
    }
    const socialEdges =
      graphqlSocial &&
      Array.isArray(graphqlSocial.edges) &&
      graphqlSocial.edges[0] &&
      graphqlSocial.edges[0].node &&
      graphqlSocial.edges[0].node.menuItems &&
      Array.isArray(graphqlSocial.edges[0].node.menuItems.edges)
        ? graphqlSocial.edges[0].node.menuItems.edges
        : [];
    if (socialEdges.length === 0 && !restSocial) {
      fetchMenuBySlug("social").then(shape => {
        if (!cancelled && shape && getFooterMenuItemEdges(shape).length > 0) {
          setRestSocial(shape);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [graphqlHeader, graphqlFooter, graphqlSocial]);

  const header =
    getMenuItemEdges(graphqlHeader).length > 0
      ? graphqlHeader
      : restHeader || graphqlHeader;

  const footer =
    getFooterMenuItemEdges(graphqlFooter).length > 0
      ? graphqlFooter
      : restFooter || graphqlFooter;
  const social =
    graphqlSocial &&
    Array.isArray(graphqlSocial.edges) &&
    graphqlSocial.edges[0] &&
    graphqlSocial.edges[0].node &&
    graphqlSocial.edges[0].node.menuItems &&
    Array.isArray(graphqlSocial.edges[0].node.menuItems.edges) &&
    graphqlSocial.edges[0].node.menuItems.edges.length > 0
      ? graphqlSocial
      : restSocial || graphqlSocial;
  const menuTopbarCtas = topbarCtasFromHeaderActionsMenu(
    headerActionsData && headerActionsData.headerActions
  );
  const optionTopbarCtas =
    topbarData && Array.isArray(topbarData.topbarCtas)
      ? topbarData.topbarCtas
      : [];
  // Source order: WP Header Actions menu → topbarCtas option → env/static fallback.
  let topbarCtas = getFallbackTopbarCtas();
  if (menuTopbarCtas.length > 0) {
    topbarCtas = menuTopbarCtas;
  } else if (optionTopbarCtas.length > 0) {
    topbarCtas = optionTopbarCtas;
  }
  const newestVideos = useCmsTrending
    ? cmsTrendingPosts
    : (newestVideosData &&
        newestVideosData.newestVideos &&
        newestVideosData.newestVideos.nodes) ||
      [];
  const curatedTrendingPosts = useCmsTrending
    ? []
    : orderPostsByIds(
        curatedTrendingData &&
          curatedTrendingData.curatedTrendingPosts &&
          curatedTrendingData.curatedTrendingPosts.nodes,
        siteContent.trendingPostIds,
        maxVideos
      );
  const featuredVideos = curatedTrendingPosts;
  const trendingNowLoading = useCmsTrending
    ? hecSiteSettingsLoading
    : newestVideosLoading;
  const trendingNowError = useCmsTrending ? undefined : newestVideosError;
  const { children, showBottomNav, absContent, style, hideSidebarAd = false } = props;
  const { liveVideos } = videos || [];
  let liveVideo = {};
  if (liveVideos && liveVideos.edges.length > 0) {
    [liveVideo] = liveVideos.edges.map(obj => obj.node);
    if (!currentlyPlaying) {
      setPlaying(true);
      dispatch(setPlayingLiveAction(liveVideo));
    }
  }

  return (
    <>
      <div className="layout">
        {absContent}
        <Header
          searchFunc={searchFunc}
          header={header}
          social={social}
          topbarCtas={topbarCtas}
        />
        <Banner liveVideo={liveVideo} />
        <ProgramViewer
          style={style}
          spotLightPosts={spotLightPosts}
          featuredVideos={featuredVideos}
          newestVideos={newestVideos}
          trendingNowLoading={trendingNowLoading}
          trendingNowError={trendingNowError}
          trendingMaxVideos={maxVideos}
          railPromo={railPromoFromSiteContent(siteContent)}
          trendingTitle={siteContent.trendingTitle}
          spotlightTitle={siteContent.spotlightTitle}
          railFirstOnMobile={siteContent.mobileRailFirst}
          hideSidebarAd={hideSidebarAd}
        >
          {children}
          {showBottomNav && (
            // "more from" rail: WP BottomNav menu (or CMS footerLinks fallback).
            // Not the site Footer menu — that is only for <Footer /> below.
            <BottomNav title="more from" links={siteContent.footerLinks} />
          )}
        </ProgramViewer>
        <Footer
          footer={footer}
          social={social}
          // Site footer only: WordPress Appearance → Menus → Footer.
          links={DEFAULT_FOOTER_MENU_LINKS}
        />
        <BasicModal {...props} />
      </div>
    </>
  );
};

const mapStateToProps = state => ({
  overlaySettings: state.pageReducers.overlaySettings,
  openOverlay: state.pageReducers.openOverlay,
  playingLive: state.postReducers.playingLive,
  pageForm: state.form
});

export default connect(mapStateToProps)(Layout);
