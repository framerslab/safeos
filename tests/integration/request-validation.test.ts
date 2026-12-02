/**
 * Request validation: what the API's schemas accept and refuse, the value a
 * route is handed, and what a refused request is told.
 *
 * Each schema runs through the middleware the routes use
 * (src/api/middleware/validate.ts); the last tests send real requests.
 */

import { describe, it, expect } from 'vitest';
import type { Request, Response } from 'express';
import { startPipeline } from '../helpers/pipeline.js';
import { validate } from '../../src/api/middleware/validate.js';
import {
  AlertSummaryQuerySchema,
  AnalysisStatsQuerySchema,
  CreateProfileSchema,
  CreateStreamSchema,
  CreateWebhookSchema,
  ExportQuerySchema,
  IdParamsSchema,
  ListFlagsQuerySchema,
  PaginationSchema,
  PushSubscriptionSchema,
  ReviewQueueQuerySchema,
  SmsConfigSchema,
  TelegramConfigSchema,
  UpdateUserProfileSchema,
} from '../../src/api/schemas/index.js';

type Target = 'body' | 'query' | 'params';
type Schema = Parameters<typeof validate>[0];

/** Runs one input through the middleware, as a route would. */
function check(schema: Schema, input: unknown, target: Target = 'body') {
  const req = { [target]: input } as unknown as Request;
  const outcome = { passed: false, status: 0, body: undefined as any };
  const res = {
    status(code: number) { outcome.status = code; return res; },
    json(value: unknown) { outcome.body = value; return res; },
  } as unknown as Response;
  validate(schema, target)(req, res, () => { outcome.passed = true; });
  return { ...outcome, value: (req as any)[target] };
}

const webhook = { name: 'Hook', url: 'https://example.com/hook', events: ['alert.created'] };
const push = { endpoint: 'https://fcm.googleapis.com/push/test', keys: { p256dh: 'key', auth: 'auth' } };
const settings = (value: Record<string, unknown>) => ({ notificationSettings: value });

describe('a request the schemas accept', () => {
  const accepted: Array<[string, Schema, Target, unknown, unknown]> = [
    ['a list with no paging gets 50 from 0', PaginationSchema, 'query', {}, { limit: 50, offset: 0 }],
    ['paging in the address is read as numbers', PaginationSchema, 'query', { limit: '5', offset: '10' }, { limit: 5, offset: 10 }],
    ['a flag list keeps its tier as a number', ListFlagsQuerySchema, 'query', { tier: '2' }, { limit: 50, offset: 0, tier: 2 }],
    ['the review queue gets 20', ReviewQueueQuerySchema, 'query', {}, { limit: 20 }],
    ['an export with no format is JSON', ExportQuerySchema, 'query', {}, { format: 'json' }],
    ['an export from a UTC time', ExportQuerySchema, 'query', { startDate: '2026-01-01T00:00:00Z' }, { format: 'json', startDate: '2026-01-01T00:00:00Z' }],
    ['an export from a UTC time with milliseconds', ExportQuerySchema, 'query', { endDate: '2026-01-01T00:00:00.123Z' }, { format: 'json', endDate: '2026-01-01T00:00:00.123Z' }],
    // A UTC time to the minute, with no seconds, as Zod 3 took it; the route is
    // handed it as it was sent.
    ['an export from a UTC time to the minute', ExportQuerySchema, 'query', { startDate: '2026-01-01T00:00Z' }, { format: 'json', startDate: '2026-01-01T00:00Z' }],
    ['an export to a UTC time to the minute', ExportQuerySchema, 'query', { endDate: '2026-01-31T23:59Z' }, { format: 'json', endDate: '2026-01-31T23:59Z' }],
    ['an alert summary since a UTC time to the minute', AlertSummaryQuerySchema, 'query', { since: '2026-01-01T08:30Z' }, { since: '2026-01-01T08:30Z' }],
    ['analysis figures since a UTC time to the minute', AnalysisStatsQuerySchema, 'query', { since: '2026-01-01T08:30Z' }, { since: '2026-01-01T08:30Z' }],
    ['a stream', CreateStreamSchema, 'body', { scenario: 'baby' }, { scenario: 'baby' }],
    ['a profile with settings of any shape', CreateProfileSchema, 'body',
      { name: 'Night', scenario: 'pet', settings: { volume: 1, quiet: { on: true }, tags: ['a'] } },
      { name: 'Night', scenario: 'pet', settings: { volume: 1, quiet: { on: true }, tags: ['a'] } }],
    ['a profile, with a key the schema does not name left out', CreateProfileSchema, 'body',
      { name: 'Night', scenario: 'pet', owner: 'someone-else' }, { name: 'Night', scenario: 'pet' }],
    ['an email recipient', UpdateUserProfileSchema, 'body', settings({ emailRecipient: 'dana@example.com' }), settings({ emailRecipient: 'dana@example.com' })],
    ['a reply-to address', UpdateUserProfileSchema, 'body', settings({ emailOverride: { replyTo: 'dana+alerts@example.co.uk' } }), settings({ emailOverride: { replyTo: 'dana+alerts@example.co.uk' } })],
    ['quiet days from Sunday to Saturday', UpdateUserProfileSchema, 'body', settings({ quietHoursDays: [0, 6] }), settings({ quietHoursDays: [0, 6] })],
    ['a time zone', UpdateUserProfileSchema, 'body', settings({ quietHoursTimeZone: 'Europe/Paris' }), settings({ quietHoursTimeZone: 'Europe/Paris' })],
    ['a cleared time zone', UpdateUserProfileSchema, 'body', settings({ quietHoursTimeZone: null }), settings({ quietHoursTimeZone: null })],
    ['a phone number for SMS', UpdateUserProfileSchema, 'body', settings({ smsNumber: '+15551234567' }), settings({ smsNumber: '+15551234567' })],
    ['a webhook', CreateWebhookSchema, 'body', webhook, webhook],
    // Zod 4 hands on the address the URL parser read: no spaces around it and
    // no tab or line break in it (zod's v4/core/schemas.js, $ZodURL).
    ['a webhook address sent with spaces and a line break around it, without them', CreateWebhookSchema, 'body', { ...webhook, url: `  ${webhook.url}\n` }, webhook],
    ['a push subscription', PushSubscriptionSchema, 'body', { subscription: push }, { subscription: push }],
    ['a Telegram chat', TelegramConfigSchema, 'body', { chatId: '12345' }, { chatId: '12345' }],
    ['a phone number', SmsConfigSchema, 'body', { phoneNumber: '+15551234567' }, { phoneNumber: '+15551234567' }],
    ['an id in the address', IdParamsSchema, 'params', { id: 'abc' }, { id: 'abc' }],
  ];

  it.each(accepted)('%s', (_name, schema, target, input, value) => {
    const result = check(schema, input, target);
    expect(result.body).toBeUndefined();
    expect(result.passed).toBe(true);
    expect(result.value).toEqual(value);
  });
});

