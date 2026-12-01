/** @jest-environment jsdom */
/**
 * People's start key and its words
 *
 * The key reads Start watching. Pressed, it starts a short wait and reads
 * "Starting in N s" beside a Start now key that starts the watch at once,
 * with one plain line on why the wait is there. While watching it reads Stop,
 * and while an alert sounds, Stop alert. The wait is set in People's settings
 * as 0, 10, 30 or 60 seconds. No word the panel shows reads arm, armed,
 * arming, disarm or disarmed.
 */

import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SecurityPanel } from '@/components/SecurityPanel';
import { DEFAULT_SECURITY_SETTINGS, useSecurityStore } from '@/stores/security-store';

jest.mock('@/lib/tts-alerts', () => ({
  getTTSManager: () => ({ initialize: async () => {}, setCustomMessages() {} }),
  PRESET_MESSAGES: { authoritative: [] },
}));

const ALARM_WORDS = /\b(arm|armed|arming|disarm|disarmed)\b/i;
const WAIT_LINE = 'Watching starts after a short wait so you can step out of view.';

beforeEach(() => {
  jest.useFakeTimers();
  useSecurityStore.setState({
    armingState: 'disarmed',
    armingTimeRemaining: 0,
    currentPersonCount: 0,
    settings: { ...DEFAULT_SECURITY_SETTINGS },
  });
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

function checked(name: string): boolean {
  return (screen.getByRole('radio', { name }) as HTMLInputElement).checked === true;
}

function panelWords(container: HTMLElement): string {
  return container.textContent ?? '';
}

it('reads Start watching, then Starting in 10 s beside Start now with the plain line, then Stop', () => {
  const { container } = render(<SecurityPanel />);
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
  expect(screen.queryByText(WAIT_LINE)).toBeNull();
  expect(panelWords(container)).not.toMatch(ALARM_WORDS);

  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  expect(useSecurityStore.getState().armingState).toBe('arming');
  expect(screen.getByRole('button', { name: /^Starting in 10 s/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Start now' })).toBeTruthy();
  expect(screen.getByText(WAIT_LINE)).toBeTruthy();
  expect(panelWords(container)).not.toMatch(ALARM_WORDS);

  act(() => { jest.advanceTimersByTime(1_000); });
  expect(screen.getByRole('button', { name: /^Starting in 9 s/ })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Start now' }));
  expect(useSecurityStore.getState().armingState).toBe('armed');
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start now' })).toBeNull();
  expect(screen.queryByText(WAIT_LINE)).toBeNull();
  expect(panelWords(container)).not.toMatch(ALARM_WORDS);

  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
  expect(screen.getByRole('button', { name: 'Start watching' })).toBeTruthy();
});

it('the key pressed during the wait stops it', () => {
  render(<SecurityPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  fireEvent.click(screen.getByRole('button', { name: /^Starting in 10 s/ }));
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
});

it('reads Stop alert while an alert sounds', () => {
  useSecurityStore.setState({ armingState: 'triggered' });
  const { container } = render(<SecurityPanel />);
  expect(screen.getByRole('button', { name: 'Stop alert' })).toBeTruthy();
  expect(panelWords(container)).not.toMatch(ALARM_WORDS);
  fireEvent.click(screen.getByRole('button', { name: 'Stop alert' }));
  expect(useSecurityStore.getState().armingState).toBe('disarmed');
});

it('the state reads Not watching, Starting, Watching or Alert', () => {
  const { container, rerender } = render(<SecurityPanel />);
  expect(panelWords(container)).toContain('Not watching');
  for (const [state, words] of [['arming', 'Starting'], ['armed', 'Watching'], ['triggered', 'Alert']] as const) {
    act(() => useSecurityStore.setState({ armingState: state, armingTimeRemaining: state === 'arming' ? 10 : 0 }));
    rerender(<SecurityPanel />);
    expect(panelWords(container)).toContain(words);
    expect(panelWords(container)).not.toMatch(ALARM_WORDS);
  }
});

it("People's settings set the wait to 0, 10, 30 or 60 seconds, and 0 starts watching at once", () => {
  render(<SecurityPanel />);
  const group = screen.getByRole('radiogroup', { name: 'Wait before watching starts' });
  // Native radios, so the arrow keys move between the waits as in any radio group.
  const radios = Array.from(group.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
  expect(radios.map((el) => el.closest('label')?.textContent)).toEqual(['0 s', '10 s', '30 s', '60 s']);
  expect(new Set(radios.map((el) => el.name)).size).toBe(1);
  expect(checked('10 s')).toBe(true);

  fireEvent.click(screen.getByRole('radio', { name: '60 s' }));
  expect(useSecurityStore.getState().settings.armingCountdown).toBe(60);
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  expect(screen.getByRole('button', { name: /^Starting in 60 s/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^Starting in 60 s/ }));

  fireEvent.click(screen.getByRole('radio', { name: '0 s' }));
  expect(useSecurityStore.getState().settings.armingCountdown).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  expect(useSecurityStore.getState().armingState).toBe('armed');
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
});

it('shows a saved wait of 30 seconds as chosen', () => {
  useSecurityStore.setState({ settings: { ...DEFAULT_SECURITY_SETTINGS, armingCountdown: 30 } });
  render(<SecurityPanel />);
  expect(checked('30 s')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  expect(screen.getByRole('button', { name: /^Starting in 30 s/ })).toBeTruthy();
});

it('the wait radios of two panels on one page keep apart', () => {
  render(<><SecurityPanel /><SecurityPanel /></>);
  const groups = screen.getAllByRole('radiogroup', { name: 'Wait before watching starts' });
  const names = groups.map((group) => (group.querySelector('input[type="radio"]') as HTMLInputElement).name);
  expect(names[0]).not.toBe(names[1]);
});

it('keeps focus on the start key through the wait, and Start now leaves it on Stop', () => {
  render(<SecurityPanel />);
  const start = screen.getByRole('button', { name: 'Start watching' });
  start.focus();
  fireEvent.click(start);
  const wait = screen.getByRole('button', { name: /^Starting in 10 s/ });
  expect(document.activeElement).toBe(wait);

  const now = screen.getByRole('button', { name: 'Start now' });
  now.focus();
  fireEvent.click(now);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stop' }));
});

it('keeps focus on the start key when the wait runs out', () => {
  render(<SecurityPanel />);
  const start = screen.getByRole('button', { name: 'Start watching' });
  start.focus();
  fireEvent.click(start);
  // The wait counts down a second at a time, each second its own render.
  for (let second = 0; second < 10; second++) act(() => { jest.advanceTimersByTime(1_000); });
  expect(useSecurityStore.getState().armingState).toBe('armed');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stop' }));
});

it('moves focus to Stop when the wait runs out while Start now has it', () => {
  render(<SecurityPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Start watching' }));
  screen.getByRole('button', { name: 'Start now' }).focus();
  for (let second = 0; second < 10; second++) act(() => { jest.advanceTimersByTime(1_000); });
  expect(useSecurityStore.getState().armingState).toBe('armed');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stop' }));
});
