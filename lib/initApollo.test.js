import { execute } from "apollo-link";
import gql from "graphql-tag";
import { createTransportLink, getAllowedAdGraphqlUri } from "./initApollo";

function runOperation(link, query) {
  return new Promise((resolve, reject) => {
    execute(link, { query }).subscribe({
      next: resolve,
      error: reject
    });
  });
}

function makeMockFetch(payload = { data: {} }) {
  return jest.fn().mockResolvedValue({
    text: () => Promise.resolve(JSON.stringify(payload))
  });
}

describe("getAllowedAdGraphqlUri", () => {
  it("accepts http and https URIs", () => {
    expect(
      getAllowedAdGraphqlUri("https://hec-wp-staging.ytadvisors.com/graphql")
    ).toBe("https://hec-wp-staging.ytadvisors.com/graphql");
    expect(getAllowedAdGraphqlUri("  http://localhost:8092/graphql  ")).toBe(
      "http://localhost:8092/graphql"
    );
  });

  it("rejects empty, malformed, and non-http(s) URIs", () => {
    expect(getAllowedAdGraphqlUri(undefined)).toBe("");
    expect(getAllowedAdGraphqlUri("")).toBe("");
    expect(getAllowedAdGraphqlUri("not-a-url")).toBe("");
    expect(getAllowedAdGraphqlUri("ftp://example.com/graphql")).toBe("");
    expect(getAllowedAdGraphqlUri("file:///etc/passwd")).toBe("");
  });
});

describe("createTransportLink credential isolation and routing", () => {
  const AD_QUERY = gql`
    query GetAdPlacements {
      adPlacements(slots: [SIDEBAR_ABOVE_EDUCATORS]) {
        slot
      }
    }
  `;

  const NORMAL_QUERY = gql`
    query GetPosts {
      posts {
        nodes {
          id
        }
      }
    }
  `;

  it("routes GetAdPlacements to adGraphqlUri with credentials=omit and no authorization header", async () => {
    const mockFetch = makeMockFetch({ data: { adPlacements: [] } });
    const link = createTransportLink({
      uri: "https://prod-wp.hectv.org/graphql",
      adGraphqlUri: "https://hec-wp-staging.ytadvisors.com/graphql",
      isBrowser: true,
      fetchImpl: mockFetch,
      getToken: () => "secret-session-token"
    });

    await runOperation(link, AD_QUERY);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUri, init] = mockFetch.mock.calls[0];
    expect(calledUri).toBe("https://hec-wp-staging.ytadvisors.com/graphql");
    expect(init.credentials).toBe("omit");
    expect(init.headers.authorization).toBeUndefined();
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("preserves normal authenticated routing for non-ad queries", async () => {
    const mockFetch = makeMockFetch({ data: { posts: { nodes: [] } } });
    const link = createTransportLink({
      uri: "https://prod-wp.hectv.org/graphql",
      adGraphqlUri: "https://hec-wp-staging.ytadvisors.com/graphql",
      isBrowser: true,
      fetchImpl: mockFetch,
      getToken: () => "secret-session-token"
    });

    await runOperation(link, NORMAL_QUERY);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUri, init] = mockFetch.mock.calls[0];
    expect(calledUri).toBe("https://prod-wp.hectv.org/graphql");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers.authorization).toBe("Bearer secret-session-token");
  });

  it("falls back to primary URI when adGraphqlUri is unset or invalid", async () => {
    const mockFetch = makeMockFetch({ data: { adPlacements: [] } });
    const link = createTransportLink({
      uri: "https://prod-wp.hectv.org/graphql",
      adGraphqlUri: "ftp://invalid.example.com/graphql",
      isBrowser: true,
      fetchImpl: mockFetch,
      getToken: () => ""
    });

    await runOperation(link, AD_QUERY);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUri, init] = mockFetch.mock.calls[0];
    expect(calledUri).toBe("https://prod-wp.hectv.org/graphql");
    expect(init.credentials).toBe("same-origin");
  });
});
