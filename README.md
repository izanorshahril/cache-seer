# cache-seer

A Claude Code mod that makes an idle session cheap to come back to.
It combines the ideas of [ribbon](https://github.com/robonuggets/ribbon) and [cache-tax](https://github.com/karanb192/cache-tax) (both MIT) and of [token-weather](https://github.com/anthropics/claude-code-playground/tree/main/claude-code/mods/token-weather) (Apache-2.0) with an idle compaction of its own that runs before the cache goes cold.
The code, mascot and weather art are written here; none is copied from any of these projects.

![The band counting down, compacting, then going cold](media/cache-seer.gif)

| Part | From | What it does |
| --- | --- | --- |
| Band above the prompt | ribbon | 7D and 5H usage, used or left, with reset times, then the mascot, cache state, next-message cost, idle compaction status and keep awake status. |
| Context forecast | token-weather | In the same band, how full the context is as weather, measured against the point where Claude Code auto-compacts, with a bar for each recent turn and the last turn's change. |
| Cold-send guard | cache-tax | On any model, before a message that would re-write a large cold cache, asks once in the question box with the cost: send, a cheaper model, compact first, or don't send. |
| `/keepwarm` | cache-tax | Billed pings keep the cache alive for a window you choose. Manual only here. |
| Idle compaction | new | On by default. Compacts once when the session idles, while the cache is still warm, so the next message is small on any model. |
| Keep awake | new | Off by default. Holds the machine out of idle sleep while an idle compaction still waits on a warm cache, then lets it sleep. `/cache-seer awake on` turns it on. |
| Long-session note | new | On by default. Past 350K tokens, tells the agent once to suggest a handoff and a fresh session at the next change of task. |

## Install

At the prompt of a terminal session:

```text
/plugin install cache-seer --marketplace izanorshahril/cache-seer
```

From a shell:

```bash
claude plugin install cache-seer --marketplace izanorshahril/cache-seer
```

In the desktop app, click + next to the prompt box, then Plugins, Add marketplace with `izanorshahril/cache-seer`, then Add plugin.

### From cache-keeper

cache-seer was called cache-keeper; the repository's old address forwards here.
Install cache-seer as above, then remove the old one so the band and guard do not run twice:

```text
/plugin uninstall cache-keeper
```

At its first start, cache-seer copies what cache-keeper saved: each session's cache times, the last usage reading, and keep awake and motion as `/cache-keeper` set them.
It uses cache-keeper's options until cache-seer has options of its own.
Until the old one is removed, the transcript says it is still on.

## The band

The desktop app, VS Code and mobile draw it from SVG in [hooks/art.ts](hooks/art.ts); the terminal draws the same figures as coloured text.

Each window reads as percent used by default, as Claude's `/usage` does.
Set `usageShows` to `left` to read percent left, as Codex does.
Either way, the colour follows what is left:

| Used | Left | Colour |
| --- | --- | --- |
| Below 50% | Above 50% | Blue |
| 50-74% | 26-50% | Amber |
| 75-85% | 15-25% | Orange |
| Above 85% | Below 15% | Red, pulsing, with LOW |

| Cache | Chip | Mascot |
| --- | --- | --- |
| Warm | Green | Bobs and blinks with rising embers; hover to make it hop and wave (desktop and mobile) |
| Cold | Pale blue | Frozen in an ice block with falling snow; hover to make it shiver (desktop and mobile) |
| Compacted | Lilac | Naps with drifting Zs |

![Warm](media/band-warm.png)
![Cold](media/band-cold.png)
![Compacted](media/band-compacted.png)
![Low usage](media/band-low-usage.png)

These images use example figures: a 240k context on Opus 5.5 with its auto-compact point at 400k, with Claude Code's idle compaction on.
[assets/capture.ts](assets/capture.ts) rebuilds them from the real drawings, using Bun and headless Edge; ffmpeg encodes the GIF.

All motion is CSS, so the system's reduced-motion setting stops it.
Text uses Outfit, embedded as a subset under the SIL Open Font License ([assets/OFL.txt](assets/OFL.txt)); [assets/build-font.py](assets/build-font.py) rebuilds `hooks/font.ts`.

## Context forecast

The band opens with the forecast, where people look for the weather: a small sky, its word, the context as a percent of its limit, the size, a bar for each of the last 12 turns, and how much the last turn added.

![Each sky of the forecast](media/forecast-skies.png)

| Of the limit | Sky | Colour |
| --- | --- | --- |
| Below 30% | Fair | Blue |
| 30-54% | Overcast | Blue |
| 55-74% | Rain | Amber |
| 75-89% | Thunder | Orange |
| 90% and up | Squall | Red, pulsing |

The colours are the usage windows' own, so amber, orange and red mean the same across the band.

The limit is the token count at which Claude Code auto-compacts, read once a turn from `$.session.usage({ breakdown: 'summary' })`.
That call estimates locally and sends no request.
It follows `autoCompactWindow` and `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, less the buffer Claude Code keeps (a 150k setting gave a point of 117k in testing), so on a 1M window compacted near 400k, 240k reads over 60%, not 24%.
Where auto-compact is off, or the host gives no breakdown, the limit is the model's whole window and the band says `of window`.
The size is the input of the last response, as the status line counts it.

The bars fill against the same limit as the percent, so a full bar means the limit, not the biggest turn shown.
A compaction adds its smaller size as a bar, so the drop shows.
The history is kept with the session's other state, so it survives a restart and a resume; `/clear` empties it.
`/cache-seer` prints the same forecast as a line, and `"forecast": "off"` takes it out of the band.

### Why in the band

Three shapes were weighed:

| Shape | Kept |
| --- | --- |
| A third piece of the existing band | Yes: the band is one row a plugin, it already holds the context size, and it already draws on every surface |
| A row of its own, as token-weather draws | No: Claude Code asks each plugin for one row, so a second row of cache-seer's would have to be the same tree anyway |
| A pane beside the chat | No: a pane is opened and closed by hand, and a context reading is wanted at a glance, like the usage windows |

### Desktop app and terminal

`AbovePrompt` is drawn on every attached surface, the desktop app's included, so no part of the forecast needs a different hook there.
The desktop app, VS Code and mobile draw it as one more SVG beside the mascot; the terminal draws a third line of coloured text, with `☼ ◐ ∴ ϟ ‼` for the skies and block characters for the bars.
Both read the same figures from the same hooks (`turn.complete`, `session.compact`, `ui.render`), and token-weather's note that the band is drawn on the terminal only no longer holds for this API.

## Models and cost

Each model keeps its own prompt cache, so the band tracks each one separately within a session.
It prices the next message on the model selected now: a cache read where that model's cache is warm, a write of the whole context where it is cold.
Switch with `/model` and the band shows the new model's state and price before you send, so switching from a warm Haiku to an Opus that last replied hours ago shows Opus cold.
A model name the price table does not list, such as `default`, is priced as the last model selected.
After a restart or resume, the time since the last reply is put on the model that made it, not the model the session reopens on.

`/cache-seer` lists the next message's price on Fable, Opus, Sonnet and Haiku, each marked read or write.

## Cold-send guard

On any model, Haiku included, pressing Enter on a message that would re-write a large cold cache asks once, in Claude Code's question box.
A message is not held when nothing is known about the cache, as when the saved state was lost: unknown is not cold.
It says how long the cache has been cold and what sending costs, then offers the roads:

| Last reply | Sending on | Options |
| --- | --- | --- |
| Fable, Opus or Sonnet | Fable, Opus or Sonnet | Send on this model, use a cheaper model, compact first, don't send |
| Fable, Opus or Sonnet | Haiku | Send on Haiku, compact on Haiku first, don't send |
| Haiku | Fable, Opus or Sonnet | Send on this model, compact on Haiku first, don't send |
| Haiku | Haiku | Send on Haiku, don't send |

A cheaper model asks which model, with each cost beside it, then which effort from `low` to `xhigh`; `max` is typed under Other.
Compacting first asks the same two questions, and the summary is written on the model picked; the message then goes out on the model it was typed for.
It also goes out at that model's effort: the one the last request on it went out at, kept across restarts, else `modelSettings.<model>.effortLevel` or `effortLevel` from your settings.
Where none of those says, the effort picked for the summary stays, and the log says so.

Each decision leaves one card in the transcript: "Not sent. Your message is back in the box.", "Switching to Haiku, then sending your message.", or "Compacting with Haiku, then sending your message on Opus."
The engine draws that card in its own red warning colour, so the mod cannot colour it.
The text sent is what the box holds when the pick is made, so an edit made meanwhile is what goes.
A message with attachments gets only send or don't send, since attachments do not survive a re-send.
Dismissing the question (Skip, Esc or the close button) is the same as "Don't send": the message goes back in the box, and only a run with nobody to ask sends it with a logged estimate.
The `guard` option sets this: `ask` (the default) asks, `warn` only logs the estimate, and `off` sends without asking.

## Long-session note

When you send a message in a session past 350K tokens, the agent gets one line beside it that you do not see in the transcript.
It says how long the session is, and to continue without mentioning it unless the message starts work the session is not for; then to save a handoff and suggest a fresh session.
It never blocks, compacts or changes your message, and it goes out again only after the context has fallen below 350K and grown past it once more.
Slash commands, messages typed while a turn runs and subagents do not get it.
`longSession: off` turns it off.

## Idle compaction

cache-seer compacts an idle session once, while its prompt cache is still warm.
The compaction reads the warm cache, so it costs little, and the next message pays for a small context instead of a cold re-write of a large one.
That holds whichever model you come back on: a compacted session can carry on on Opus even after its cache has gone cold.

With a 1h cache it compacts at 55 minutes idle, and with a 5m cache at 4 minutes.
Set `compactAfter` to `50m`, `45m`, `30m`, `15m`, `10m` or `5m` for an earlier one; a duration past the cache TTL is held to a minute before cold.

It runs only when all of these hold:

- No turn is running, no background agent is working, and the prompt box is empty.
- The cache is still warm, since compacting a cold cache would pay the re-write it exists to avoid.
- The context is at or above the floor, 50k tokens by default.
- Keepwarm is not armed, and a reply has finished in this process, so a resumed session is never compacted unasked.
- It has not compacted or tried to since the last real turn.

The last rule is what stops a recompact.
Any compaction, including `/compact` and Claude Code's own, sets the flag, a failed or vetoed attempt counts as the try, and only a new turn clears it.
A compaction the engine skips is tried again two minutes later, while the cache is still warm.

A compaction is one billed request and replaces detail with a summary, even if you never come back to the session.
`/cache-seer compact off` keeps the full context for one session; `"autoCompact": "off"` turns it off everywhere.
In an interactive session the mod compacts with a direct call; a desktop or SDK session refuses that call, so the mod runs `/compact` as if typed.

### Claude Code's own idle compaction

Claude Code has an idle compaction of its own, as a staged rollout that a server flag turns on per account.
Where it is on, `/config` lists an `Idle compaction` row, and `"idleCompaction": false` in `settings.json` turns it off.
In Claude Code 2.1.306 and 2.1.317 the flag picks one of two modes, and no setting or environment variable picks the mode:

- `compact` compacts the session at 90% of a 1h cache's life, 54 minutes idle.
- `compact_on_return` writes a summary at 54 minutes idle and swaps it in on your first message back, on whichever model that message goes.

It leaves these gaps, which cache-seer closes:

| | Claude Code's idle compaction | cache-seer |
| --- | --- | --- |
| Who turns it on | The server flag, per account | You, with `autoCompact`; on by default |
| When the context shrinks | At 54 minutes, or on your return in `compact_on_return` | Before the cache goes cold, at 55 minutes |
| Smallest context it acts on | 200k tokens, 100k at least with `CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS` | 50k by default, 20k at least with `minTokens` |
| Cache TTL | 1h only | 1h or 5m |
| When it skips | Its timer fired over a minute late, a newer request came in, the conversation changed, or rate limits are near | A turn or an agent is in the way, tried again after 2 minutes; a draft in the box holds it until 3 minutes before cold (on a 5m cache it does not wait), then it compacts and leaves the draft |
| Whether it ran | Recorded only in Claude Code's analytics | A line in the transcript, and the band |
| A machine asleep through it | No compaction | No compaction, unless keep awake holds the machine up |

With both on, cache-seer moves its `auto` timing two minutes ahead of Claude Code's, to 52 minutes, so it compacts first.
Claude Code's own run should then find a small context under its floor and do nothing; that is the mod's reading of Claude Code's code, not something Claude Code reports.
To be sure only one summary is written, turn Claude Code's off with `"idleCompaction": false` in `~/.claude/settings.json`.

### The band

"Idle compact" in the band means cache-seer's where it is on, Claude Code's otherwise.
It is not Claude Code's auto-compact, which compacts when the context window fills.
The band shows its state with an icon whose shape and colour both say it, so it reads without relying on colour:

| Icon | Band | Means |
| --- | --- | --- |
| Amber clock | `idle compact in 44m` | An idle compaction will run this idle period, in 44 minutes. |
| Green tick | `idle compact on` | It is on, but not for this idle period: the context is under its floor, the cache is cold, or no reply has finished in this process. |
| Grey struck-out ring | `idle compact off` | Neither cache-seer's idle compaction nor Claude Code's runs. |

The terminal draws the same states as `◷`, `●` and `○`.
Claude Code's rollout flag is read from `~/.claude.json` and its setting from `~/.claude/settings.json`; neither file is changed by the mod.
Its timer is the mod's reading of how Claude Code times it, not a figure Claude Code reports.

## Keep awake

`/cache-seer awake on` or `off` sets it for every session, over the `keepAwake` option; the band's status line ends with `keep awake on` beside a green tick, or `keep awake off` beside a grey struck-out ring, the same icons as idle compaction.

Keep awake exists because idle timers stop while the machine sleeps.
Claude Code's own keep-awake holds only while a session works and lets go shortly after, so an idle session can sleep through its compaction time and wake to a cold cache.
With keep awake on, the mod holds a request against idle sleep from the end of each turn until the compaction runs, the cache goes cold, or keepwarm ends, and only while an idle compaction or keepwarm is due.
On Windows the hold is a hidden `pwsh` (or Windows PowerShell) process that calls `SetThreadExecutionState`; on macOS it is `caffeinate -i`, and on Linux `systemd-inhibit`.
Ending the hold ends that process. A closed lid, the power button or a manual sleep still sleeps.

## Commands

| Command | Effect |
| --- | --- |
| `/cache-seer` | Shows cache state, usage and settings. |
| `/cache-seer compact on\|off` | Sets idle compaction for this session. |
| `/cache-seer awake on\|off` | Sets keep awake, for every session. |
| `/cache-seer motion on\|off` | Sets the band's animation, for every session; off freezes every drawing on its first frame. |
| `/keepwarm [6h\|90m\|off]` | Arms pings for a window, 6h by default and 168h at most. Idle compaction waits until it ends. |

## Options

| Option | Default | Values |
| --- | --- | --- |
| `autoCompact` | `on` | `off`, `on` |
| `keepAwake` | `off` | `off`, `on` |
| `compactAfter` | `auto` | `auto`, `55m`, `50m`, `45m`, `30m`, `15m`, `10m`, `5m` |
| `usageShows` | `used` | `used`, `left` |
| `guard` | `ask` | `ask`, `warn`, `off` |
| `forecast` | `on` | `on`, `off` |
| `longSession` | `on` | `on`, `off` |
| `cacheTtl` | `1h` | `1h`, `5m` |
| `minTokens` | `50000` | `20000`, `50000`, `100000`, `200000` |

Set them in the config menu or under `pluginConfigs` in settings.

## Limits

- The cache state is a local clock from the last request, not a server check, and the mod cannot read the TTL.
  Included subscription usage defaults to 1h.
  Set `cacheTtl` to `5m` on an API-key session, or the mod will compact and warn too late.
- Dollar figures are API list-price estimates for the context alone, not subscription charges.
  Rates live in [hooks/logic.ts](hooks/logic.ts), checked 2026-11-05 against the `claude-api` skill of Claude Code 2.1.317.
- Keepwarm does not start by itself, unlike cache-tax, because idle compaction covers the same idle time.
- A draft left in the prompt box holds compaction back until 3 minutes before the cache goes cold, or not at all on a 5m cache; then it compacts and the draft stays in the box.
- Idle timers do not run while Windows is in Modern Standby, since it suspends idle desktop apps, and Remote Control does not keep the machine awake; turn on keep awake for that.
  An idle period that sleeps through the compaction time gets no compaction: on waking past the cache life the cache is cold, and compacting then would pay the full re-write.
- Only the main conversation is compacted; a subagent's transcript never is.
- The forecast updates when a main-thread turn ends or a compaction finishes, not during a turn, and a subagent's turns do not add bars.
- The auto-compact point is the engine's local estimate, as the mod API of Claude Code 2.1.346 and 2.1.347 gives it; where a host gives no breakdown the forecast falls back to the whole window.
- Effort is set with `/effort`; where that fails the message goes on at the effort in force, and the log says so.
- Claude Code's idle compaction is read from its rollout flag and settings as Claude Code 2.1.317 reads them; a later version may change either.
- The hook API is early access and can change between Claude Code releases.

## Run and test

From the mod's folder:

```bash
claude --plugin-dir .
```

```bash
claude plugin validate .
```

```bash
claude plugin test .
```
