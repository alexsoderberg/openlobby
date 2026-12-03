import type { CSSProperties, ReactNode } from "react";
import type { AuthUser } from "../../api";
import { useMessages } from "../../i18n";
import { Avatar, Brand, Icon } from "../../ui";
import { GROUPS_PATH } from "../groups";
import { PROFILE_PATH } from "../profile";
import { HOME_PATH, type ActiveNav } from "./activeNav";

type NavSection = NonNullable<ActiveNav["section"]>;

function Tab({
  section,
  href,
  label,
  active,
  children,
}: {
  section: NavSection;
  href: string;
  label: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <a
      className="tab"
      href={href}
      aria-current={active ? "page" : undefined}
      // Each tab has its own transition name, so it is drawn above the moving indicator during a page change.
      style={{ viewTransitionName: `tab-${section}` }}
    >
      {children}
      <span className="tab__label" data-label={label}>
        {label}
      </span>
    </a>
  );
}

/**
 * The Wordmark, the tabs Home, Groups and You, and the logged-in user, who links to the You page. One nav in
 * the DOM: from 760px the tabs sit in the bar; on phones CSS moves the same nav to the bottom as the Tab bar,
 * where the tab icons show (ADR 0028 section 3).
 */
export function TopBar({
  user,
  active,
}: {
  user: AuthUser;
  active: ActiveNav;
}) {
  const m = useMessages();
  const tabs = [
    { section: "home", href: HOME_PATH, label: m.shell.home, icon: "home" },
    {
      section: "groups",
      href: GROUPS_PATH,
      label: m.shell.groups,
      icon: "groups",
    },
    { section: "profile", href: PROFILE_PATH, label: m.shell.you, icon: "you" },
  ] as const;
  // Grid columns count from 1; no active tab gives 0.
  const activeColumn =
    tabs.findIndex((tab) => tab.section === active.section) + 1;
  return (
    <header className="top-bar">
      <Brand />
      <nav className="tab-bar" aria-label={m.shell.mainNav}>
        {activeColumn > 0 && (
          // One indicator for the active tab, so the page transition can move it from the old tab to the new one.
          <span
            className="tab-bar__indicator"
            style={{ "--tab-column": activeColumn } as CSSProperties}
          />
        )}
        {tabs.map(({ section, href, label, icon }) => (
          <Tab
            key={section}
            section={section}
            href={href}
            label={label}
            active={active.section === section}
          >
            <Icon name={icon} className="nav-icon" />
          </Tab>
        ))}
      </nav>
      <a
        className="top-bar__user"
        href={PROFILE_PATH}
        aria-label={m.shell.openProfile(user.displayName)}
      >
        <span className="top-bar__name">{user.displayName}</span>
        <Avatar person={user} />
      </a>
    </header>
  );
}
