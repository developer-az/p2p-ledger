import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import './styles/shell.css';
import type { AccountRef, AvatarConfig } from '../api.js';
import { Avatar } from './Avatar.js';
import { BrandMark, BrandWordmark } from './BrandMark.js';
import { InkCTA } from './InkCTA.js';
import { displayName } from './format.js';
import { MiddleNav, type MiddleNavGroup, type MiddleNavItem } from './MiddleNav.js';
import { navigate, routeHref, type AppSection, type Route, type SettingsTab } from './router.js';
import {
  DRAWER_MEDIA_QUERY,
  NO_GESTURE,
  initialNavDrawer,
  isDrawerOpen,
  navDrawerReducer,
  shouldCloseFromScrim,
  shouldFocusMenuAfterRouteChange,
} from './nav-drawer.js';
import { createShortcutMatcher, formatKeys } from './shortcuts.js';
import { Icon, type IconName } from './ui.js';
import { themeLabel, type ThemePref } from './theme.js';

/**
 * The signed-in shell: one obsidian command bar carrying the rotating
 * MiddleNav wheel (the primary navigation on desktop and tablet), the search
 * pill, the living New transaction blob CTA and the account avatar. Under
 * 768px the wheel steps out and a drawer owns navigation, opened from the
 * menu button in the bar.
 *
 * Views own their own markup; this file owns navigation, the account menu,
 * the mobile drawer and the command-bar focus/keyboard wiring.
 */

/** A section and its display data. */
interface SectionItem {
  section: AppSection;
  label: string;
  icon: IconName;
  /** Milestone tag for a section that is not built yet. */
  milestone?: string;
}

const SECTION_LABELS: Record<AppSection, string> = {
  overview: 'Overview',
  transactions: 'Transactions',
  insights: 'Insights',
  ask: 'Ask',
  subscriptions: 'Subscriptions',
  forecast: 'Forecast',
  alerts: 'Alerts',
  imports: 'Imports',
  rules: 'Rules',
  reports: 'Reports',
  settings: 'Settings',
};

const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
  profile: 'Profile',
  security: 'Security',
  privacy: 'Data & privacy',
  integrations: 'Integrations',
  categories: 'Categories & rules',
  appearance: 'Appearance',
  balances: 'Balances & budget',
};

const GROUPS: { title: string; items: SectionItem[] }[] = [
  {
    title: 'Workspace',
    items: [
      { section: 'overview', label: 'Overview', icon: 'home' },
      { section: 'transactions', label: 'Transactions', icon: 'list' },
      { section: 'insights', label: 'Insights', icon: 'chart' },
      { section: 'ask', label: 'Ask', icon: 'chat' },
    ],
  },
  {
    title: 'Money',
    items: [
      { section: 'subscriptions', label: 'Subscriptions', icon: 'repeat' },
      { section: 'forecast', label: 'Forecast', icon: 'trend' },
      { section: 'alerts', label: 'Alerts', icon: 'bell' },
    ],
  },
  {
    title: 'Data',
    items: [
      { section: 'imports', label: 'Imports', icon: 'upload' },
      { section: 'rules', label: 'Rules', icon: 'sliders' },
      { section: 'reports', label: 'Reports', icon: 'file' },
    ],
  },
];

const SETTINGS_ITEM: SectionItem = { section: 'settings', label: 'Settings', icon: 'settings' };

/** Every section as a face on the command bar's rotating wheel, in group order. */
const MIDDLE_NAV_ITEMS: readonly MiddleNavItem[] = [
  ...GROUPS.flatMap((group) =>
    group.items.map((entry) => ({
      section: entry.section,
      label: entry.label,
      icon: entry.icon,
      group: group.title.toLowerCase() as MiddleNavGroup,
      groupLabel: group.title,
    })),
  ),
  {
    section: SETTINGS_ITEM.section,
    label: SETTINGS_ITEM.label,
    icon: SETTINGS_ITEM.icon,
    group: 'account',
    groupLabel: 'Account',
  },
];

