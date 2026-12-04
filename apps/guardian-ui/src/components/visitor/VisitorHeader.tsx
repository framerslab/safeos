/**
 * Visitor header
 *
 * The header of the home page and the other public pages: the mark and the
 * wordmark as a link to the home page on every page, four links with Privacy
 * as the fifth from 1024 px and About and Contact after it from 1280 px,
 * GitHub, the look switch and the start key, in one row at every width from
 * 320 px. A row that runs short gives up links before it wraps: GitHub's
 * count, then About and Contact, then Privacy. On a phone, and whenever the
 * links that remain do not fit the row (a narrow window or larger text), the
 * links and the start key are rows of the Menu. Before script runs every link works and Menu is a link to
 * the footer's links. App pages carry the app's header (components/app).
 *
 * @module components/visitor/VisitorHeader
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { barePath } from '@/lib/visitor-routes';
import { useSetupDone } from '@/lib/use-setup-done';
import { CONTACT_PATH, CONTACT_TITLE } from '@/lib/contact';
import { GUIDES_PATH, GUIDES_TITLE } from '@/lib/guide-paths';
import { USES_PATH, USES_TITLE } from '@/lib/uses';
import { SiteMark } from './SiteMark';
import { LookSwitch } from './LookSwitch';
import { StartLink } from './StartLink';
import { GitHubIconLink, GitHubLink, GITHUB_URL } from './GitHubLink';

export { GITHUB_URL };

interface HeaderLink {
  href: string;
  label: string;
  /** The page on which the link is marked as the page being read. */
  page?: string;
  /** Marked on the pages under `page` too, as each use's page under /uses. */
  section?: boolean;
  /** In the row from 1024 px only; under that the footer and the Menu hold it. */
  wide?: boolean;
  /** In the row from 1280 px only; under that the footer and the Menu hold it. */
  wider?: boolean;
}

// The row's links, in the order a first visit needs them.
const LINKS: HeaderLink[] = [
  { href: '/how-it-works/', label: 'How it works', page: '/how-it-works' },
  { href: USES_PATH, label: USES_TITLE, page: '/uses', section: true },
  { href: GUIDES_PATH, label: GUIDES_TITLE, page: '/guides', section: true },
  { href: '/faq/', label: 'FAQ', page: '/faq' },
  { href: '/privacy/', label: 'Privacy', page: '/privacy', wide: true },
  { href: '/about/', label: 'About', page: '/about', wider: true },
  { href: CONTACT_PATH, label: CONTACT_TITLE, page: '/contact', wider: true },
];

// The Menu's rows after the start key: the row's links, then the page the
// row has no room for. GitHub with its count is the last row.
const MENU_LINKS: HeaderLink[] = [
  ...LINKS,
  { href: '/blog/', label: 'Blog', page: '/blog' },
];

/** The row link's class: its own, and the width it joins the row at. */
function rowClass(link: HeaderLink): string {
  if (link.wider) return 'site-header__link site-header__link--wider';
  return link.wide ? 'site-header__link site-header__link--wide' : 'site-header__link';
}

/**
 * Whether the window is at least this wide, as the stylesheet's media rules
 * read it. Without matchMedia the rule cannot be read, so the link counts as
 * shown and focus stays where it is.
 */
