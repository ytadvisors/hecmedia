import React from "react";
import { render, screen } from "@testing-library/react";
import Banner from "./index";

describe("Banner date formatting", () => {
  it("renders a WordPress Central Time startDate without shifting or crashing", () => {
    render(
      <Banner
        liveVideo={{
          title: "HEC Live Special",
          temporaryLink: {
            startDate: "2026-12-21 19:30:00",
            url: "https://hecmedia.org/watch-live",
            showTime: true,
            bannerTitle: "Watch",
            bannerBackground: "#014a91",
            bannerTextColor: "#fff"
          }
        }}
      />
    );
    expect(screen.getByText(/Dec 21st, 7:30pm CT/i)).toBeInTheDocument();
  });

  it("omits the time label cleanly instead of rendering Invalid date CT", () => {
    render(
      <Banner
        liveVideo={{
          title: "HEC Live Special",
          temporaryLink: {
            startDate: "not-a-date",
            url: "https://hecmedia.org/watch-live",
            showTime: true,
            bannerTitle: "Watch"
          }
        }}
      />
    );
    expect(screen.queryByText(/Invalid date/i)).not.toBeInTheDocument();
  });
});
