import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRuleSuggestion, getGroupModerationPolicy, isAdminModerationEnabledForGroup } from '../src/group-rules.js';

test('extracts only explicitly labelled group rule suggestions', () => {
  assert.equal(extractRuleSuggestion('Suggest a rule: No advertising without admin approval.'), 'No advertising without admin approval.');
  assert.equal(extractRuleSuggestion('Group rule: Keep discussion respectful.'), 'Keep discussion respectful.');
});

test('does not infer official rules from ordinary chat', () => {
  assert.equal(extractRuleSuggestion('People should probably be nicer here.'), null);
  assert.equal(extractRuleSuggestion('I think this group is funny.'), null);
});


test('recognizes a ban on spam, referral and money-making links', () => {
  const policy = getGroupModerationPolicy([
    'No spam, referral or money-making links allowed. Post one and it will be deleted.'
  ]);
  assert.equal(policy.links, 'prohibited');
});

test('does not treat a prohibited-link sentence as permission to post links', () => {
  const policy = getGroupModerationPolicy(['No links are allowed in this group.']);
  assert.equal(policy.links, 'prohibited');
});

test('keeps an explicitly permitted link policy permissive', () => {
  const policy = getGroupModerationPolicy(['Links are allowed in this group.']);
  assert.equal(policy.links, 'allowed');
});

test('does not combine separate rules into a false link prohibition', () => {
  const policy = getGroupModerationPolicy(['No spam.', 'Links are allowed for event announcements.']);
  assert.equal(policy.links, 'allowed');
});

test('a betting-link restriction does not prohibit every link', () => {
  const policy = getGroupModerationPolicy(['No betting links allowed.']);
  assert.equal(policy.links, 'unspecified');
  assert.equal(policy.scamsBetting, 'prohibited');
});

test('admin testing override is restricted to exact allowlisted group IDs', () => {
  assert.equal(isAdminModerationEnabledForGroup('test@g.us', 'test@g.us, other@g.us'), true);
  assert.equal(isAdminModerationEnabledForGroup('real@g.us', 'test@g.us, other@g.us'), false);
  assert.equal(isAdminModerationEnabledForGroup('test@g.us.extra', 'test@g.us'), false);
  assert.equal(isAdminModerationEnabledForGroup('test@g.us', ''), false);
});

test('preserves existing bans on sharing or posting links', () => {
  assert.equal(getGroupModerationPolicy(['No sharing any links.']).links, 'prohibited');
  assert.equal(getGroupModerationPolicy(['No posting links.']).links, 'prohibited');
});
