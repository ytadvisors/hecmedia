import React, { Component } from "react";
import moment from "moment";
import Link from "next/link";
import { getExcerpt, cleanUrl } from "../../lib/updateFunctions";
import { isServer } from "../../lib/serverFunctions";

const playButton = "/static/assets/play-button.png";
const HAS_EXPLICIT_TZ = /(?:Z|[+-]\d{2}:?\d{2})$/i;

function ordinalDay(day) {
  const n = parseInt(day, 10);
  if (Number.isNaN(n)) return String(day);
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatBannerStartDate(startDate) {
  if (!startDate) return null;
  const raw = String(startDate).trim();
  if (!raw) return null;

  if (HAS_EXPLICIT_TZ.test(raw)) {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    })
      .formatToParts(date)
      .reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
    if (!parts.month || !parts.day || !parts.hour || !parts.minute) return null;
    const period = (parts.dayPeriod || "").toLowerCase();
    return `${parts.month} ${ordinalDay(parts.day)}, ${parts.hour}:${
      parts.minute
    }${period} CT`;
  }

  const parsed = moment(
    raw,
    ["YYYY-MM-DD HH:mm:ss", "YYYY-MM-DDTHH:mm:ss", "YYYYMMDD"],
    true
  );
  if (parsed.isValid()) {
    return `${parsed.format("MMM Do, h:mma")} CT`;
  }

  const fallback = new Date(raw);
  if (Number.isNaN(fallback.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  })
    .formatToParts(fallback)
    .reduce((acc, part) => {
      acc[part.type] = part.value;
      return acc;
    }, {});
  if (!parts.month || !parts.day || !parts.hour || !parts.minute) return null;
  const period = (parts.dayPeriod || "").toLowerCase();
  return `${parts.month} ${ordinalDay(parts.day)}, ${parts.hour}:${
    parts.minute
  }${period} CT`;
}

export default class Banner extends Component {
  constructor(props) {
    super(props);
    this.state = {
      isMobile: false
    };
  }

  componentDidMount() {
    this.mounted = true;
    if (!isServer) window.addEventListener("resize", this.resize);
    this.setState({ isMobile: !isServer && window.innerWidth <= 500 });
  }

  componentWillUnmount() {
    this.mounted = false;
    if (!isServer) window.removeEventListener("resize", this.resize);
  }

  resize = () => {
    if (this.mounted) {
      this.setState({ isMobile: !isServer && window.innerWidth <= 500 });
    }
  };

  render() {
    const { liveVideo } = this.props;
    const { isMobile } = this.state;

    const {
      title = "",
      temporaryLink: {
        startDate,
        url,
        showTime,
        bannerTitle,
        bannerBackground = "#014a91",
        bannerTextColor = "#fff"
      } = {}
    } = liveVideo || {};

    let formattedUrl = url;
    let redirect = true;
    if (url && url.indexOf(process.env.SITE_HOST) !== -1) {
      formattedUrl = cleanUrl(url);
      redirect = false;
    }

    const formattedStartDate = showTime
      ? formatBannerStartDate(startDate)
      : null;

    const excerpt = (
      <div>
        <div>{getExcerpt(title, isMobile ? 25 : 150)}</div>
        <div className="breaker">.&nbsp;</div>
        {formattedStartDate ? <div>{formattedStartDate}</div> : null}
      </div>
    );

    return (
      <section
        id="watch-live"
        className="banner"
        style={{ background: bannerBackground, color: bannerTextColor }}
      >
        {title && url && startDate && (
          <div className="content">
            <div className="container">
              <ul className="live-info">
                <li className="watch vcenter no-mobile">
                  {redirect ? (
                    <a
                      href={formattedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <i>{bannerTitle}</i>
                    </a>
                  ) : (
                    <Link href={formattedUrl}>
                      <a>
                        <i>{bannerTitle}</i>
                      </a>
                    </Link>
                  )}
                </li>
                {bannerTitle.toLowerCase() === "watch" && (
                  <li className="live vcenter">
                    {redirect ? (
                      <a
                        href={formattedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Live
                      </a>
                    ) : (
                      <Link href={formattedUrl}>
                        <a>Live</a>
                      </Link>
                    )}
                  </li>
                )}
                <li className="play vcenter no-mobile">
                  {redirect ? (
                    <a
                      href={formattedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img src={playButton} className="play-icon" alt="play" />
                    </a>
                  ) : (
                    <Link href={formattedUrl}>
                      <img src={playButton} className="play-icon" alt="play" />
                    </Link>
                  )}
                </li>
                <li className="banner-link vcenter">
                  {redirect ? (
                    <a
                      href={formattedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {" "}
                      {excerpt}{" "}
                    </a>
                  ) : (
                    <Link href={formattedUrl}>
                      <a>{excerpt}</a>
                    </Link>
                  )}
                </li>
              </ul>
            </div>
          </div>
        )}
      </section>
    );
  }
}
