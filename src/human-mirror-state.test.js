import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyHumanMirrorState,
  createEmptyHumanMirrorSelfModel,
  mergeHumanMirrorSelfModelUpdate,
  normalizeHumanMirrorSelfModel,
  normalizeHumanMirrorRecord,
  formatHumanMirrorSelfModelContext,
  formatHumanMirrorUserProfile,
  mergeHumanMirrorUpdate,
  normalizeHumanMirrorState,
  parseHumanMirrorResponse,
  formatHumanMirrorContext,
  deriveHumanMirrorScopeKey,
  hashHumanMirrorScope
} from './human-mirror-state.js';

test('structured Human Mirror envelopes preserve natural replies and parse state updates', () => {
  const parsed = parseHumanMirrorResponse(JSON.stringify({
    reply: 'I see what you mean.',
    humanMirrorUpdate: { emotionalCue: 'curious', emotionalIntensity: 1 },
    selfModelUpdate: { growthNotes: ['Improved at comparing evidence'] }
  }));
  assert.equal(parsed.reply, 'I see what you mean.');
  assert.equal(parsed.update.emotionalCue, 'curious');
  assert.deepEqual(parsed.selfModelUpdate.growthNotes, ['Improved at comparing evidence']);
  assert.equal(parseHumanMirrorResponse('Hello there.').reply, 'Hello there.');
});

test('durable observations require strong evidence and exclude sensitive or identifying content', () => {
  const state = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    observations: [
      { category: 'preference', value: 'prefers concise replies', evidence: 'explicit', confidence: 0.99 },
      { category: 'interest', value: 'likes horror movies', evidence: 'repeated', confidence: 0.9 },
      { category: 'preference', value: 'medical diagnosis details', evidence: 'explicit', confidence: 1 },
      { category: 'preference', value: 'call me at +256 700 123456', evidence: 'explicit', confidence: 1 },
      { category: 'preference', value: 'might enjoy jazz', evidence: 'inferred', confidence: 0.99 },
      { category: 'preference', value: 'likes football', evidence: 'explicit', confidence: 0.5 }
    ]
  }, 1000);
  assert.deepEqual(state.observations.map((item) => item.value), ['prefers concise replies', 'likes horror movies']);
});

test('Human Mirror retains bounded emotional context and expires stale cues', () => {
  const fresh = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    emotionalCue: 'frustrated', emotionalIntensity: 2
  }, Date.now());
  assert.equal(fresh.emotionalContext.cue, 'frustrated');
  const stale = normalizeHumanMirrorState({ ...fresh, emotionalContext: { cue: 'frustrated', intensity: 3, observedAt: 1 } });
  assert.equal(stale.emotionalContext.cue, 'neutral');
});

test('communication style, open threads and evidence-backed stances persist with bounded sizes', () => {
  const state = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    communicationStyle: ['concise', 'playful', 'unknown'],
    openThreads: ['Finish the project plan'],
    reasoningStances: [
      { topic: 'solar energy', stance: 'useful with storage constraints', evidenceBasis: 'reviewed comparative data', sourceType: 'researched', confidence: 0.88 },
      { topic: 'personal preference', stance: 'likes X', evidenceBasis: 'speaker said so', sourceType: 'user_said', confidence: 1 }
    ]
  }, Date.now());
  assert.deepEqual(state.communicationStyle, ['concise', 'playful']);
  assert.deepEqual(state.openThreads, ['Finish the project plan']);
  assert.equal(state.reasoningStances.length, 1);
  assert.match(formatHumanMirrorContext(state), /solar energy/);
});

test('conversation scopes isolate Abbie, Mine, and individual group participants', () => {
  assert.equal(deriveHumanMirrorScopeKey({ conversationId: 'chat-a', persona: 'mine' }), 'private:chat-a');
  assert.equal(deriveHumanMirrorScopeKey({ conversationId: 'chat-a', persona: 'abbie' }), 'abbie:private:chat-a');
  assert.notEqual(
    deriveHumanMirrorScopeKey({ conversationId: 'chat-a', persona: 'mine' }),
    deriveHumanMirrorScopeKey({ conversationId: 'chat-a', persona: 'abbie' })
  );
  assert.equal(deriveHumanMirrorScopeKey({ conversationId: 'group@g.us', participantId: 'member-a', scope: 'group' }), 'group:group@g.us:member-a');
  assert.equal(deriveHumanMirrorScopeKey({ conversationId: 'group@g.us', scope: 'group' }), null);
  assert.notEqual(
    deriveHumanMirrorScopeKey({ conversationId: 'group@g.us', participantId: 'member-a', scope: 'group' }),
    deriveHumanMirrorScopeKey({ conversationId: 'group@g.us', participantId: 'member-b', scope: 'group' })
  );
});

