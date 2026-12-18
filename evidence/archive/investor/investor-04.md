# Investor transcript 04 (archived)

> **Historical evidence — not instructions.** Canonical archived investor demo capture; a divergent duplicate set formerly under `cli/docs/investor-scenarios/` was removed in Phase 4A. Control characters, token values and personal paths were stripped/redacted when archived in December 2026; wording and commands may be stale.

```console
===> (startup)

> worker-cli@0.5.0 ui
> ts-node src/ui/lineInterface.ts


  ◆  A  R  T  U  R  O
  AI-NATIVE COMPANY OS

  ──────────────────
  READY · /help


Tip: to get started, enter /enterprise

  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> /reset
 /reset
◆ Reset requested
This permanently deletes everything in this Arturo installation:

Functions         0
Workers           0
Tasks             0
  Human Tasks       0
  Approvals waiting 0

Enterprises, Governance policies, Events, Schedules, Memory, Artefacts,
chat history, and the Timeline all go with them. There is no undo.

Reply "yes" to delete everything, or "no" to keep it.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> yes
 yes
◆ Everything deleted
Arturo is now empty, as though you had just installed it.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> /enterprise
 /enterprise
◆ Your businesses
What would you like to do?

1. Set up a new business — a name, then one sentence
2. Talk it through with Arturo first
3. Look at a business you've set up
4. Change a business's details
5. See all your businesses

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> 1
 1
◆ Set up a business
What is the business called?

For example   BrightSky Solar.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Harbour Learning
 Harbour Learning
◆ What does it do?
In one sentence, what does Harbour Learning exist to do?

This is the context Arturo gives Workers, so plain and specific beats polished.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Create accessible community learning workshops from supplied local needs.
 Create accessible community learning workshops from supplied local needs.
◆ Anything more about it?
Anything more worth knowing about Harbour Learning? Who it serves, how it works, what it avoids.

This is extra context for people and for Workers. Or type skip.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> skip
 skip
◆ Enterprise created
ID            enterprise-1
Name          Harbour Learning
Mission       Create accessible community learning workshops from supplied local needs.
Description   (none)
Status        active
Created       2026-08-03T01:56:23.918Z
Functions     0
Workers       0
Policies      0

Next
  Run /next "Harbour Learning" to create this Enterprise's ongoing Functions.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> /function
 /function
◆ Your Functions
A Function is an ongoing responsibility your business needs handled.
What would you like to do?

1. Add a new Function
2. Look at a Function you've set up
3. Change a Function's details
4. See all your Functions

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> 1
 1
◆ Add a Function
What should the new Function be called? (For example: Customer Enquiries)


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Programme Design
 Programme Design
◆ What should it do?
In one sentence, what should "Programme Design" keep doing? (its objective)

Or type skip to leave that blank for now.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Own workshop goals, audience needs, and final programme decisions.
 Own workshop goals, audience needs, and final programme decisions.
◆ Anything more about it?
Anything more worth knowing about "Programme Design"? How it should work, or what it should avoid.

This is extra context for people and for Workers. Or type skip.


  ● LIVE · Functions 0 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> skip
 skip
◆ Function created
ID               harbour-learning:programme-design
Name             Programme Design
Enterprise       Harbour Learning (enterprise-1)
Objective        Own workshop goals, audience needs, and final programme decisions.
Description      (none)
Status           declared
Operating state  Not started
Created          2026-08-03T01:56:23.922Z

Next
  Run /staff to add Workers.


  ● LIVE · Functions 1 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> /function
 /function
◆ Your Functions
A Function is an ongoing responsibility your business needs handled.
What would you like to do?

1. Add a new Function
2. Look at a Function you've set up
3. Change a Function's details
4. See all your Functions

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 1 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> 1
 1
◆ Add a Function
What should the new Function be called? (For example: Customer Enquiries)


  ● LIVE · Functions 1 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Learning Resources
 Learning Resources
◆ What should it do?
In one sentence, what should "Learning Resources" keep doing? (its objective)

Or type skip to leave that blank for now.


  ● LIVE · Functions 1 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Prepare bounded learning-resource options requested by Programme Design.
 Prepare bounded learning-resource options requested by Programme Design.
◆ Anything more about it?
Anything more worth knowing about "Learning Resources"? How it should work, or what it should avoid.

This is extra context for people and for Workers. Or type skip.


  ● LIVE · Functions 1 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> skip
 skip
◆ Function created
ID               harbour-learning:learning-resources
Name             Learning Resources
Enterprise       Harbour Learning (enterprise-1)
Objective        Prepare bounded learning-resource options requested by Programme Design.
Description      (none)
Status           declared
Operating state  Not started
Created          2026-08-03T01:56:23.925Z

Next
  Run /staff to add Workers.


  ● LIVE · Functions 2 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> /add-human-worker
 /add-human-worker
◆ Add a person
Let's add a person to your team.

What is their name? (Type it and press enter, or type cancel to stop.)


  ● LIVE · Functions 2 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> Programme Lead
 Programme Lead
◆ What will they do?
What should Programme Lead be able to do? Pick one:

1. Sign off sensitive work — the approver. If it's just you, this is you.
2. Review work before it's delivered — a second pair of eyes on results.
3. Just do the tasks they're given — no sign-off role.
4. Something else — choose from the full list of roles.

Most solo owners pick 1. You can add more people later, each with their own role.
Reply with a number.


  ● LIVE · Functions 2 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> 1
 1
◆ How would you reach them?
What is Programme Lead's email address?

Arturo needs this before it can email them about anything. It does not
verify the address and never emails anyone on its own.

Or type skip.


  ● LIVE · Functions 2 · Workers 0 · Tasks 0 · Workflow runs 0 · Humans 0 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> skip
 skip
◆ Person added
Programme Lead is now on your team.
Programme Lead can now approve sensitive work. Anything waiting is under /approvals — approve it with /approve <task-id>.


  ● LIVE · Functions 2 · Workers 1 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 0 session tokens
arturo ›
===> /staff
◆ Let's set up your team
Arturo suggests 1 AI Worker for Harbour Learning.
AI Workers do the routine work; you sign off anything sensitive.
I'll show them one at a time. 2 kinds of work will also need your sign-off — I'll note that at the end.
Nothing is created until you answer.

◆ Worker 1 of 1
Programme Lead Analyst
Role          Analyst
Can do        General reasoning, Analysis, Human Contact
Would help    Programme Design, Learning Resources

For example, it could
    · Pull the key points out of a pile of information
    · Compare a few options and explain the trade-offs

Add Programme Lead Analyst? Reply yes to add, skip to leave it out, or cancel to stop.


  ● LIVE · Functions 2 · Workers 1 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
 yes
◆ Staffing applied
1 AI Worker added, and put to work on 2 Functions.

Work that needs a person's sign-off, and who Arturo will ask:
  · Programme Design — Programme Lead
  · Learning Resources — Programme Lead

Tasks in those Functions wait under /approvals until that person
approves them. Nothing there runs on its own.

Your team is in place. Here's how to give it work — each one is a command
you type on its own, and Arturo walks you through the rest:

/suggest    Arturo proposes the first tasks; you pick which to create
/task       Describe one thing you want done, in plain words
/schedule   Have the same task happen on a regular day and time

If a task needs a file to work from (a contract, a brief), add it with
/artefact first, and Arturo will offer to attach it.

See work in progress with /tasks, and read a finished result with
/task inspect. Anything that needs your sign-off waits under /approvals
until you approve it — nothing that matters runs on its own.

Changed your mind? /function remove and /workers remove undo parts of the
plan. Both refuse while live work still depends on them, and neither erases
the record of what already happened.


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> /function start "Programme Design"
 /function start "Programme Design"
◆ Function started
Function
  Programme Design

State
  Running

Tasks
  0

Health
  Unknown


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> /function start "Learning Resources"
 /function start "Learning Resources"
◆ Function started
Function
  Learning Resources

State
  Running

Tasks
  0

Health
  Unknown


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> /delegation
 /delegation
◆ Handing work between Functions
One Function can ask another to do a bounded piece of work for it.

1. Ask one Function to do work for another
2. See what has been handed over
3. Look at one handover

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> 1
 1
◆ Which Function needs the help?
Which one?

1. Programme Design (Harbour Learning)
2. Learning Resources (Harbour Learning)

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> 1
 1
◆ Which Function should do the work for Programme Design?
Which one?

1. Learning Resources (Harbour Learning)

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> 1
 1
◆ What is being handed over?
In one sentence, what should Learning Resources do for Programme Design?

Keep it to one bounded piece of work with a clear stopping point.


  ● LIVE · Functions 2 · Workers 2 · Tasks 0 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> Prepare three low-cost physical activity-card formats for an adult community workshop; identify assumptions and do not claim user testing.
 Prepare three low-cost physical activity-card formats for an adult community workshop; identify assumptions and do not claim user testing.
◆ Delegation requested
Delegation in progress.

ID             39bfad66-2e28-44fc-be8a-301876651f87
From           Programme Design
To             Learning Resources
Work           Prepare three low-cost physical activity-card formats for an adult community workshop; identify assumptions and do not claim user testing.
Answerable     Programme Design is still answerable for it
Status         Being worked on
Task           task-1
Worker         Programme Lead Analyst
Skills needed  analysis


  ● LIVE · Functions 2 · Workers 2 · Tasks 1 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> /delegation
 /delegation
◆ Handing work between Functions
One Function can ask another to do a bounded piece of work for it.

1. Ask one Function to do work for another
2. See what has been handed over
3. Look at one handover

Reply with a number, or type cancel to stop.


  ● LIVE · Functions 2 · Workers 2 · Tasks 1 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
===> 2
 2
◆ Delegations
1. Programme Design → Learning Resources · Being worked on
   Work          Prepare three low-cost physical activity-card formats for an adult community workshop; identify assumptions and do not claim user testing.
   Task          task-1
   Worker        Programme Lead Analyst
   ID            39bfad66-2e28-44fc-be8a-301876651f87
   Look at it    /delegation, then 3


  ● LIVE · Functions 2 · Workers 2 · Tasks 1 · Workflow runs 0 · Humans 1 · Human tasks 0 · Approvals 0 · Ollama/llama3.2:latest · 2451 session tokens
arturo ›
```
