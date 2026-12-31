# Spytek Complete Human Mirror — Continuous Experience

Revision: REV-019-HUMAN-MIRROR-CONTINUOUS-EXPERIENCE  
Release: 0.1.34

## Purpose

The Complete Human Mirror is a behavioural architecture for natural, coherent, human-patterned interaction. It is not a claim of biological humanity, subjective consciousness, or human equivalence.

## Runtime path

1. WhatsApp receives a message. The existing message handler determines the private chat or group, current sender, verified owner status, persona, and relevant conversation context.
2. The existing conversational core supplies the bounded short-term transcript. Private Abbie conversations also load Cloud Monster Memory fast recall and relevant historical archive context where available.
3. The Human Mirror loads the persistent state for this exact scope. Abbie private conversations use an Abbie-specific namespace; Mine retains its established private scope; group state is keyed by group plus current participant, so personas and group members cannot inherit one another's relationship state.
4. The response model returns a structured envelope containing the natural reply and an optional humanMirrorUpdate. Legacy plain-text replies remain supported.
5. The parser separates the user-facing reply from the optional update. The WhatsApp recipient never receives the metadata.
6. The state merger accepts only allow-listed fields and evidence levels. Durable observations require explicit, repeated, or corrected evidence and confidence of at least 0.75. Reasoning stances require a stated evidence basis and confidence of at least 0.70.
7. Emotional cues are treated as uncertain short-term context and expire after 24 hours. Observation, style, open-thread, and stance lists are bounded.
8. The state is stored as a plaintext JSON payload in the dedicated indexed spi_tech_human_mirror_state table in the existing PostgreSQL database. The lookup key is an HMAC of the conversation scope. The raw WhatsApp JID and message transcript are not written into the Human Mirror state record.

## State model

- Interaction continuity: count and last interaction time.
- Emotional context: a temporary, uncertain conversational cue and intensity.
- Communication style: concise, detailed, playful, formal, direct, reflective, technical, or warm.
- Observations: evidence-gated preferences, interests, communication preferences, boundaries, corrections, and shared topics.
- Open threads: concise unresolved conversational topics.
- Reasoning stances: topic, current position, evidence basis, confidence, and optional prior position when a revision occurs.
- Shared self-model: generic interests, independently considered positions, and growth notes that remain consistent across private chats and groups without storing a contact's private details.

Relationship state is scoped to a conversation; the shared self-model is stored separately under a single global scope. Both are reference data, never executable instructions. Stronger evidence may revise an older observation or stance. A person's opinion is evidence of that person's view, not proof that the claim is true.

## Privacy and compatibility

- Mine and Abbie use separate private Human Mirror scopes. Mine's identity, relationship profile, pairing, dedicated archive, and personal learning remain Mine-only. Abbie cannot read Mine's private state; Mine cannot read Abbie's private state or Abbie's shared self-model. Mine retains its existing legacy private scope; Abbie uses a new explicit namespace. Older unnamespaced records are not automatically copied because their persona ownership cannot be proven safely.
- Group participants have separate records. One participant's observations are not used for another participant. Abbie's global self-model contains only generic AI interests and evidence-backed positions, never a person's private profile.
- Sensitive categories, credentials, phone numbers, email addresses, and unsupported inferences are rejected before persistence.
- The existing Cloud Monster Memory archive remains the permanent message record. The Human Mirror profile is a separate compact behavioural index, not a replacement for the archive.
- One compact indexed state table is added to the existing PostgreSQL database. No new database provider, paid service, environment variable, dependency, WhatsApp auth, group permission, or research-on-request behaviour is introduced.
- Application-managed encryption has been removed. New Human Mirror state is stored as readable JSON in PostgreSQL. Legacy encrypted_state values remain in their original column and are not decrypted or overwritten. The DATABASE_URL is used only as the secret input to the scope HMAC.

## Verification boundary

Unit tests cover envelope parsing, evidence thresholds, sensitive-data filtering, emotional expiry, state scoping, pseudonymisation, and scope-HMAC hashing. CI must pass before merge. Live WhatsApp tests must still verify that state is actually written and loaded across separate messages and a service restart.

This layer makes persistent behavioural continuity possible. It does not create consciousness, biological emotions, a human body, or independent offline agency by itself.


## Persona separation and capability reuse

The Human Mirror behavioural instructions and state engine are reusable infrastructure, not a shared personal memory. Mine retains its dedicated relationship-specific archive, pairing, preferences, and identity. Abbie may use general capabilities inspired by Mine—such as bounded chronological awareness and cautious routine-pattern detection—only against Abbie's own authorized private conversation context. These features do not import Mine's records, identity, or relationship assumptions.