const ACCOUNT_MENU_ID = 'account-menu';

/** Anything modal on screen owns the keyboard; the shell steps back. */
const MODAL_SELECTOR = 'dialog[open], [role="dialog"][aria-modal="true"]:not(dialog)';

function hasOpenModal(): boolean {
  return document.querySelector(MODAL_SELECTOR) !== null;
}

/** Display label for a section, used by the shell and by view titles. */
export function sectionLabel(section: AppSection): string {
  return SECTION_LABELS[section];
}

/** Display label for a settings tab. */
export function settingsTabLabel(tab: SettingsTab): string {
  return SETTINGS_TAB_LABELS[tab];
}

/** The canonical route for a section, narrowing the settings shape for TS. */
export function appRoute(section: AppSection): Route {
  if (section === 'settings') return { kind: 'app', section: 'settings' };
  return { kind: 'app', section };
}

function detectMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  const agent = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = agent.userAgentData?.platform ?? navigator.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** True on a plain left click, the only click the shell handles itself. */
function isPlainClick(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }): boolean {
  return !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0;
}

export interface AppShellProps {
  route: Extract<Route, { kind: 'app' }>;
  /** The person using the app right now. */
  who: string;
  /** Context label: "Sample household" for the demo, else the person's name. */
  householdLabel: string;
  demo: boolean;
  /** Every account the current session may switch to. */
  accounts: AccountRef[];
  accountId: string;
  email?: string;
  avatarConfig?: AvatarConfig | null;
  statementHref: string;
  themePref: ThemePref;
  syncing?: boolean;
  children: ReactNode;
  onNew: () => void;
  onOpenPalette: () => void;
  onOpenHelp: () => void;
  onSignOut: () => void;
  onSwitch: (account: AccountRef) => void;
  onEditBalances: () => void;
  onToggleTheme: () => void;
  onOpenGuide?: () => void;
  /** Hand-off so the command palette runs the same drawer toggle as `[`. */
  sidebarToggleRef?: RefObject<(() => void) | null>;
}

