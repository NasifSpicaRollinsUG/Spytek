const pages = {
  start: `SPI_TECH COMMAND GUIDE
Use !guide to see the complete command directory, or !guide <topic> for a focused section:\n!guide groups — everyday group commands.\n!guide moderation — rule decisions and enforcement.\n!guide owner — owner-only controls.\n!guide learning — Abbie teaching and profile.\n!guide vault — private vault.\n!guide phone — paired Android commands.

WHERE TO SEND COMMANDS
• Group commands: send them inside the WhatsApp group.
• Owner commands: send them in the verified owner's private chat with Spi_tech.
• Admin-labelled commands require group-admin status. Removal actions also require Spi_tech to be a group admin.
• Replace examples in angle brackets with real names, numbers or IDs. Do not type the angle brackets.

QUICK COMMANDS
!help — group command list.
!menu — owner command directory (owner private chat).
!groups — list joined groups (owner private chat).
!group <group name> — open that group's settings and rule menu.
!guide — this guide.
!guide all — send every guide section.`,
  groups: `GROUP CHAT COMMANDS
!help — show group commands.
!about — explain Spi_tech.
!ask <question> — ask Abbie a question.
!wake — wake group replies (any member).
!sleep — silence ordinary group replies (top active non-admin participant).
!suggest-rule <text> — propose a rule to the owner; it is not active until approved.
!warnings @member — view a member's warning count.
!warn @member [reason] — issue a warning (admin).
!kick @member — remove once (admin; bot must be admin).
!ban @member — bot-managed ban and removal attempt (admin; bot must be admin).
!unban @member — lift bot-managed ban (admin).
!tone adaptive|funny|calm|direct — change group tone (admin).
!clearstyle — clear learned group vocabulary (admin).
!members [all] — member directory; all includes former members (admin).
!activity [7d|30d|90d|365d] — participation totals.
!leaderboard [period] — participation ranking (admin).
!summary [7d|30d] — group summary.
!remember <fact> — save group note (admin).
!memories — list saved notes.
!forget <note-id> — remove a note (admin).
!forget all confirm — clear all notes (admin; destructive).
!decision add <decision> — record a decision (admin).
!decisions — list decisions.
!event add YYYY-MM-DD HH:mm | title | details — add event (admin; Kampala time).
!events — list upcoming events.
!event cancel <id> — cancel event (admin).
!report [YYYY-MM] — monthly report (admin).
!protection — view burst signals (admin).
!protection review <signal-id> — mark reviewed (admin).

Example: !ask What time does the meeting start?`,
  moderation: `GROUP RULES & MODERATION
The verified owner manages official rules in their private chat:
!groups
!group <exact group name>
!group <name> rules
!group <name> rule add <rule text>
!group <name> rule remove <rule-id>
!group <name> pending
!group <name> approve <suggestion-id>
!group <name> reject <suggestion-id>
!group <name> import-rules
Then send the full rulebook in the next message (up to 5,000 characters). !cancel stops a pending import.

Other group controls:
!group <name> status
!group <name> on
!group <name> off
!group <name> tone adaptive|funny|calm|direct
!group <name> warnings <international phone number>
!group <name> warn <number> [reason]
!group <name> kick <number>
!group <name> ban <number>
!group <name> unban <number>
!group <name> reset confirm (destructive: clears that group's stored data).

DECISION RULE
1. Admins are exempt from automatic text moderation by default.
2. Commands and incoming media are skipped by the automatic text-rule path.
3. Approved rules are read for that group, one rule at a time.
4. The message is checked against supported categories such as links, spam, insults, scams/betting links and prohibited arguments.
5. First ordinary violation: reminder only.
6. Next violation: warning 1/3 and the violating message is deleted. Later violations progress through 2/3 and 3/3.
7. The next violation after three warnings causes a 24-hour removal.
8. After return, three more warnings can lead to a permanent bot-managed ban.

Insults have two reminder occurrences before formal warnings. Actual deletion/removal requires Spi_tech to have the relevant WhatsApp group permissions. Automated pattern matching is not perfect; admins should review ambiguous cases.`,
  owner: `OWNER PRIVATE-CHAT COMMANDS
!menu / !commands / !help — owner menu.
!status — global status and AI mode.
!start / !stop — enable/pause all chats.
!start private / !stop private — private chats only.
!start <group name> / !stop <group name> — set one group.
!features — feature overview.
!autostatus on|off|status|preview|now|history — automatic WhatsApp Status publishing, current audience sync and publishing history.
!ai status — show current AI route.
!ai auto — Groq → Gemini → OpenRouter → Cloudflare fallback.
!ai groq — force Groq only.
!ai gemini — force Gemini only.
!ai cloudflare — force Cloudflare Workers AI only for testing.
!signature status|on|off — response signatures (Groq .., Gemini ..., Cloudflare ....).
!groups — list groups.
!group <name> — per-group controls.
!groupinfo <name> — group details.
!memory <name> — group memory summary.
!learned <name> — learned group vocabulary.
!resetgroup <name> confirm — reset group data (destructive).

NEWS & CHECK-INS
!news status|on|off|now
!news alerts on|off
!checkins status|on|off

OTHER
!sg mode status|on|off — isolated Mine test mode.
!mine pairing — view Mine's saved girlfriend pairing answers and preferences (owner only; read-only).
reset — request private conversation-memory reset; confirmation is required.
!cancel — cancel pending rulebook import.`,
  learning: `ABBIE LEARNING & PERSONALITY
!teach <paste lesson> — save a teaching lesson.
!teach list — list lesson IDs.
!teach show <id> — read a lesson.
!teach remove <id> — remove a lesson.
!teach clear confirm — clear all lessons (destructive).
!abbie-profile show — inspect Abbie's profile.
!abbie-profile set <field> <value> — update a supported dotted field.
Example: !abbie-profile set preferences.favouriteColour lavender
!abbie-profile reset confirm — restore profile defaults (removes overrides).

GROUP LEARNING
!tone adaptive|funny|calm|direct — set group tone (admin).
!clearstyle — clear learned vocabulary (admin).
!memory <group name> and !learned <group name> — owner inspection commands.

Teaching lessons may influence relevant replies. Only save material you intend Abbie to use. Never paste credentials or private secrets.`,
  vault: `PRIVATE VAULT COMMANDS
Use only in the verified owner's private chat.
Compartments: nursery, secondary, primary.
!vault help — full vault-specific instructions.
!vault add <vault> <label> | <matching phrases separated by ;> | <answer>
Example:
!vault add nursery favourite food | what food do I like; favourite meal | Matooke
!vault list nursery — list labels, not answers.
!vault remove nursery <label> — remove a record.
!vault key create nursery — create a password.
!vault key revoke nursery — revoke access.

A vault password verifies one matching question and expires if unused after five minutes. It does not create a permanent session. Do not store passwords, PINs, OTPs, banking credentials or recovery secrets. Custom passwords typed in WhatsApp can remain in chat history; delete the setup message after use.`,
  phone: `PAIRED ANDROID PHONE COMMANDS
!pair-device <8-digit code> — confirm pairing from Abbie Companion.
!phone help — show available actions.
!phone ring|find|stop — ring/find or stop phone alert.
!phone lock|unlock — request screen lock action.
!phone volume up|volume down|mute|unmute
!phone settings|music|wifi|bluetooth|mobile data|camera
!phone flashlight on|flashlight off
!phone call <contact>
!phone app <name>
!phone timer <duration>
!phone alarm <time>
!phone-status or !battery — battery and connection status.

Requirements: phone paired and online, Abbie Companion running, and relevant Android permissions granted. A command is not proof the phone completed the action; check the returned device status.

NATURAL-LANGUAGE FEATURES
Chat normally, mention/reply to Abbie, ask for a voice note explicitly, or request image generation/editing in plain language when that capability is configured and available.`
};

export function getCommandGuide(topic = 'all', prefix = '!') {
  const key = String(topic || 'start').toLowerCase();
  const sections = key === 'all' ? Object.keys(pages) : [key];
  if (sections.some((name) => !pages[name])) {
    return [`Unknown guide topic. Use: ${prefix}guide, ${prefix}guide groups, moderation, owner, learning, vault, phone, or all.`];
  }
  return sections.map((name) => pages[name].replaceAll('!', prefix));
}