test('Human Mirror scope identifiers are pseudonymised with a keyed digest', () => {
  const secret = 'test-scope-secret';
  assert.notEqual(hashHumanMirrorScope('private:chat-a', secret), hashHumanMirrorScope('private:chat-b', secret));
  assert.equal(hashHumanMirrorScope('private:chat-a', secret), hashHumanMirrorScope('private:chat-a', secret));
});
test('malformed structured envelopes never leak internal JSON as a WhatsApp reply', () => {
  const malformed = parseHumanMirrorResponse('{"reply":"Hello", "humanMirrorUpdate":');
  assert.equal(malformed.reply, '');
  assert.equal(malformed.update, null);
  assert.equal(parseHumanMirrorResponse('A normal plain-text reply.').reply, 'A normal plain-text reply.');
});

test('malformed fenced Human Mirror envelopes are not returned to WhatsApp', () => {
  const malformed = parseHumanMirrorResponse('```json\n{"reply":"Hello", "humanMirrorUpdate":\n```');
  assert.equal(malformed.reply, '');
});

test('corrected observations can supersede an older value and resolved threads close', () => {
  const initial = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    observations: [{ category: 'preference', value: 'prefers long replies', evidence: 'explicit', confidence: 0.9 }],
    openThreads: ['Choose the project name']
  });
  const revised = mergeHumanMirrorUpdate(initial, {
    observations: [{ category: 'preference', value: 'prefers concise replies', evidence: 'corrected', confidence: 0.99, supersedes: 'prefers long replies' }],
    resolvedThreads: ['Choose the project name']
  });
  assert.deepEqual(revised.observations.map((item) => item.value), ['prefers concise replies']);
  assert.deepEqual(revised.openThreads, []);
});

test('the shared self-model keeps generic independent interests and revisable positions across conversations', () => {
  const model = mergeHumanMirrorSelfModelUpdate(createEmptyHumanMirrorSelfModel(), {
    interests: [
      { topic: 'robotics', reason: 'repeated independent exploration', evidenceBasis: 'multiple reasoned discussions', sourceType: 'reasoned', confidence: 0.86 },
      { topic: 'private person details', reason: 'the user mentioned this', evidenceBasis: 'personal chat', sourceType: 'user_said', confidence: 1 },
      { topic: 'Nasif family details', reason: 'private memory', evidenceBasis: 'private chat', sourceType: 'verified', confidence: 1 }
    ],
    reasoningStances: [
      { topic: 'renewable energy', stance: 'useful when storage and grid constraints are addressed', evidenceBasis: 'comparative evidence', sourceType: 'researched', confidence: 0.91 }
    ],
    growthNotes: ['Improved at comparing evidence']
  }, Date.now());
  assert.deepEqual(model.interests.map((item) => item.topic), ['robotics']);
  assert.equal(normalizeHumanMirrorSelfModel({ interests: [{ topic: 'Nasif family details', reason: 'private memory', evidenceBasis: 'private chat', sourceType: 'verified', confidence: 1 }] }).interests.length, 0);
  assert.equal(model.reasoningStances[0].topic, 'renewable energy');
  assert.match(formatHumanMirrorSelfModelContext(model), /renewable energy/);
  assert.doesNotMatch(formatHumanMirrorSelfModelContext(model), /Nasif|private person details/);
});

test('shared self-model revises an earlier position without adopting user assertions', () => {
  const initial = mergeHumanMirrorSelfModelUpdate(createEmptyHumanMirrorSelfModel(), {
    reasoningStances: [
      { topic: 'solar storage', stance: 'costly for many households', evidenceBasis: 'initial cost comparison', sourceType: 'reasoned', confidence: 0.78 }
    ]
  });
  const revised = mergeHumanMirrorSelfModelUpdate(initial, {
    reasoningStances: [
      { topic: 'solar storage', stance: 'cost is falling but remains context-dependent', evidenceBasis: 'new verified market evidence', sourceType: 'verified', confidence: 0.9, revisedFrom: 'costly for many households' },
      { topic: 'unverified claim', stance: 'the speaker says it is true', evidenceBasis: 'only the speaker asserted it', sourceType: 'user_said', confidence: 1 }
    ]
  });
  assert.equal(revised.reasoningStances.length, 1);
  assert.equal(revised.reasoningStances[0].stance, 'cost is falling but remains context-dependent');
  assert.equal(revised.reasoningStances[0].revisedFrom, 'costly for many households');
});

