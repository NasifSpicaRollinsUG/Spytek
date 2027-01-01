import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHistoricalArchiveFallback, classifyHistoricalArchiveRequest, shouldSearchCloudArchive } from './archive-lookup-policy.js';

test('historical references trigger archive lookup', () => {
  for (const text of ['Do you remember what I told you?', 'What did we discuss yesterday?', 'You said something earlier', 'Where did we leave off?']) assert.equal(shouldSearchCloudArchive(text), true, text);
});

test('ordinary conversation does not trigger archive lookup', () => {
  for (const text of ['Hello Abbie', 'How are you?', 'Write a birthday message', 'Explain photosynthesis']) assert.equal(shouldSearchCloudArchive(text), false, text);
});

test('earliest/first-message requests search the complete archive, not only today', () => {
  const first = classifyHistoricalArchiveRequest('What was my very first message to you?', Date.UTC(2026, 11, 12), 'Africa/Kampala');
  assert.equal(first.order, 'oldest');
  assert.equal(first.direction, 'incoming');
  assert.equal(first.from, null);
  assert.equal(first.to, null);
  const colloquial = classifyHistoricalArchiveRequest('What was my most earlier message?', Date.UTC(2026, 11, 12), 'Africa/Kampala');
  assert.equal(colloquial.order, 'oldest');
  assert.equal(colloquial.direction, 'incoming');
  assert.equal(colloquial.from, null);
});

test('newest and incoming-message questions are classified correctly', () => {
  const latest = classifyHistoricalArchiveRequest('What was the latest message I sent?', Date.UTC(2026, 11, 12), 'Africa/Kampala');
  assert.equal(latest.order, 'newest');
  assert.equal(latest.direction, 'incoming');
  const received = classifyHistoricalArchiveRequest('What was the first message you sent me?', Date.UTC(2026, 11, 12), 'Africa/Kampala');
  assert.equal(received.order, 'oldest');
  assert.equal(received.direction, 'outgoing');
});

test('explicit yesterday requests retain a Kampala-local date range', () => {
  const request = classifyHistoricalArchiveRequest('What did we discuss yesterday?', Date.UTC(2026, 11, 12, 12), 'Africa/Kampala');
  assert.equal(request.mode, 'relevance');
  assert.equal(request.order, 'relevance');
  assert.equal(request.query, 'What did we discuss yesterday?');
  assert.ok(request.from);
  assert.ok(request.to);
  assert.ok(new Date(request.to) > new Date(request.from));
  const ownYesterday = classifyHistoricalArchiveRequest('What did I say yesterday?', Date.UTC(2026, 11, 12, 12), 'Africa/Kampala');
  assert.equal(ownYesterday.direction, 'incoming');
  const botYesterday = classifyHistoricalArchiveRequest('What did you say yesterday?', Date.UTC(2026, 11, 12, 12), 'Africa/Kampala');
  assert.equal(botYesterday.direction, 'outgoing');
  const lastWeek = classifyHistoricalArchiveRequest('What did we discuss last week?', Date.UTC(2026, 11, 12, 12), 'Africa/Kampala');
  assert.equal(lastWeek.mode, 'relevance');
  assert.ok(lastWeek.from);
  assert.ok(lastWeek.to);
});

test('specific personal-history questions are classified for archive search', () => {
  const request = classifyHistoricalArchiveRequest('What did I tell you my favorite wrestler?', Date.UTC(2027, 0, 1), 'Africa/Kampala');
  assert.equal(request.mode, 'relevance');
  assert.equal(request.query, 'What did I tell you my favorite wrestler?');
});

test('historical fallback can answer a favourite-wrestler question from adjacent archived turns', () => {
  const archive = [
    '[1 Jan 2027, 20:28:00; direction: outgoing; original ISO: 2027-01-01T17:28:00.000Z] Spi_tech: Who is your favorite wrestler?',
    '[1 Jan 2027, 20:29:00; direction: incoming; original ISO: 2027-01-01T17:29:00.000Z] Nasif: Seth Rollins',
    '[1 Jan 2027, 20:30:00; direction: outgoing; original ISO: 2027-01-01T17:30:00.000Z] Spi_tech: He is elite in the ring.'
  ].join('\n');
  assert.equal(
    buildHistoricalArchiveFallback('What did I tell you my favorite wrestler?', archive),
    'You told me Seth Rollins is your favourite wrestler.'
  );
});

test('historical fallback refuses to invent an answer when the archive has no question-answer pair', () => {
  const archive = '[1 Jan 2027, 20:28:00] Spi_tech: That is an interesting topic.';
  assert.equal(buildHistoricalArchiveFallback('What did I tell you my favorite wrestler?', archive), null);
});

test('historical fallback does not turn a negative answer into a favourite', () => {
  const archive = [
    '[1 Jan 2027; direction: outgoing] Spi_tech: Who is your favorite wrestler?',
    '[1 Jan 2027; direction: incoming] Nasif: I do not have a favourite wrestler.'
  ].join('\\n');
  assert.equal(buildHistoricalArchiveFallback('What did I tell you my favorite wrestler?', archive), null);
});
