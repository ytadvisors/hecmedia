/**
 * @jest-environment node
 */
import React from "react";
import ApolloClient from "apollo-client";
import { InMemoryCache } from "apollo-cache-inmemory";
import { ApolloLink, Observable } from "apollo-link";
import { ApolloProvider } from "@apollo/react-hooks";
import initApollo from "./initApollo";
import withApollo from "./withApollo";
import { Layout } from "../containers/Layout";

jest.mock("./initApollo", () => jest.fn());
jest.mock("./htmlCacheControl", () => ({ applyHtmlCacheControl: () => {} }));
jest.mock("../routes", () => ({ Router: { pushRoute: () => {} } }));
jest.mock("../components/ProgramViewer", () => () => null);
jest.mock("../components/Header", () => ({
  __esModule: true,
  default: () => null,
  getMenuItemEdges: () => []
}));
jest.mock("../components/Banner", () => () => null);
jest.mock("../components/Footer", () => ({
  __esModule: true,
  default: () => null,
  getFooterMenuItemEdges: () => []
}));
jest.mock("../components/BottomNav/index", () => () => null);
jest.mock("../containers/Modals", () => ({ BasicModal: () => null }));

// Stops a looping render so a regression fails instead of hanging.
const REQUEST_CAP = 4;

describe("withApollo SSR clock", () => {
  beforeEach(() => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  test("sends the live video query once when it crosses a second boundary", async () => {
    const liveTimes = [];
    const link = new ApolloLink(
      op =>
        new Observable(observer => {
          const isLive = Boolean(op.variables && op.variables.compareStart);
          if (isLive) liveTimes.push(op.variables.compareStart);
          if (liveTimes.length > REQUEST_CAP) {
            observer.error(new Error("SSR render did not settle"));
            return undefined;
          }
          const timer = setTimeout(
            () => {
              observer.next({ data: {} });
              observer.complete();
            },
            isLive ? 1100 : 5
          );
          return () => clearTimeout(timer);
        })
    );
    initApollo.mockReturnValue(
      new ApolloClient({ ssrMode: true, link, cache: new InMemoryCache() })
    );

    const App = ({ apolloClient }) => (
      <ApolloProvider client={apolloClient}>
        <Layout dispatch={() => {}} />
      </ApolloProvider>
    );
    const Wrapped = withApollo(App);
    await Wrapped.getInitialProps({
      Component: () => null,
      AppTree: props => <Wrapped {...props} />,
      router: {},
      ctx: { req: { headers: {} }, res: {} }
    });

    expect(liveTimes).toHaveLength(1);
  }, 30000);
});
