import { getAllowedAdGraphqlUri } from "./initApollo";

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