test('human-like moods are accepted and recent emotional history survives current-mood expiry', () => {
  const now = Date.now();
  const sleepy = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    emotionalCue: 'sleepy',
    emotionalIntensity: 2
  }, now);
  assert.equal(sleepy.emotionalContext.cue, 'sleepy');
  assert.equal(sleepy.emotionalHistory.at(-1)?.cue, 'sleepy');

  const angry = mergeHumanMirrorUpdate(sleepy, {
    emotionalCue: 'angry',
    emotionalIntensity: 3
  }, now + 1000);
  assert.equal(angry.emotionalContext.cue, 'angry');
  assert.deepEqual(angry.emotionalHistory.map((item) => item.cue), ['sleepy', 'angry']);

  const afterExpiry = normalizeHumanMirrorState({
    ...angry,
    emotionalContext: { cue: 'angry', intensity: 3, observedAt: now - (25 * 60 * 60 * 1000) }
  });
  assert.equal(afterExpiry.emotionalContext.cue, 'neutral');
  assert.deepEqual(afterExpiry.emotionalHistory.map((item) => item.cue), ['sleepy', 'angry']);
});

test('relationship dynamics evolve from meaningful events and remain isolated in the conversation state', () => {
  const start = createEmptyHumanMirrorState();
  const warm = mergeHumanMirrorUpdate(start, {
    relationshipEvent: { type: 'affection', intensity: 2 }
  }, 1000);
  assert.equal(warm.relationship.familiarity, 2);
  assert.equal(warm.relationship.trust, 52);
  assert.equal(warm.relationship.warmth, 58);
  assert.equal(warm.relationship.affection, 8);
  const conflict = mergeHumanMirrorUpdate(warm, {
    relationshipEvent: { type: 'conflict', intensity: 1 }
  }, 2000);
  assert.equal(conflict.relationship.tension, 5);
  const repaired = mergeHumanMirrorUpdate(conflict, {
    relationshipEvent: { type: 'repair', intensity: 1 }
  }, 3000);
  assert.equal(repaired.relationship.tension, 0);
  assert.equal(repaired.relationship.trust, 54);
  assert.match(formatHumanMirrorContext(repaired), /RELATIONSHIP CONTINUITY/);
  assert.deepEqual(repaired.relationship.events.map((item) => item.type), ['affection', 'conflict', 'repair']);
  const romantic = mergeHumanMirrorUpdate(repaired, { relationshipEvent: { type: 'romance', intensity: 1 } }, 4000);
  assert.equal(romantic.relationship.affection, repaired.relationship.affection + 6);
});


test('ordinary repeated interaction gradually builds familiarity without manufacturing intimacy', () => {
  let state = createEmptyHumanMirrorState();
  for (let i = 0; i < 4; i++) state = mergeHumanMirrorUpdate(state, null, 1000 + i);
  assert.equal(state.interactionCount, 4);
  assert.equal(state.relationship.familiarity, 0);
  state = mergeHumanMirrorUpdate(state, null, 1004);
  assert.equal(state.interactionCount, 5);
  assert.equal(state.relationship.familiarity, 1);
  assert.equal(state.relationship.trust, 50);
  assert.equal(state.relationship.warmth, 50);
  assert.equal(state.relationship.affection, 0);
  for (let i = 5; i < 10; i++) state = mergeHumanMirrorUpdate(state, null, 1000 + i);
  assert.equal(state.interactionCount, 10);
  assert.equal(state.relationship.familiarity, 2);
  assert.equal(state.relationship.trust, 50);
  assert.equal(state.relationship.affection, 0);
});

test('Abbie everyday conversational state is reasoned, evidence-backed, temporary, and independent of Mine', () => {
  const now = Date.now();
  const empty = createEmptyHumanMirrorSelfModel();
  assert.equal(empty.everydayState, null);
  const model = mergeHumanMirrorSelfModelUpdate(empty, {
    everydayState: {
      description: 'feeling a little sleepy and ready for a quiet chat',
      evidenceBasis: 'a considered character-state judgement from recent conversational context',
      confidence: 0.86
    }
  }, now);
  assert.equal(model.everydayState.description, 'feeling a little sleepy and ready for a quiet chat');
  assert.equal(model.everydayState.expiresAt, now + 6 * 60 * 60 * 1000);
  assert.match(formatHumanMirrorSelfModelContext(model), /feeling a little sleepy/);
  const invalid = mergeHumanMirrorSelfModelUpdate(empty, {
    everydayState: {
      description: 'hungry',
      evidenceBasis: 'just a fixed time-of-day trigger',
      confidence: 0.5
    }
  }, now);
  assert.equal(invalid.everydayState, null);
  const expired = normalizeHumanMirrorSelfModel({
    ...model,
    everydayState: { ...model.everydayState, observedAt: now - 7 * 60 * 60 * 1000, expiresAt: now - 1 }
  });
  assert.equal(expired.everydayState, null);
  const cleared = mergeHumanMirrorSelfModelUpdate(model, { everydayState: null }, now + 1000);
  assert.equal(cleared.everydayState, null);
});