describe('a request the schemas refuse', () => {
  const refused: Array<[string, Schema, Target, unknown, string, string?]> = [
    ['a page size that is not a number', PaginationSchema, 'query', { limit: 'many' }, 'limit'],
    ['a page size over 100', PaginationSchema, 'query', { limit: '101' }, 'limit'],
    ['a page size with a fraction', PaginationSchema, 'query', { limit: '1.5' }, 'limit'],
    ['a start below 0', PaginationSchema, 'query', { offset: '-1' }, 'offset'],
    ['a tier over 3', ListFlagsQuerySchema, 'query', { tier: '4' }, 'tier'],
    ['an export format it does not write', ExportQuerySchema, 'query', { format: 'xml' }, 'format'],
    ['an export from a day with no time', ExportQuerySchema, 'query', { startDate: '2026-01-01' }, 'startDate', 'Invalid ISO datetime'],
    ['an export from a time with an offset', ExportQuerySchema, 'query', { startDate: '2026-01-01T00:00:00+02:00' }, 'startDate'],
    ['an export from a time to the minute with an offset', ExportQuerySchema, 'query', { startDate: '2026-01-01T00:00+02:00' }, 'startDate'],
    ['an export from a time with no Z', ExportQuerySchema, 'query', { startDate: '2026-01-01T00:00' }, 'startDate'],
    ['an export from an hour alone', ExportQuerySchema, 'query', { startDate: '2026-01-01T00Z' }, 'startDate'],
    ['an export to words', ExportQuerySchema, 'query', { endDate: 'yesterday' }, 'endDate'],
    ['a stream with no scenario', CreateStreamSchema, 'body', {}, 'scenario'],
    ['a stream for a scenario it does not have', CreateStreamSchema, 'body', { scenario: 'dragon' }, 'scenario'],
    ['no body at all', CreateStreamSchema, 'body', undefined, 'root'],
    ['a profile whose settings are text', CreateProfileSchema, 'body', { name: 'Night', scenario: 'pet', settings: 'loud' }, 'settings'],
    ['a profile whose settings are a list', CreateProfileSchema, 'body', { name: 'Night', scenario: 'pet', settings: [1] }, 'settings'],
    ['a profile with no name', CreateProfileSchema, 'body', { name: '', scenario: 'pet' }, 'name'],
    ['an email recipient that is no address', UpdateUserProfileSchema, 'body', settings({ emailRecipient: 'not-an-email' }), 'notificationSettings.emailRecipient'],
    ['a reply-to that is no address', UpdateUserProfileSchema, 'body', settings({ emailOverride: { replyTo: 'dana@' } }), 'notificationSettings.emailOverride.replyTo'],
    ['an eighth day of the week', UpdateUserProfileSchema, 'body', settings({ quietHoursDays: [7] }), 'notificationSettings.quietHoursDays.0'],
    ['half a day of the week', UpdateUserProfileSchema, 'body', settings({ quietHoursDays: [1, 1.5] }), 'notificationSettings.quietHoursDays.1'],
    ['a time zone no clock keeps', UpdateUserProfileSchema, 'body', settings({ quietHoursTimeZone: 'Mars/Olympus' }), 'notificationSettings.quietHoursTimeZone', 'Expected an IANA time zone'],
    ['a phone number for SMS with no country code', UpdateUserProfileSchema, 'body', settings({ smsNumber: '5551234567' }), 'notificationSettings.smsNumber'],
    ['a volume over 1', UpdateUserProfileSchema, 'body', { preferences: { alertVolume: 1.5 } }, 'preferences.alertVolume'],
    ['a webhook whose address is no URL', CreateWebhookSchema, 'body', { ...webhook, url: 'not a url' }, 'url'],
    ['a webhook for no event', CreateWebhookSchema, 'body', { ...webhook, events: [] }, 'events'],
    ['a webhook for an event it does not send', CreateWebhookSchema, 'body', { ...webhook, events: ['alert.created', 'alert.lost'] }, 'events.1'],
    ['a webhook secret under 16 characters', CreateWebhookSchema, 'body', { ...webhook, secret: 'short' }, 'secret'],
    ['a push endpoint that is no URL', PushSubscriptionSchema, 'body', { subscription: { ...push, endpoint: 'fcm' } }, 'subscription.endpoint'],
    ['a push endpoint over 2048 characters', PushSubscriptionSchema, 'body', { subscription: { ...push, endpoint: `https://fcm.googleapis.com/${'a'.repeat(2048)}` } }, 'subscription.endpoint'],
    ['a push subscription with no keys', PushSubscriptionSchema, 'body', { subscription: { endpoint: push.endpoint } }, 'subscription.keys'],
    ['a Telegram chat in letters', TelegramConfigSchema, 'body', { chatId: 'abc' }, 'chatId', 'Chat ID must be numeric'],
    ['a phone number in letters', SmsConfigSchema, 'body', { phoneNumber: 'phone-number' }, 'phoneNumber', 'Invalid phone number'],
    ['an empty id in the address', IdParamsSchema, 'params', { id: '' }, 'id'],
  ];

  it.each(refused)('%s', (_name, schema, target, input, path, message) => {
    const result = check(schema, input, target);
    expect(result.passed).toBe(false);
    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Validation failed');
    expect(result.body.issues).toHaveLength(1);
    const [issue] = result.body.issues;
    expect(Object.keys(issue).sort()).toEqual(['code', 'message', 'path']);
    expect(issue.path).toBe(path);
    expect(issue.code).toEqual(expect.stringMatching(/^[a-z_]+$/));
    if (message) expect(issue.message).toBe(message);
    else expect(issue.message).toEqual(expect.stringMatching(/\S/));
    // The route is handed nothing changed.
    expect(result.value).toBe(input);
  });

  it('names every field that is wrong', () => {
    const result = check(CreateWebhookSchema, { name: '', url: 'not a url', events: ['alert.created'] });
    expect(result.status).toBe(400);
    expect(result.body.issues.map((issue: { path: string }) => issue.path).sort()).toEqual(['name', 'url']);
  });
});

