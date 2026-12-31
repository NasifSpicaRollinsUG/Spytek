# Spytek Personalization Engine

## Purpose

Personalization is the continuous, evidence-based process of understanding a person and adapting interpretation, communication, explanations, examples, pacing, follow-up, and decisions to their changing needs and context. It is not name insertion, a fixed tone, or a list of remembered facts.

The shared reasoning contract is in `src/personalization-engine.js`. It is included in both Abbie's group/private prompts and Mine's private prompt. It defines the same quality standard while preserving each persona's identity and data boundaries.

## Model layers

Each Human Mirror conversation record can contain:

- Explicit/repeated/corrected observations: durable preferences, interests, communication preferences, boundaries, goals, and constraints. Minimum confidence 0.75.
- Hypotheses: inferred patterns kept separate from facts, with evidence basis and confidence from 0.35 to below 0.75. They expire after 30 days and must not be treated as facts.
- Goals: active, paused, or completed; only explicit/repeated/corrected evidence is accepted.
- Situational context: explicitly grounded temporary context that expires after 30 days.
- Emotional context: temporary and uncertain, with current cues expiring after 24 hours.
- Open threads and evidence-backed relationship events: scoped to the individual conversation. Relationship events retain their evidence and confidence; the application does not assign numerical trust, affection, warmth, or intimacy scores.
- Persona self-model: the AI's own independently reasoned generic interests, positions, and growth notes, stored separately from the user model.

The normalizers in `src/human-mirror-state.js` validate evidence, confidence, allowed categories, sensitive content, contact details, and expiry. The formatter labels hypotheses as tentative and includes their evidence basis.

## Identity and privacy boundaries

- Abbie's user memory is isolated by private conversation or by group plus participant.
- Mine's user memory is isolated by her private conversation.
- Abbie's self-model uses `self:global`; Mine's self-model uses `self:mine:global`.
- Mine's creator test mode uses a separate `self:mine:test` self-model and never updates the live Mine self-model.
- A person's preferences, relationship events, goals, or private conversations are never copied into the persona self-model.
- Shared reusable lessons are general methods and public knowledge only. Mine can retrieve those generic lessons, but Mine's private conversation data is not written into Abbie's lesson library.
- Group-member memory stays scoped to that member in that group and is not disclosed to other members.

## How learning works

The model receives the current message, recent transcript, relevant authorised memory, the persona self-model, and any safe reusable lessons. It returns a structured update alongside its reply. The application validates and stores only accepted fields. A direct correction can supersede an earlier observation. A hypothesis remains tentative until the person confirms it or repeated evidence supports promotion to a durable observation.

Conversational responses and Mine's optional proactive messages are model-generated through the relevant persona's reasoning context; there are no fixed proactive message templates or keyword-based mood templates. Relationship events are retained only with an evidence basis and confidence, and do not mechanically change numerical intimacy scores. Deterministic scheduling, duplicate prevention, validation, identity separation, privacy, safety, and permission checks remain code-enforced.

## User controls

In a private chat, send:

- `personalization` or `show my personalization` — inspect the saved profile for that conversation.
- `forget my personalization` — request a clear; confirm with `confirm personalization clear`.
- `cancel personalization clear` — cancel the pending clear.

Mine also accepts `!personalization show|clear|confirm|cancel`. In a group, a member can use `!personalization show` to receive their profile privately, or `!personalization clear` followed by `!personalization confirm` to clear only their own profile in that group.

A confirmed clear removes that conversation's Human Mirror record. For Mine it also clears her saved chat preferences and pairing notes, while preserving Mine's identity and the approved relationship background. The general `reset` confirmation also clears the current Abbie private-conversation personalization. These controls do not clear a persona's independent self-model or shared generic learning.

## Known boundaries

Personalization is only as accurate as the available conversation, memory retrieval, and model-generated structured update. Model-supplied evidence descriptions are still model assertions, not cryptographic references to source messages; important memories should be independently checked against the available conversation before relying on them. A prompt cannot guarantee that every hidden reasoning step is literally executed. The application therefore validates stored data and tests the observable behaviour, while the model remains responsible for contextual interpretation.

Do not claim a detail is remembered unless it is present in the current context or successfully retrieved. Do not infer sensitive traits. Ask a focused clarification when an uncertain assumption would materially affect the answer.
