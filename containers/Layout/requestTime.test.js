import React from "react";
import { render } from "@testing-library/react";
import { useQuery } from "@apollo/react-hooks";
import { Layout } from "./index";
import { GET_LIVE_VIDEOS } from "../../lib/graphql";
import RequestTimeContext from "../../lib/requestTime";

jest.mock("@apollo/react-hooks", () => ({ useQuery: jest.fn() }));
jest.mock("../../routes", () => ({ Router: { pushRoute: jest.fn() } }));
jest.mock("../../components/ProgramViewer", () => () => null);
jest.mock("../../components/Header", () => ({
  __esModule: true,
  default: () => null,
  getMenuItemEdges: () => []
}));
jest.mock("../../components/Banner", () => () => null);
jest.mock("../../components/Footer", () => ({
  __esModule: true,
  default: () => null,
  getFooterMenuItemEdges: () => []
}));
jest.mock("../../components/BottomNav", () => () => null);
jest.mock("../../lib/wpMenuRest", () => ({
  fetchMenuBySlug: jest.fn(() => new Promise(() => {}))
}));
jest.mock("../Modals", () => ({ BasicModal: () => null }));

const SERVER_TIME = Date.parse("2026-12-31T14:00:00Z");

// Distinct variable sets sent with the live video query, in order.
const renderAt = (browserNow, requestTime) => {
  jest.spyOn(Date, "now").mockReturnValue(browserNow);
  render(
    <RequestTimeContext.Provider value={requestTime}>
      <Layout dispatch={jest.fn()} />
    </RequestTimeContext.Provider>
  );
  const sent = useQuery.mock.calls
    .filter(([query]) => query === GET_LIVE_VIDEOS)
    .map(([, options]) => JSON.stringify(options.variables));
  return sent.filter((value, index) => sent.indexOf(value) === index);
};

describe("Layout live video time", () => {
  beforeEach(() => {
    useQuery.mockReset();
    useQuery.mockReturnValue({ data: undefined });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("keeps the server time through hydration on a fresh page", () => {
    const sent = renderAt(SERVER_TIME + 5000, SERVER_TIME);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("2026-12-31 08:00:00");
  });

  it("refreshes once from the browser clock on a stale cached page", () => {
    const sent = renderAt(SERVER_TIME + 10 * 60 * 1000, SERVER_TIME);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("2026-12-31 08:00:00");
    expect(sent[1]).toContain("2026-12-31 08:10:00");
  });

  it("uses one browser time when no request time is provided", () => {
    const sent = renderAt(SERVER_TIME, null);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("2026-12-31 08:00:00");
  });
});