describe('a request sent to the server', () => {
  it('is told which field is wrong, and nothing is saved', async () => {
    const p = await startPipeline();
    try {
      const before = await p.db.all('SELECT id FROM streams');
      const res = await p.api.post('/api/streams').set('x-session-token', p.owner.token).send({ scenario: 'dragon' });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        error: 'Validation failed',
        issues: [{ path: 'scenario', message: expect.stringMatching(/\S/), code: expect.stringMatching(/^[a-z_]+$/) }],
      });
      expect(await p.db.all('SELECT id FROM streams')).toHaveLength(before.length);
    } finally { await p.close(); }
  });

  it('is refused at sign-in when the email is no address', async () => {
    const p = await startPipeline();
    try {
      const res = await p.api.post('/api/auth/email/login').send({ email: 'not-an-email', password: 'a password' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(res.body.issues.map((issue: { path: string }) => issue.path)).toEqual(['email']);
    } finally { await p.close(); }
  });

  it('shows the account form for a well-formed link and refuses any other', async () => {
    const p = await startPipeline();
    try {
      const token = 'a1'.repeat(32);
      const form = await p.api.get(`/api/auth/email/verify?token=${token}`);
      expect(form.status).toBe(200);
      expect(form.text).toContain(`value="${token}"`);
      const refused = await p.api.get('/api/auth/email/verify?token=A1');
      expect(refused.status).toBe(400);
      expect(refused.text).toBe('Invalid account link.');
    } finally { await p.close(); }
  });
});