export function AppShell({
  route,
  who,
  householdLabel,
  demo,
  accounts,
  accountId,
  email,
  avatarConfig,
  statementHref,
  themePref,
  syncing = false,
  children,
  onNew,
  onOpenPalette,
  onOpenHelp,
  onSignOut,
  onSwitch,
  onEditBalances,
  onToggleTheme,
  onOpenGuide,
  sidebarToggleRef,
}: AppShellProps) {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(DRAWER_MEDIA_QUERY).matches,
  );
  const [drawer, dispatchDrawer] = useReducer(navDrawerReducer, isMobile, initialNavDrawer);
  const drawerOpen = isDrawerOpen(drawer);
  /** Latest drawer state for effects that must read it before dispatching. */
  const drawerStateRef = useRef(drawer);
  drawerStateRef.current = drawer;
  const [menuOpen, setMenuOpen] = useState(false);
  /** Sequence number of the current press; see nav-drawer.ts. */
  const gestureRef = useRef(NO_GESTURE);

  const section = route.section;
  const settingsTab = route.section === 'settings' ? route.tab ?? 'profile' : null;

  const isMac = useMemo(detectMac, []);
  const matcher = useMemo(() => createShortcutMatcher({ isMac }), [isMac]);

  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountWrapRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onNew, onOpenPalette, onOpenHelp });
  callbacks.current = { onNew, onOpenPalette, onOpenHelp };

  useEffect(() => {
    const query = window.matchMedia(DRAWER_MEDIA_QUERY);
    const onChange = () => setIsMobile(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // Crossing 768px swaps the drawer for the wheel; a narrower window always
  // starts closed instead of restoring a stale open drawer.
  useEffect(() => {
    dispatchDrawer({ type: 'viewport', mobile: isMobile });
    if (!isMobile) setMenuOpen(false);
  }, [isMobile]);

  // Back/forward and palette navigation move the route without a nav tap, so
  // the drawer follows the route instead of hanging over the new view. Focus
  // that was inside the drawer moves to the menu button instead of vanishing
  // with the inert subtree.
  useEffect(() => {
    const state = drawerStateRef.current;
    const root = sidebarRef.current;
    const active = typeof document === 'undefined' ? null : document.activeElement;
    const focusInside = root !== null && active !== null && root.contains(active);
    dispatchDrawer({ type: 'route-change' });
    if (shouldFocusMenuAfterRouteChange(state, focusInside)) menuButtonRef.current?.focus();
  }, [route.section, settingsTab]);

  const closeDrawer = useCallback((reason: 'close' | 'escape' | 'navigate' = 'close') => {
    dispatchDrawer({ type: reason });
    menuButtonRef.current?.focus();
  }, []);

  const openDrawer = useCallback(() => {
    dispatchDrawer({ type: 'menu-press', gesture: gestureRef.current });
  }, []);

  // The tap that opens the drawer also produces the click the freshly mounted
  // scrim receives. A press from that same gesture must not close the drawer,
  // so the scrim only closes on a press that started after it opened. A click
  // with no pointer detail behind it (assistive technology, keyboard) has no
  // gesture to compare, so it always closes.
  const onScrimPress = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    const gesture = e.detail === 0 ? null : gestureRef.current;
    if (!shouldCloseFromScrim(drawer, gesture)) return;
    closeDrawer();
  }, [closeDrawer, drawer]);

  const toggleSidebar = useCallback(() => {
    // On desktop the wheel is always on screen; only the mobile drawer toggles.
    if (!isMobile) return;
    if (drawerOpen) closeDrawer();
    else openDrawer();
  }, [closeDrawer, drawerOpen, isMobile, openDrawer]);

  // The palette runs the same action as the `[` key; the drawer stays one
  // piece of state, owned here.
  useEffect(() => {
    if (!sidebarToggleRef) return;
    sidebarToggleRef.current = toggleSidebar;
    return () => {
      sidebarToggleRef.current = null;
    };
  }, [sidebarToggleRef, toggleSidebar]);

  const closeAccountMenu = useCallback(() => {
    setMenuOpen(false);
    accountButtonRef.current?.focus();
  }, []);

  // Focus lands on the first link inside an opened drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    firstLinkRef.current?.focus();
  }, [drawerOpen]);

  // Outside click closes the account menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountWrapRef.current?.contains(e.target as Node)) return;
      setMenuOpen(false);
      accountButtonRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  // One window listener, one matcher. A handled key comes back defaultPrevented
  // and a modal owns every key, so an open sheet keeps its own Escape.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      // The palette and the sheets handle their own keys; every shortcut is
      // ignored while one is open, Escape included.
      if (hasOpenModal()) return;
      const target = e.target;
      const element = target instanceof HTMLElement ? target : null;
      const id = matcher({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        targetTag: element?.tagName,
        targetEditable: element?.isContentEditable === true,
        timeStamp: e.timeStamp,
      });
      if (id === null) return;

      // Escape closes the drawer or the account menu, never behind a modal.
      if (id === 'escape') {
        if (menuOpen) {
          e.preventDefault();
          closeAccountMenu();
          return;
        }
        if (drawerOpen) {
          e.preventDefault();
          closeDrawer('escape');
        }
        return;
      }

      // No drawer on desktop: `[` is a graceful no-op there and never eats the key.
      if (id === 'sidebar' && !isMobile) return;
      e.preventDefault();
      switch (id) {
        case 'palette':
        case 'search':
          callbacks.current.onOpenPalette();
          break;
        case 'help':
          callbacks.current.onOpenHelp();
          break;
        case 'new':
          callbacks.current.onNew();
          break;
        case 'sidebar':
          toggleSidebar();
          break;
        case 'go-overview':
          navigate(appRoute('overview'));
          break;
        case 'go-transactions':
          navigate(appRoute('transactions'));
          break;
        case 'go-insights':
          navigate(appRoute('insights'));
          break;
        case 'go-settings':
          navigate(appRoute('settings'));
          break;
        case 'go-ask':
          navigate(appRoute('ask'));
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeAccountMenu, closeDrawer, drawerOpen, isMobile, matcher, menuOpen, toggleSidebar]);

  const onNavClick = (target: AppSection) => (e: ReactMouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    if (drawerOpen) closeDrawer('navigate');
    navigate(appRoute(target));
  };

  const item = (entry: SectionItem, current: boolean) => (
    <a
      key={entry.section}
      className="shell-item"
      href={routeHref(appRoute(entry.section))}
      aria-current={current ? 'page' : undefined}
      aria-label={entry.label}
      title={entry.milestone ? `${entry.label} · Planned ${entry.milestone}` : entry.label}
      onClick={onNavClick(entry.section)}
    >
      <span className="shell-item-icon" aria-hidden="true"><Icon name={entry.icon} size={18} /></span>
      <span className="shell-item-label">{entry.label}</span>
      {entry.milestone ? <span className="shell-item-tag" aria-hidden="true">{entry.milestone}</span> : null}
    </a>
  );

  const settingsHref = settingsTab === null
    ? routeHref(appRoute('settings'))
    : routeHref({ kind: 'app', section: 'settings', tab: settingsTab });

  // The wheel leaves the settings tab alone when it is already on Settings.
  const ringHref = useCallback(
    (target: AppSection) => (target === 'settings' ? settingsHref : routeHref(appRoute(target))),
    [settingsHref],
  );
  const ringNavigate = useCallback(
    (target: AppSection) => {
      if (target === 'settings' && settingsTab !== null) return;
      navigate(appRoute(target));
    },
    [settingsTab],
  );

  const crumbs = settingsTab === null
    ? [householdLabel, sectionLabel(section)]
    : [householdLabel, sectionLabel('settings'), settingsTabLabel(settingsTab)];

  const others = accounts.filter((account) => account.id !== accountId);

  const onDrawerKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!drawerOpen || e.key !== 'Tab') return;
    const root = sidebarRef.current;
    if (!root) return;
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    ).filter((el) => el.offsetParent !== null);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const goSettingsFromMenu = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    setMenuOpen(false);
    if (drawerOpen) closeDrawer('navigate');
    if (settingsTab === null) navigate(appRoute('settings'));
  };

  /** The account popover: same items in the desktop bar and the mobile drawer. */
  const accountMenu = menuOpen ? (
    <div id={ACCOUNT_MENU_ID} className="shell-menu">
      <div className="shell-menu-id">
        <span className="shell-menu-name">{who}</span>
        {email ? <span className="shell-menu-email">{email}</span> : null}
      </div>
      {others.length > 0 ? (
        <>
          <p className="shell-menu-label">View as</p>
          {others.map((account) => (
            <button
              key={account.id}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onSwitch(account);
              }}
            >
              <Avatar name={displayName(account.owner)} size={24} decorative className="shell-avatar" />
              {displayName(account.owner)}
            </button>
          ))}
          <hr />
        </>
      ) : null}
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          onEditBalances();
        }}
      >
        <Icon name="settings" size={16} />Balances &amp; budget
      </button>
      <a href={statementHref}>
        <Icon name="download" size={16} />Download statement
      </a>
      <a href={settingsHref} onClick={goSettingsFromMenu}>
        <Icon name="sliders" size={16} />Settings
      </a>
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          if (drawerOpen) closeDrawer('navigate');
          onOpenHelp();
        }}
      >
        <Icon name="info" size={16} />Keyboard shortcuts<span className="shell-menu-key" aria-hidden="true">?</span>
      </button>
      {demo && onOpenGuide ? (
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onOpenGuide();
            // Keep focus somewhere real when the menu item unmounts: the tour
            // returns focus here when it closes.
            if (drawerOpen) closeDrawer('navigate');
            else accountButtonRef.current?.focus({ preventScroll: true });
          }}
        >
          <Icon name="target" size={16} />Guided tour
        </button>
      ) : null}
      <hr />
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          onSignOut();
        }}
      >
        <Icon name="logout" size={16} />{demo ? 'Exit sample' : 'Sign out'}
      </button>
    </div>
  ) : null;

  const brandLink = (ref: RefObject<HTMLAnchorElement | null> | undefined, size: number) => (
    <a
      ref={ref}
      className="shell-brand"
      href={routeHref(appRoute('overview'))}
      aria-label="P2P Ledger overview"
      title="P2P Ledger"
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        if (drawerOpen) closeDrawer('navigate');
        navigate(appRoute('overview'));
      }}
    >
      <BrandMark size={size} />
      <BrandWordmark className="shell-brand-word" />
    </a>
  );

  const themeButton = (top: boolean) => (
    <button
      type="button"
      className={`shell-icon-btn shell-theme${top ? ' shell-top-theme' : ''}`}
      aria-label={themeLabel(themePref)}
      title={themeLabel(themePref)}
      onClick={onToggleTheme}
    >
      <ThemeGlyph pref={themePref} />
    </button>
  );

  const helpButton = (top: boolean) => (
    <button
      type="button"
      className={`shell-icon-btn shell-help${top ? ' shell-top-help' : ''}`}
      aria-label="Show keyboard shortcuts"
      title="Keyboard shortcuts (?)"
      onClick={onOpenHelp}
    >
      <span className="shell-help-glyph" aria-hidden="true">?</span>
    </button>
  );

  const accountButton = (compact: boolean) => (
    <button
      ref={accountButtonRef}
      type="button"
      className={`shell-account${compact ? ' shell-account-round' : ''}`}
      aria-expanded={menuOpen}
      aria-controls={ACCOUNT_MENU_ID}
      aria-label={`Account menu for ${who}`}
      title={who}
      onClick={() => setMenuOpen((open) => !open)}
    >
      <Avatar name={who} config={avatarConfig} size={compact ? 26 : 24} decorative className="shell-avatar" />
      {compact ? null : <span className="shell-account-name">{who}</span>}
    </button>
  );

  return (
    <div
      className="shell"
      onPointerDownCapture={() => {
        // Every press gets its own number, so the scrim can tell a fresh tap
        // from the tail of the tap that opened the drawer.
        gestureRef.current += 1;
      }}
    >
      {/* The scrim comes before the drawer in the DOM and below it in
          paint order (50 < 60 in shell.css), so it can never cover the nav. */}
      {drawerOpen ? (
        <div className="shell-backdrop" aria-hidden="true" onClick={onScrimPress} />
      ) : null}

      {/* The drawer exists only below 768px. From 768px up the wheel is the nav. */}
      {isMobile ? (
        <aside
          id="app-sidebar"
          ref={sidebarRef}
          className={`shell-sidebar glass${drawerOpen ? ' is-open' : ''}`}
          aria-label="Navigation"
          inert={!drawerOpen ? true : undefined}
          onKeyDown={onDrawerKeyDown}
        >
          <div className="shell-side-head">{brandLink(firstLinkRef as RefObject<HTMLAnchorElement | null>, 24)}</div>

          <button
            type="button"
            className="shell-side-search"
            onClick={() => {
              closeDrawer('navigate');
              onOpenPalette();
            }}
          >
            <Icon name="search" size={16} />
            <span className="shell-side-search-label">Search or jump to…</span>
            <kbd>{formatKeys('Mod+K', isMac)}</kbd>
          </button>

          <nav className="shell-nav" aria-label="Main">
            {GROUPS.map((group) => (
              <div key={group.title} className="shell-group">
                <p className="shell-group-label">{group.title}</p>
                {group.items.map((entry) => item(entry, entry.section === section))}
              </div>
            ))}
            <div className="shell-nav-end">
              <div className="shell-group">
                <a
                  className="shell-item"
                  href={settingsHref}
                  aria-current={section === 'settings' ? 'page' : undefined}
                  aria-label={SETTINGS_ITEM.label}
                  title={SETTINGS_ITEM.label}
                  onClick={(e) => {
                    if (!isPlainClick(e)) return;
                    e.preventDefault();
                    if (drawerOpen) closeDrawer('navigate');
                    if (settingsTab === null) navigate(appRoute('settings'));
                  }}
                >
                  <span className="shell-item-icon" aria-hidden="true"><Icon name={SETTINGS_ITEM.icon} size={18} /></span>
                  <span className="shell-item-label">{SETTINGS_ITEM.label}</span>
                </a>
              </div>
            </div>
          </nav>

          <div className="shell-side-foot" ref={accountWrapRef}>
            {accountButton(false)}
            {helpButton(false)}
            {themeButton(false)}
            {accountMenu}
          </div>
        </aside>
      ) : null}

      <div className="shell-col">
        <header className="shell-top glass">
          {isMobile ? (
            <button
              ref={menuButtonRef}
              type="button"
              className="shell-icon-btn shell-menu-btn"
              aria-label={drawerOpen ? 'Close navigation' : 'Open navigation'}
              aria-controls="app-sidebar"
              aria-expanded={drawerOpen}
              onClick={() => {
                if (drawerOpen) closeDrawer();
                else openDrawer();
              }}
            >
              <Icon name="list" size={18} />
            </button>
          ) : null}

          {brandLink(undefined, 26)}

          {isMobile ? <span className="shell-grow" aria-hidden="true" /> : null}

          {!isMobile ? (
            <span
              className="shell-context"
              title={crumbs.join(' / ')}
            >
              <span className="shell-context-dot" aria-hidden="true" />
              <span className="shell-context-text">{householdLabel}</span>
            </span>
          ) : null}

          <MiddleNav
            items={MIDDLE_NAV_ITEMS}
            current={section}
            hrefFor={ringHref}
            onNavigate={ringNavigate}
          />

          {syncing ? (
            <span className="shell-sync" role="status" aria-label="Syncing">
              <span className="shell-sync-dot" aria-hidden="true" />
              <span className="shell-sync-label">Syncing</span>
            </span>
          ) : null}

          <button
            type="button"
            className="shell-search"
            aria-label="Search transactions or jump to a page"
            title={`Search or jump to… (${formatKeys('Mod+K', isMac)})`}
            data-tour="search"
            onClick={onOpenPalette}
          >
            <Icon name="search" size={16} />
            <span className="shell-search-label">Search or jump to…</span>
            <kbd>{formatKeys('Mod+K', isMac)}</kbd>
          </button>

          <InkCTA onNew={onNew} />

          {!isMobile ? (
            <div className="shell-bar-end">
              {helpButton(true)}
              {themeButton(true)}
              <div className="shell-account-wrap" ref={accountWrapRef}>
                {accountButton(true)}
                {accountMenu}
              </div>
            </div>
          ) : null}
        </header>

        <nav className="app-shell-crumbs" aria-label="Breadcrumb">
          <ol className="sr-only">
            {crumbs.map((crumb, index) => (
              <li
                key={crumb}
                aria-current={index === crumbs.length - 1 ? 'page' : undefined}
              >
                {crumb}
              </li>
            ))}
          </ol>
        </nav>

        <main id="main" className="main shell-main">{children}</main>
      </div>
    </div>
  );
}

/** Sections whose content is only described in the plan. */
export const PLANNED_SECTIONS = [] as const;

/** Every section that renders the shared planned empty state. */
export type PlannedSection = (typeof PLANNED_SECTIONS)[number];

/** Narrowing guard for the planned sections. */
export function isPlannedSection(section: AppSection): section is PlannedSection {
  return (PLANNED_SECTIONS as readonly string[]).includes(section);
}

/** system / light / dark glyph for the theme button. */
function ThemeGlyph({ pref }: { pref: ThemePref }) {
  if (pref === 'light') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
      </svg>
    );
  }
  if (pref === 'dark') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.5 14.1A8.5 8.5 0 0 1 9.9 3.5 8.5 8.5 0 1 0 20.5 14.1Z" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" stroke="none" />
    </svg>
  );
}
