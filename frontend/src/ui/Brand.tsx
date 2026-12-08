// The product name is not translated (ADR 0028 Amendment 2026-12-08).
const PRODUCT_NAME = "OpenLobby";

/**
 * The Wordmark: the App icon mark draws the O, then the rest of the name as text. The shapes are those of the master,
 * docs/design/app-logo/open-seat-dark.svg, cropped to the ring; global.css colours them (ADR 0028 Amendment 2026-12-08).
 * The link is named by aria-label, and the visible letters stay inside that name, so voice control still finds it.
 */
export function Brand() {
  return (
    <a className="brand" href="/" aria-label={PRODUCT_NAME}>
      <svg
        className="brand__mark"
        viewBox="106 106 300 300"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M374 256A118 118 0 1 1 256 138" fill="none" strokeWidth="64" />
        <circle cx="339.4" cy="172.6" r="32" stroke="none" />
      </svg>
      {/* The mark is the first letter. */}
      <span aria-hidden="true">{PRODUCT_NAME.slice(1)}</span>
    </a>
  );
}
