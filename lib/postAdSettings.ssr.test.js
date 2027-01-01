/** @jest-environment node */
import React, { createElement as mockCreateElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ApolloClient from "apollo-client";
import { InMemoryCache } from "apollo-cache-inmemory";
import { ApolloLink, Observable } from "apollo-link";
import { ApolloProvider } from "@apollo/react-hooks";
import { getMarkupFromTree } from "@apollo/react-ssr";
import { SideNavigation as MockSideNavigation } from "../components/SideNavigation";
import Posts from "../pages/posts/[slug]";

jest.mock("next/router", () => ({
  useRouter: () => ({ query: { slug: "rollback-blog" } })
}));
jest.mock("react-redux", () => ({ connect: () => Component => Component }));
jest.mock("../containers/Layout", () => ({ children, hideSidebarAd }) =>
  mockCreateElement(MockSideNavigation, { hideSidebarAd }, children)
);
jest.mock("../components/AdSlot", () => ({
  __esModule: true,
  default: ({ slot }) => mockCreateElement("aside", { "data-ad-slot": slot }),
  AD_PLACEMENT_SLOTS: {
    POST_VIDEO_UNDER_HERO: "post",
    SIDEBAR_ABOVE_EDUCATORS: "sidebar"
  }
}));

const article = {
  postId: 1,
  title: "Rollback test article",
  content: "<p>Article body remains visible.</p>",
  excerpt: "Article excerpt",
  slug: "rollback-blog",
  link: "",
  categories: { edges: [] },
  postDetails: {
    youtubeId: null,
    showPodcasts: false,
    vimeoId: null,
    embedUrl: null,
    isVideo: false,
    hidePageThumbnail: true,
    pollForUpdates: 0,
    postHeader: null,
    postHero: null,
    videoImage: null,
    relatedPosts: []
  }
};

test.each([false, true])(
  "renders article SSR with post ad settings available = %s",
  async settingsAvailable => {
    const operations = [];
    const link = new ApolloLink(
      operation =>
        new Observable(observer => {
          operations.push(operation.operationName);
          switch (operation.operationName) {
            case "CurrentPost":
              observer.next({
                data: { post: article, podcasts: { nodes: [] } }
              });
              break;
            case "GetPostAdSettings":
              observer.next(
                settingsAvailable
                  ? {
                      data: {
                        postAdSettings: {
                          disablePostAd: false,
                          disableSidebarAd: false,
                          positionMode: "default",
                          positionUnit: "percent",
                          positionValue: 33
                        }
                      }
                    }
                  : {
                      errors: [
                        {
                          message:
                            'Cannot query field "postAdSettings" on type "RootQuery".'
                        }
                      ]
                    }
              );
              break;
            case "PostHeaderImageSize":
              observer.next({ data: { post: { headerImageSize: null } } });
              break;
            default:
              observer.error(
                new Error(`Unexpected query ${operation.operationName}`)
              );
              return;
          }
          observer.complete();
        })
    );
    const client = new ApolloClient({
      ssrMode: true,
      link,
      cache: new InMemoryCache({ addTypename: false })
    });
    const tree = (
      <ApolloProvider client={client}>
        <Posts />
      </ApolloProvider>
    );

    const html = await getMarkupFromTree({
      tree,
      renderFunction: renderToStaticMarkup
    });
    expect(operations).toContain("GetPostAdSettings");
    expect(html).toContain("Rollback test article");
    expect(html).toContain("Article body remains visible.");
    expect(html.includes('data-ad-slot="post"')).toBe(settingsAvailable);
    expect(html.includes('data-ad-slot="sidebar"')).toBe(settingsAvailable);
  }
);
