/** @jest-environment jsdom */
/**
 * A use's call opens the dashboard with its way on every device
 *
 * The home page's use cards and each use page's keys open
 * /dashboard/?way=<way> (with the use's answer for Motion and sound) in the
 * words the uses registry gives them, before setup and once setup is done
 * on the device, so the dashboard's line names the way and its Start
 * watching starts it.
 */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { UseStartLink } from '@/components/home/UseStartLink';
import { USES } from '@/lib/uses';
import { useOnboardingStore } from '@/stores/onboarding-store';

jest.mock('next/navigation', () => ({
  usePathname: () => '/uses/',
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const words = (element: Element | null) => (element?.textContent || '').replace(/\s+/g, ' ').trim();
// An address without the slash before its query: the export adds it, the test's links do not.
const bare = (href: string | null) => (href || '').replace(/\/(?=\?|$)/, '');

/** Each use's key, as words and address, once script has read the device's setup record. */
async function keys(arrow: boolean): Promise<Array<[string, string]>> {
  const view = render(
    <>
      {USES.map((use) => (
        <UseStartLink key={use.slug} use={use} arrow={arrow} />
      ))}
    </>
  );
  await act(async () => undefined);
  return Array.from(view.container.querySelectorAll('a')).map((link): [string, string] => [words(link), bare(link.getAttribute('href'))]);
}

const EXPECTED: Array<[string, string]> = [
  ['Set it up for a nap', '/dashboard?way=monitor&use=baby'],
  ['Set it up for your pet', '/dashboard?way=monitor&use=pet'],
  ['Set it up together', '/dashboard?way=monitor&use=elderly'],
  ['Set it up for a lost pet', '/dashboard?way=lost-found'],
  ['Set it up for a feeding station', '/dashboard?way=wildlife'],
  ['Set it up for wildlife', '/dashboard?way=wildlife'],
];

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("a use's key", () => {
  it('opens the dashboard with its way on a device whose setup is not done', async () => {
    useOnboardingStore.setState({ isComplete: false });
    expect(await keys(false)).toEqual(EXPECTED);
  });

  it('opens the dashboard with its way, in the same words, once setup is done on the device', async () => {
    useOnboardingStore.setState({
      isComplete: true,
      selectedScenario: 'pet',
      acceptedDisclaimers: { main: true, scenario: true, privacy: true, terms: true },
    });
    // The home's use cards, then a use page's first screen and closing band (with the arrow).
    expect(await keys(false)).toEqual(EXPECTED);
    cleanup();
    expect(await keys(true)).toEqual(EXPECTED);
  });
});