function widthShows(width: '48em' | '64em' | '80em'): boolean {
  if (typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(`(min-width: ${width})`).matches;
}

/** Whether the link names the page being read, or the section it stands in. */
function marksPage(link: HeaderLink, pathname: string): boolean {
  if (!link.page) return false;
  return pathname === link.page || (!!link.section && pathname.startsWith(`${link.page}/`));
}

// What takes focus when pressed and can be reached with Tab. The main content
// takes focus on a press too (its tabindex of -1 lets the skip link move focus
// there), but a press on it counts as a press on the page.
const TAKES_FOCUS =
  'a[href], button, input, select, textarea, summary, label, iframe, video[controls], audio[controls], [tabindex]:not([tabindex="-1"]), [contenteditable]';

export function VisitorHeader() {
  const pathname = barePath(usePathname());
  const isHome = pathname === '/';
  const setupDone = useSetupDone();
  const [scriptArrived, setScriptArrived] = useState(false);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // 'small': the wordmark keeps its own size; 'true': the wordmark leaves the row.
  const [compact, setCompact] = useState<'small' | 'true' | null>(null);
  // A short row folds the star count to the GitHub mark, then drops About and
  // Contact, then Privacy.
  const [short, setShort] = useState<'github' | 'about' | 'privacy' | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const menuKeyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setScriptArrived(true);
  }, []);

  // Closing the Menu, by Escape, by a press outside or by one of its rows,
  // puts focus back on the Menu key.
  const closeMenu = useCallback(() => {
    setOpen(false);
    menuKeyRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    const onPointerDown = (event: Event) => {
      const target = event.target;
      if (!navRef.current || !(target instanceof Node) || navRef.current.contains(target)) return;
      closeMenu();
      // The browser moves focus as part of the press, after this listener:
      // to what was pressed when that takes focus, otherwise to the page. A
      // press on the page puts focus back on the Menu key once it has ended;
      // a press that never ends in a click (a scroll) gives up after a second.
      if (target instanceof Element && target.closest(TAKES_FOCUS)) return;
      let timer = 0;
      const refocus = () => {
        window.clearTimeout(timer);
        document.removeEventListener('click', refocus, true);
        menuKeyRef.current?.focus();
      };
      timer = window.setTimeout(() => document.removeEventListener('click', refocus, true), 1000);
      document.addEventListener('click', refocus, true);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, closeMenu]);

  // A new page starts with the Menu closed.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // No line under the bar in the first screen; a line once the page has
  // moved under it.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 0);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The links and the start key join the row only while the row holds them.
  // The row is measured as it would be with them in it; when it overflows
  // (a narrow window or larger text) they stay in the Menu. When even the
  // mark, the wordmark, the look switch and Menu overflow (much larger text
  // on a phone), the wordmark keeps its own size; when that still overflows,
  // the wordmark leaves the row and the link keeps its name.
  useEffect(() => {
    const nav = navRef.current;
    const bar = barRef.current;
    if (!nav || !bar) return;
    const measure = () => {
      const focused = document.activeElement;
      const wasCollapsed = nav.getAttribute('data-collapsed');
      const wasCompact = nav.getAttribute('data-compact');
      const wasShort = nav.getAttribute('data-short');
      const overflows = () => bar.scrollWidth > bar.clientWidth + 0.5;
      nav.removeAttribute('data-collapsed');
      nav.removeAttribute('data-compact');
      nav.removeAttribute('data-short');
      // Fold the star count to the GitHub mark, then give up About and
      // Contact, then Privacy. The remaining links move into the Menu if the
      // row still overflows.
      let shortRow: 'github' | 'about' | 'privacy' | null = null;
      for (const leaves of ['github', 'about', 'privacy'] as const) {
        if (!overflows()) break;
        nav.setAttribute('data-short', leaves);
        shortRow = leaves;
      }
      const rowOverflows = overflows();
      if (rowOverflows) {
        nav.removeAttribute('data-short');
        shortRow = null;
      }
      let compactRow: 'small' | 'true' | null = null;
      if (rowOverflows) {
        nav.setAttribute('data-collapsed', 'true');
        if (overflows()) {
          nav.setAttribute('data-compact', 'small');
          compactRow = overflows() ? 'true' : 'small';
        }
      }
      if (wasCollapsed !== null) nav.setAttribute('data-collapsed', wasCollapsed);
      else nav.removeAttribute('data-collapsed');
      if (wasCompact !== null) nav.setAttribute('data-compact', wasCompact);
      else nav.removeAttribute('data-compact');
      if (wasShort !== null) nav.setAttribute('data-short', wasShort);
      else nav.removeAttribute('data-short');
      setCollapsed(rowOverflows);
      setCompact(compactRow);
      setShort(shortRow);
      if (focused instanceof HTMLElement && nav.contains(focused)) {
        const showMark = rowOverflows || shortRow !== null || !window.matchMedia?.('(min-width: 64em)').matches;
        if (focused.matches('.site-header__github, .site-header__github-icon')) {
          const next = nav.querySelector<HTMLElement>(showMark ? '.site-header__github-icon' : '.site-header__github');
          if (next && next !== focused) {
            if (rowOverflows) nav.setAttribute('data-collapsed', 'true');
            else nav.removeAttribute('data-collapsed');
            if (shortRow) nav.setAttribute('data-short', shortRow);
            else nav.removeAttribute('data-short');
            next.focus();
          }
        } else if ((rowOverflows || !widthShows('48em')) && focused.closest('.site-header__links, .site-header__start')) {
          // The row's links and the start key leave when the row collapses,
          // and under 768 px (48em) the stylesheet hides them and shows the
          // Menu key even when the row would fit.
          if (rowOverflows) nav.setAttribute('data-collapsed', 'true');
          menuKeyRef.current?.focus();
        } else if (
          // A link leaves the row when the row runs short or when the window
          // narrows past the width the stylesheet shows it from: Privacy
          // from 1024 px (64em), About and Contact from 1280 px (80em).
          (focused.closest('.site-header__link--wide, .site-header__link--wider') &&
            (shortRow === 'privacy' || !widthShows('64em'))) ||
          (focused.closest('.site-header__link--wider') && (shortRow === 'about' || !widthShows('80em')))
        ) {
          nav.querySelector<HTMLElement>('.site-header__start')?.focus();
        }
      }
      // From the tablet width a row that holds the links shows no Menu and
      // no Menu key: an open one closes, so it does not come back when the
      // window narrows, and focus inside it or on its key moves to the start
      // key in the row.
      if (!rowOverflows && window.matchMedia?.('(min-width: 48em)').matches) {
        const focused = document.activeElement;
        const onMenuKey = !!menuKeyRef.current && focused === menuKeyRef.current;
        if (onMenuKey || nav.querySelector('#site-menu')?.contains(focused)) {
          nav.removeAttribute('data-collapsed');
          nav.querySelector<HTMLElement>('.site-header__start')?.focus();
        }
        setOpen(false);
      }
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(bar);
    window.addEventListener('resize', measure);
    document.fonts?.ready?.then(measure).catch(() => undefined);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [setupDone, scriptArrived]);

  // With the row able to hold the links again, an open Menu has nothing to
  // show that the row does not.
  const menuInUse = open && scriptArrived;

  const brand = (
    <>
      <SiteMark />
      <span className="wordmark" translate="no">
        <span className="wordmark__first">SafeOS</span>
        <span className="wordmark__second">Guardian</span>
      </span>
    </>
  );

  return (
    <nav
      ref={navRef}
      aria-label="Site"
      // Focus that moves to what stands behind the open Menu closes it. Focus
      // that goes to nothing on the page (another window, a press between two
      // rows) leaves it open, so a row being pressed stays under the press.
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (menuInUse && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
      }}
      className="site-header"
      data-script={scriptArrived ? 'true' : undefined}
      data-collapsed={collapsed ? 'true' : undefined}
      data-compact={compact ?? undefined}
      data-short={short ?? undefined}
      data-scrolled={scrolled ? 'true' : undefined}
    >
      <div ref={barRef} className="site-header__bar">
        <Link href="/" className="site-header__brand" aria-label="SafeOS Guardian, home">
          {brand}
        </Link>

        <div className="site-header__links">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={rowClass(link)}
              aria-current={marksPage(link, pathname) ? 'page' : undefined}
            >
              {link.label}
            </Link>
          ))}
        </div>

        <div className="site-header__actions">
          <GitHubIconLink className="site-header__github-icon" />
          <GitHubLink className="site-header__link site-header__github" place="row" />
          <LookSwitch />
          <StartLink className="key key--solid site-header__start" />
          {scriptArrived ? (
            <button
              ref={menuKeyRef}
              type="button"
              className="key key--word site-header__menu-key"
              aria-label={menuInUse ? 'Close menu' : 'Menu'}
              aria-expanded={menuInUse}
              aria-controls="site-menu"
              onClick={() => (menuInUse ? closeMenu() : setOpen(true))}
            >
              <span className="menu-key__words">
                <span aria-hidden={menuInUse ? 'true' : undefined}>Menu</span>
                <span aria-hidden={menuInUse ? undefined : 'true'}>Close</span>
              </span>
            </button>
          ) : (
            <a href="#site-links" className="key key--word site-header__menu-key">
              Menu
            </a>
          )}
        </div>
      </div>

      <div id="site-menu" className="site-menu" hidden={!menuInUse}>
        <StartLink className="key key--solid site-menu__start" onClick={closeMenu} />
        {MENU_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="site-menu__row"
            aria-current={marksPage(link, pathname) ? 'page' : undefined}
            onClick={closeMenu}
          >
            {link.label}
          </Link>
        ))}
        <GitHubLink className="site-menu__row" place="menu" onClick={closeMenu} />
      </div>
    </nav>
  );
}

export default VisitorHeader;
