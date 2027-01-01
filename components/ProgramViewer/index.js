import React, { Component } from "react";
import $ from "jquery";

import SideNavigation from "../SideNavigation";
import TrendingNow from "../TrendingNow";
import ListOfFeaturedPosts from "../ListOfFeaturedPosts";

export default class extends Component {
  componentDidMount() {
    $("#main-nav > div:first-child").addClass("main-container");
  }

  render() {
    const {
      style,
      spotLightPosts,
      featuredVideos,
      newestVideos,
      trendingNowLoading,
      trendingNowError,
      trendingMaxVideos,
      railPromo,
      trendingTitle = "Trending Now",
      spotlightTitle = "Spotlight STL",
      railFirstOnMobile = false,
      children
    ,
      hideSidebarAd = false
    } = this.props;
    return (
      <section className="program-viewer">
        <div
          className="container no-padding program-viewer-container"
          style={style}
        >
          <div
            className={`row program-viewer-row${
              railFirstOnMobile ? " program-viewer-row--rail-first-mobile" : ""
            }`}
          >
            <div className="col-lg-9 no-padding list-container program-viewer-main">
              <div className="clearfix">{children}</div>
            </div>
            <div className="col-lg-3 no-padding program-viewer-rail">
              <SideNavigation railPromo={railPromo} hideSidebarAd={hideSidebarAd}>
                <div className="row">
                  <div className="col-lg-12 no-padding program-viewer-trending">
                    <TrendingNow
                      featuredVideos={featuredVideos}
                      newestVideos={newestVideos}
                      maxItems={trendingMaxVideos}
                      loading={trendingNowLoading}
                      error={trendingNowError}
                      title={trendingTitle}
                    />
                  </div>
                  <div className="col-lg-12 no-padding program-viewer-spotlight">
                    <ListOfFeaturedPosts
                      title={spotlightTitle}
                      titleHref={null}
                      spotLightPosts={spotLightPosts}
                      maxItems={5}
                    />
                  </div>
                </div>
              </SideNavigation>
            </div>
          </div>
        </div>
      </section>
    );
  }
}