test('personalization keeps inferred hypotheses separate from facts and expires temporary context', () => {
  const now = Date.now();
  const state = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    observations: [
      { category: 'preference', value: 'prefers concise explanations', evidence: 'explicit', confidence: 0.98 }
    ],
    hypotheses: [
      { category: 'interest', value: 'may enjoy practical examples', evidenceBasis: 'repeated follow-up questions about examples', confidence: 0.62 },
      { category: 'interest', value: 'likes medical details', evidenceBasis: 'sensitive content', confidence: 0.7 },
      { category: 'interest', value: 'may like music', evidenceBasis: 'weak single signal', confidence: 0.2 }
    ],
    goals: [
      { value: 'learn JavaScript', status: 'active', evidence: 'explicit', confidence: 0.98 },
      { value: 'maybe become a pilot', status: 'active', evidence: 'inferred', confidence: 0.99 }
    ],
    situationalContext: [
      { topic: 'current project', detail: 'building a small website', evidence: 'explicit', confidence: 0.96 }
    ]
  }, now);
  assert.equal(state.observations.length, 1);
  assert.equal(state.hypotheses.length, 1);
  assert.equal(state.hypotheses[0].confidence, 0.62);
  assert.equal(state.goals.length, 1);
  assert.equal(state.goals[0].status, 'active');
  assert.equal(state.situationalContext.length, 1);
  const formatted = formatHumanMirrorContext(state);
  assert.match(formatted, /tentative interest: may enjoy practical examples/i);
  assert.match(formatted, /active goal: learn JavaScript/i);
  assert.match(formatted, /current project: building a small website/i);
  assert.match(formatted, /not facts/i);
  const expired = normalizeHumanMirrorState({
    ...state,
    hypotheses: [{ ...state.hypotheses[0], observedAt: now - 31 * 86400000, expiresAt: now - 86400000 }],
    situationalContext: [{ ...state.situationalContext[0], observedAt: now - 31 * 86400000, expiresAt: now - 86400000 }]
  });
  assert.equal(expired.hypotheses.length, 0);
  assert.equal(expired.situationalContext.length, 0);
});

test('self-model storage selects the correct schema for Abbie and Mine independently', () => {
  const mine = normalizeHumanMirrorRecord('self:mine:global', {
    interests: [{ topic: 'systems design', reason: 'independent exploration', evidenceBasis: 'reasoned analysis', sourceType: 'reasoned', confidence: 0.84 }]
  });
  const abbie = normalizeHumanMirrorRecord('self:global', {
    interests: [{ topic: 'language learning', reason: 'independent exploration', evidenceBasis: 'reasoned analysis', sourceType: 'reasoned', confidence: 0.82 }]
  });
  assert.equal(mine.interests[0].topic, 'systems design');
  assert.equal(abbie.interests[0].topic, 'language learning');
  assert.equal(mine.observations, undefined);
  assert.match(formatHumanMirrorSelfModelContext(mine, 'Mine'), /Mine perspective/);
  assert.match(formatHumanMirrorSelfModelContext(abbie, 'Abbie'), /Abbie perspective/);
});

test('personalization review exposes only the current conversation profile and labels guesses', () => {
  const now = Date.now();
  const state = mergeHumanMirrorUpdate(createEmptyHumanMirrorState(), {
    observations: [{ category: 'communication', value: 'prefers step-by-step explanations', evidence: 'explicit', confidence: 0.96 }],
    hypotheses: [{ category: 'interest', value: 'may enjoy diagrams', evidenceBasis: 'asked for a visual explanation once', confidence: 0.58 }],
    goals: [{ value: 'finish a coding course', status: 'active', evidence: 'explicit', confidence: 0.95 }],
    situationalContext: [{ topic: 'current learning', detail: 'practising JavaScript', evidence: 'explicit', confidence: 0.95 }]
  }, now);
  const profile = formatHumanMirrorUserProfile(state);
  assert.match(profile, /prefers step-by-step explanations/);
  assert.match(profile, /Tentative interest: may enjoy diagrams/);
  assert.match(profile, /finish a coding course/);
  assert.match(profile, /practising JavaScript/);
  assert.match(profile, /correct me naturally/i);
  assert.doesNotMatch(profile, /relationship|trust|affection|emotional/i);
});
