# Long and real-world test runs

For tests that run for hours or days, use real instruments, or cross the internet: the Log hub's lab run, Instrument
control's overnight runs, the serial monitor's soak. The general rules are in [guide.md](guide.md).

Such a run is expensive: it takes days, and often the owner's time in a lab. It should give an answer even when
something unrelated goes wrong. **The rule above all others: what we learn about the run is kept apart from the data
the run moves, and survives when the data does not.**

## Before the run

1. **Write the questions and the pass marks first,** in one table: question, measure, pass mark, where it is recorded.
   No recorded measure, no answer. (The Log hub asked "back within 10 s?", but the number its tab showed was the wait
   for the next line, up to a minute. The right number was in the records only by luck.)
2. **Measure the thing itself.** For a reconnect: when the drop was noticed, each attempt, when the link was open, when
   the first data was confirmed. Four times, not one duration.
3. **Dry run of about 15 minutes** from the written guide, on the real route or device, ending with the analysis:
   can every question be answered from what the dry run left?
4. **Try the faults that could end the run** (the table in guide.md), above all a full disk and a restart of each end.
5. **Write down the setup:** commit, versions of browser, Node and firmware, PC, power and update settings, times with
   their time zone, the difference between the clocks.
6. **Real instruments:** what may be sent and what never, agreed before connecting; reading only unless the owner says so.

## What the run records

Two stores, never sharing space:

| | Statistics | Data |
| --- | --- | --- |
| Holds | Totals, events, a line a minute, the verdict | What the tool moved or logged |
| Size | Fixed and small (16 MB is plenty), **claimed on disk before the start** | Its own limit |
| When full | Never: totals are kept for good, minute lines overwrite the oldest | A test overwrites its oldest part; real logs warn and stop cleanly |
| Copies | At both ends, when there are two | One |

- **Totals** are never overwritten: bytes checked, wrong, missing and double; drops, and how many came back in time;
  the longest; time not saving; restarts.
- **Events** get one line each, with the time. **The same failure again raises a count** on its line, with the first and
  last time. (26,204 identical failures filled the receiver's window and pushed out three days of history.)
- **Checked on arrival.** Generated data that can be made again from a seed needs no storage to be verified, and lets
  the sender make up any amount after an outage.
- **To a file, not only a window.** A terminal keeps a few thousand lines.
- **The PC too:** free disk space, load and sleep, once a minute. Many "tool" faults are the PC's.

## While it runs

- **It tells someone when it is not working,** by a way that does not depend on what broke. Silence must not look like
  success: a missing minute line is itself an alarm.
- **A check a day:** connected, growing, nothing wrong, disk space, what is new since yesterday. A scheduled job can do it.
- **Repeated failures slow down,** and only real progress (data confirmed as saved) resets the wait.
- **Nothing is changed in the middle.** Ideas go in the notes. If a change is unavoidable, it starts a new run.
- **Watching must not disturb.** Deleting old debug parts caused four of the five slow writes in one overnight run.

## Afterwards

1. Save the statistics from both ends before closing anything.
2. Answer the table of questions one by one: passed, failed, or **not answered**, with the reason.
3. Keep apart: faults of the tool, of the test, and of the surroundings. Hours lost to the surroundings are left out of
   the rates and stated.
4. Read stored data back from disk and compare; do not trust the running count alone.
5. Turn each surprise into a short test that causes it on purpose, so the next one is found in minutes.

## Run sheet to copy

```
Run:            <tool, number, dates>
Commit, setup:  <commit; browser, Node, firmware; PCs; power and update settings>
Clocks:         <time zone; difference between the ends>
May be sent:    <commands or data>          Never: <...>
Statistics in:  <file, claimed size>        Data in: <folder, limit>
Alarm by:       <how, to whom>              Daily check by: <who or what>

| Question | Measure | Pass mark | Recorded in | Result |
| --- | --- | --- | --- | --- |

Dry run:        <date, answered all questions: yes/no>
Faults tried:   <list>      Left out: <list and why>
Log of the run: <time: what happened, tool / test / surroundings>
```
