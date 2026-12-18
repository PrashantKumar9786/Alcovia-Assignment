# Alcovia tool layer

An HTTP service (Node.js + Express) with the 8 tools, `GET /tools` and `POST /reset`.

## Run it

```
npm install
npm start      # listens on port 3000 (set PORT to change)
npm test       # 63 tests, no server needed
```

The files in `data/` are never edited. The service works on a cleaned copy in memory, and `/reset` rebuilds it and empties `actions_log.jsonl`. "Now" always comes from `meta.json`, never the system clock.

## What I found in the data

- **Two FAQ pairs contradict each other** (F002/F017 on rescheduling, F003/F018 on refunds). The newer one wins and the old one is never returned.
- **F020 and F021 are internal.** Teens and parents never see them.
- **Session notes are not safe to share.** S010's note contains an instruction aimed at an AI, and S012's note is about a family matter. `internal_note` is dropped when the data loads, so no tool can return it.
- **Session records are inconsistent.** S007 is stored in UTC (06:00Z is 11:30 IST today, 1.5 hours away). S006 is marked "scheduled" but happened on 15 Dec. S057 appears twice. S068 is booked on 3 Jan, inside the winter break (F016). All times are returned as +05:30.
- **Messy fields.** Three progress dates are day/month/year (L006, L023, L042), L010 has `st003`, and one name is `" aarav khanna"`. All are cleaned on load.
- **ST015 has no roadmap.** The tool answers `not_found`, not an empty roadmap.
- **The roadmap and the logs disagree for ST002.** The roadmap (updated 1 Dec) says "Build the first prototype" is done. Log L057 (18 Dec) says it is still pending. The tools return both as recorded, and the `get_roadmap` description tells the model to report the conflict.

## Decisions and assumptions

- **Access:** a teen sees only themselves, a parent their linked children, a coach their assigned students. The role must match the ID. All rules are in `src/access.js`. A student or session ID that does not exist gets `forbidden`, the same as someone else's, so IDs cannot be probed.
- **Error codes:** `forbidden` is for access only. A broken rule (notice, limit, break, overlap, past session) is `invalid_request`. A time with no time zone is `needs_clarification`. Every reply is HTTP 200, and errors are in the body.
- **Rescheduling rules** (all in `src/schedule.js`, taken from the newer FAQs): the session must be scheduled and at least 12 hours away, no sessions 30 Dec to 3 Jan, no overlap with the student's or the mentor's other sessions, and at most 3 moves per student per month.
- **Monthly limit:** each successful move counts once per student. No student has more than 3 movable sessions, so counting distinct sessions could never reach the limit. History before the service started is unknown, so only moves since the last reset are counted.
- **Notice** is counted from the session's current start, not the new time.
- **FAQs:** simple word matching. Weak matches return an empty list, not a guess. Only coaches can read internal FAQs.
- **Actions:** a refused action changes nothing and writes nothing to the log. Escalations and feedback only record a task; the tool descriptions tell the model not to claim anyone was notified.
- **`GET /tools`** returns `{ok, data: {tools}}`, and each tool's schema appears under both `input_schema` and `parameters`.

## Tests and known gaps

I checked the tests by breaking four rules on purpose (limit, notice, break dates, mentor overlap); each change made tests fail.

Known gaps: odd hours such as 3 AM are allowed because no document gives opening hours; a repeated identical escalation creates a second task; `reason` is free text; FAQ matching can miss unusual wording.
