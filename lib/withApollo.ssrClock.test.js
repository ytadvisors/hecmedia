/**
 * @jest-environment node
 */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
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

// Answers every field as WordPress does with no content: empty lists and null
// values. Leaving fields out would make Apollo ask again after the render.
const emptyFields = selectionSet =>
  selectionSet.selections
    .filter(field => field.kind === "Field")
    .reduce((data, field) => {
      const name = field.name.value;
      const key = field.alias ? field.alias.value : name;
      const children = field.selectionSet
        ? field.selectionSet.selections.map(child => child.name && child.name.value)
        : [];
      let value = null;
      if (name === "nodes" || name === "edges") value = [];
      else if (name === "__typename") value = "Empty";
      else if (children.includes("nodes") || children.includes("edges")) {
        value = emptyFields(field.selectionSet);
      }
      return { ...data, [key]: value };
    }, {});
const emptyAnswer = query =>
  emptyFields(
    query.definitions.find(({ kind }) => kind === "OperationDefinition")
      .selectionSet
  );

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
    const pending = new Set();
    const link = new ApolloLink(
      op =>
        new Observable(observer => {
          const isLive = Boolean(op.variables && op.variables.compareStart);
          if (isLive) liveTimes.push(op.variables.compareStart);
          if (liveTimes.length > REQUEST_CAP) {
            observer.error(new Error("SSR render did not settle"));
            return undefined;
          }
          pending.add(op);
          const timer = setTimeout(
            () => {
              pending.delete(op);
              observer.next({ data: emptyAnswer(op.query) });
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
        <p>page complete</p>
      </ApolloProvider>
    );
    const Wrapped = withApollo(App);
    const pageProps = await Wrapped.getInitialProps({
      Component: () => null,
      AppTree: props => <Wrapped {...props} />,
      router: {},
      ctx: { req: { headers: {} }, res: {} }
    });

    // withApollo logs and swallows SSR failures, so check for them here.
    const ssrErrors = console.error.mock.calls
      .map(args => args.map(String).join(" "))
      .filter(message => message.includes("getDataFromTree"));
    const unfinished = Array.from(pending).map(op => op.operationName);
    expect({ ssrErrors, unfinished, liveQueries: liveTimes.length }).toEqual({
      ssrErrors: [],
      unfinished: [],
      liveQueries: 1
    });

    const html = renderToStaticMarkup(
      <Wrapped {...pageProps} apolloClient={initApollo()} />
    );
    expect(html).toContain("page complete");
    expect(liveTimes).toHaveLength(1);
  }, 30000);
});
