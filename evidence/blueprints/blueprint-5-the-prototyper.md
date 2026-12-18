# Blueprint 5 — The Prototyper

> **Historical evidence — not instructions.** Public blueprint evidence captured against the real CLI with a local model; plan `cli/scenario_harness/plans/blueprint-5-*.plan` (see [blueprints index](./README.md)). Control characters, token values and personal paths were stripped/redacted when archived in December 2026; wording and commands may be stale.

```console
  ◆  A  R  T  U  R  O
  THE OPERATING SYSTEM FOR AI-NATIVE COMPANIES

  ────────────────────────────────────────────────
  READY · /overview to begin · /help for commands

arturo › /enterprise
◆ Please select an option:
1. Set up a new business
2. Talk it through with Arturo first
3. Look at a business you've set up
4. Change a business's details
5. See all your businesses

Reply with a number, or ESC to go back.

arturo › 1
◆ Name:

arturo › Peartree Packaging
◆ Mission:

arturo › Design protective packaging that survives real handling.
◆ Description:

arturo › 
◆ Enterprise created
ID            enterprise-1
Name          Peartree Packaging
Mission       Design protective packaging that survives real handling.
Description   (none)
Status        active
Created       17 August 2026

Run /next "Peartree Packaging" to create this Enterprise's ongoing Functions, or /function to add one yourself.

arturo › /function
◆ Please select an option:
1. Add a new Function
2. Start one running
3. Look at a Function you've set up
4. Change a Function's details
5. See all your Functions
6. Go back

Reply with a number, or ESC to go back.

arturo › 1
◆ Name (eg 'Accounts', 'Product marketing'):

arturo › Insert Design
◆ Objective:

arturo › Design cardboard inserts that hold a product still in its box, and revise them against how they perform in physical drop tests.
◆ Description:

arturo › 
◆ Function created
To inspect enter /function inspect "Insert Design"

Run /staff to add Workers.

arturo › /staff
◆ Arturo suggests one AI Worker for Peartree Packaging.

◆ Worker one of one
Insert Design Analyst
Role          Analyst
Can do        General reasoning, Analysis, Human Contact
Would help    Insert Design

Add Insert Design Analyst? Reply yes to add, no to skip, or ESC to stop.

arturo › yes
◆ Staffing applied
One AI Worker added, and put to work on Insert Design.

Before this business can do that work, Insert Design still needs a person who can approve, or its work will block with nobody able to approve it.

Add that person with /add-human-worker — it can be you. Once they're on
the team, work waiting for sign-off shows under /approvals.

Insert Design only does the work you ask for directly. You can change this by entering:

/event
and choosing "Announce it automatically whenever work finishes"

◆ What to do next:
/suggest    Arturo proposes the first tasks; you pick which to create
/task       Describe one thing you want done, in plain words
/schedule   Have the same task happen on a regular day and time

arturo › /refine-worker
◆ Refine a Worker
Which one?

1. Insert Design Analyst

Reply with a number, or ESC to go back.

arturo › 1
◆ How should Insert Design Analyst specialise?
Type your instructions, or ESC to go back.

For example   You are a softball coach who specialises in coaching softball for girls under 15. You have many years of experience and have played at top levels.

arturo › You are an expert packaging engineer specialising in folded corrugated inserts for glassware. You state your board grade and flute assumptions explicitly, you specify fold patterns and wall thicknesse
arturo › You are an expert packaging engineer specialising in folded corrugated inserts for glassware. You state your board grade and flute assumptions explicitly, you specify fold patterns and wall thicknesses , and you revise a design from observed drop-test failures rather than from theory.
◆ Worker refined
Worker refined  Insert Design Analyst

Specialisation
You are an expert packaging engineer specialising in folded corrugated inserts for glassware. You state your board grade and flute assumptions explicitly, you specify fold patterns and wall thicknesses, and you revise a design from observed drop-test failures rather than from theory.

arturo › /add-human-worker
◆ Name (eg Warehouse Lead):

arturo › Packaging Technician
◆ Responsibilities:
1. Sign off sensitive work. If it's just you, this is you.
2. Review work before it's delivered.
3. Just do the tasks they're given.
4. Something else — choose from the full list of roles.

Reply with a number, or ESC to go back.

Most solo owners pick 1. You can add more people later, each with their own role.

arturo › 1
◆ Email address:

arturo › 
◆ Human worker added
Packaging Technician is now on your team.
Packaging Technician can now approve sensitive work. Anything waiting is under /approvals — approve it with /approve <task-id>.

arturo › /task
◆ Please select an option:
1. Create a task
2. Look at one task in full
3. See all your tasks

Reply with a number, or ESC to go back.

arturo › 1
◆ Description:

arturo › Design a folded cardboard insert to hold one 300ml glass jar centred in a 120mm cube box. Give the fold pattern, the wall thicknesses, and where the jar is supported. State what the design assumes abo
arturo › Design a folded cardboard insert to hold one 300ml glass jar centred in a 120mm cube box. Give the fold pattern, the wall thicknesses, and where the jar is supported. State what the design assumes abou t the board.
◆ Does this task need anything else?
1. No, it has everything it needs
2. Search the public web first

Reply with a number, or ESC to go back.

arturo › 1
◆ Task created
Task queued        task-1
Selected Function  Insert Design
Selected worker    Insert Design Analyst

arturo › /tasks
◆ Tasks
1. Design a folded cardboard insert to hold one 300ml glass jar centred in a 120mm cube box. Give the fold pattern, the wall thicknesses, and where the jar is supp...
   ID              task-1
   Status          Completed
   Worker          Insert Design Analyst
   Result preview  I'll be happy to assist you in designing a folded cardboard insert for holding a 300ml glass jar centered in a 120mm cube box. Design Objectives: 1. Hold the 300ml glass jar securely within the 120mm cube box. 2. Absorb impact and re...

arturo › /create-human-task
◆ Description:

arturo › Cut and fold the insert to the design, put a filled jar in it, and drop the sealed box from one metre onto each face. Record what failed and how.
◆ Is there finished work they should act on?
1. No
2. Design a folded cardboard insert to hold one 300ml glass jar centre... — task-1

Reply with a number, or ESC to go back.

arturo › 2
◆ Worker:
1. Packaging Technician
2. Leave it unassigned for now

Reply with a number, or ESC to go back.

arturo › 1
◆ Human task created
Human task created      human-task-1
Open                    http://127.0.0.1:8788/human-tasks/human-task-1?token=<redacted>

Human task              human-task-1
Status                  open
Title                   Cut and fold the insert to the design, put a filled jar in it, and ...
Owner                   Packaging Technician
Instructions
Cut and fold the insert to the design, put a filled jar in it, and drop the sealed box from one metre onto each face. Record what failed and how.
Commands:
/complete-human-task human-task-1 "<notes>"
/block-task human-task-1 "<reason>"
/revise-task human-task-1 "<revision instructions>"
Work to act on (from task-1, written by an AI Worker and not checked by anyone):
I'll be happy to assist you in designing a folded cardboard insert for holding a 300ml glass jar centered in a 120mm cube box.

Design Objectives

1. Hold the 300ml glass jar securely within the 120mm cube box.
2. Absorb impact and reduce stress on the jar during physical handling.
3. Minimize movement of the jar within the insert.

Assumptions

–  The cardboard board will be folded to create a strong and rigid structure.
–  The flute (the corrugated texture) will provide additional stiffness and strength to the design.
–  The wall thicknesses will be optimized for balance between rigidity and weight reduction.

Design

The insert will consist of four foldable flaps, two at each side of the box, with a central support strip connecting them. This configuration allows for maximum stability while minimizing material usage.

1. Fold Pattern: The flaps will be folded in a zigzag pattern (also known as a "chevron" or "V-fold"), which provides excellent stiffness and helps to distribute stress evenly.
2. Wall Thicknesses:
–  Bottom and top walls: 3mm thick
–  Side walls: 5mm thick
–  Support strip: 4mm thick
3. Support System: The central support strip will be designed with a slight taper to provide additional stability for the jar.
4. Jar Support: The 300ml glass jar will be supported by two small protrusions, one at each side of the insert, which will prevent it from shifting or toppling.

Board Grade and Corrugation

For this design, I assume a medium-grade corrugated cardboard board with a flute pitch of approximately 38.1mm (a typical value for general-purpose packaging). This will provide sufficient stiffness and strength while maintaining reasonable weight and cost considerations.

Please note that these assumptions may need to be adjusted based on further testing or simulation results from physical drop tests. I recommend revising the design based on observed performance and stability during these tests.

Next Steps

To refine this design, we can conduct physical drop tests using the 120mm cube box with the proposed insert. This will help identify any weaknesses or areas for improvement in the design. Based on the results of these tests, we can iterate on the design to optimize its performance and stability.

Let me know if you have any further questions or if there's anything else I can assist you with.

arturo › /complete-human-task
◆ What was done for "Cut and fold the insert to the design, put a filled jar in it, and ..."?

arturo › Built to the pattern in 2mm B-flute. Survived four faces. On the fifth drop, corner first, the two side walls splayed outward and the jar contacted the box corner and chipped. The base flaps also unfo
arturo › Built to the pattern in 2mm B-flute. Survived four faces. On the fifth drop, corner first, the two side walls splayed outward and the jar contacted the box corner and chipped. The base flaps also unfol ded on impact — nothing holds them closed once the box is dropped.
◆ Human task completed
Human task completed  human-task-1
Completed by          Packaging Technician

arturo › /human-tasks
◆ human-task-1 · completed
Instructions    Cut and fold the insert to the design, put a filled jar in it, and drop the sealed box from one metre onto each face. Record what failed and how.
Work to act on  task-1
Completed by    Packaging Technician

arturo › /task
◆ Please select an option:
1. Create a task
2. Look at one task in full
3. See all your tasks

Reply with a number, or ESC to go back.

arturo › 1
◆ Description:

arturo › Revise the cardboard insert design. In a one metre corner-first drop in 2mm B-flute, the side walls splayed outward and the jar chipped against the box corner, and the base flaps unfolded because noth
arturo › Revise the cardboard insert design. In a one metre corner-first drop in 2mm B-flute, the side walls splayed outward and the jar chipped against the box corner, and the base flaps unfolded because nothi ng holds them closed. Change the design to address both failures and say what each change is for.
◆ Does this task need anything else?
1. No, it has everything it needs
2. Continue from work that's already finished
3. Search the public web first

Reply with a number, or ESC to go back.

arturo › 1
◆ Task created
Task queued        task-2
Selected Function  Insert Design
Selected worker    Insert Design Analyst

arturo › /tasks
◆ Tasks
1. Design a folded cardboard insert to hold one 300ml glass jar centred in a 120mm cube box. Give the fold pattern, the wall thicknesses, and where the jar is supp...
   ID              task-1
   Status          Completed
   Worker          Insert Design Analyst
   Result preview  I'll be happy to assist you in designing a folded cardboard insert for holding a 300ml glass jar centered in a 120mm cube box. Design Objectives: 1. Hold the 300ml glass jar securely within the 120mm cube box. 2. Absorb impact and re...

2. Revise the cardboard insert design. In a one metre corner-first drop in 2mm B-flute, the side walls splayed outward and the jar chipped against the box corner, ...
   ID              task-2
   Status          Completed
   Worker          Insert Design Analyst
   Result preview  Revised Cardboard Insert Design Based on the observed drop-test failure in a one-meter corner-first drop in 2mm B-flute, I recommend revising the cardboard insert design to address two primary issues: preventing side wall splaying an...

arturo › /human-tasks
◆ human-task-1 · completed
Instructions    Cut and fold the insert to the design, put a filled jar in it, and drop the sealed box from one metre onto each face. Record what failed and how.
Work to act on  task-1
Completed by    Packaging Technician

arturo › /task
◆ Please select an option:
1. Create a task
2. Look at one task in full
3. See all your tasks

Reply with a number, or ESC to go back.

arturo › 2
◆ Which task?
Which one?

1. Design a folded cardboard insert to hold one 300ml glass jar… — completed
2. Revise the cardboard insert design. In a one metre corner-fi… — completed

Reply with a number, or ESC to go back.

arturo › 2
◆ Task details
Worker        Insert Design Analyst
ID            task-2
Status        Completed
  (Finished.)
Task          2 / 2
Instruction   Revise the cardboard insert design. In a one metre corner-first drop in 2mm B-flute, the side walls splayed outward and the jar chipped against the box corner, and the base flaps unfolded because nothing holds them closed. Change the design to address both failures and say what each change is for.

Revised Cardboard Insert Design

Based on the observed drop-test failure in a one-meter corner-first drop in 2mm B-flute, I recommend revising the cardboard insert design to address two primary issues: preventing side wall splaying and securing base flaps.

Issue 1: Side Wall Splaying

To prevent the side walls from splaying outward during the drop test, we need to introduce additional reinforcement. One possible solution is to add a layer of stiffened material between the inner and outer flutes. This will provide extra structural integrity and help maintain the insert's shape under impact.

Change: Add a 1-2 mm thick strip of paperboard (e.g., BPI-300B) between the inner and outer flutes, spaced at 20 cm intervals along each side wall. This reinforcement will be oriented perpendicular to the flute direction and will help maintain the insert's geometry during impact.

Issue 2: Base Flaps Unfolding

To prevent the base flaps from unfolding during the drop test, we need to introduce additional securing mechanisms. One possible solution is to add a series of small notches or tabs along the top edge of each flap. These notches will allow for easy assembly and provide an additional point of contact between the two flaps.

Change: Add 1-2 mm deep notches (e.g., 10-15) spaced at 5 cm intervals along the top edge of each base flap, just above the flute seam. This will create a secure connection between the two flaps and prevent them from unfolding during impact.

Revised Design

The revised design will feature the following changes:

–  Inner and outer flutes with an additional 1-2 mm thick strip of paperboard (BPI-300B) between them, spaced at 20 cm intervals along each side wall.
–  Small notches (10-15 deep) spaced at 5 cm intervals along the top edge of each base flap.

These changes will help address both issues and improve the overall performance of the cardboard insert during drop tests.

arturo › /human-task human-task-1
◆ Human task
Human task    human-task-1
Status        completed
Title         Cut and fold the insert to the design, put a filled jar in it, and ...
Owner         Packaging Technician
Instructions
Cut and fold the insert to the design, put a filled jar in it, and drop the sealed box from one metre onto each face. Record what failed and how.
Notes:
Built to the pattern in 2mm B-flute. Survived four faces. On the fifth drop, corner first, the two side walls splayed outward and the jar contacted the box corner and chipped. The base flaps also unfolded on impact — nothing holds them closed once the box is dropped.

Completed by  Packaging Technician
Commands
(no actions available)
Work to act on (from task-1, written by an AI Worker and not checked by anyone):
I'll be happy to assist you in designing a folded cardboard insert for holding a 300ml glass jar centered in a 120mm cube box.

**Design Objectives:**

1. Hold the 300ml glass jar securely within the 120mm cube box.
2. Absorb impact and reduce stress on the jar during physical handling.
3. Minimize movement of the jar within the insert.

**Assumptions:**

* The cardboard board will be folded to create a strong and rigid structure.
* The flute (the corrugated texture) will provide additional stiffness and strength to the design.
* The wall thicknesses will be optimized for balance between rigidity and weight reduction.

**Design:**

The insert will consist of four foldable flaps, two at each side of the box, with a central support strip connecting them. This configuration allows for maximum stability while minimizing material usage.

1. **Fold Pattern:** The flaps will be folded in a zigzag pattern (also known as a "chevron" or "V-fold"), which provides excellent stiffness and helps to distribute stress evenly.
2. **Wall Thicknesses:**
	* Bottom and top walls: 3mm thick
	* Side walls: 5mm thick
	* Support strip: 4mm thick
3. **Support System:** The central support strip will be designed with a slight taper to provide additional stability for the jar.
4. **Jar Support:** The 300ml glass jar will be supported by two small protrusions, one at each side of the insert, which will prevent it from shifting or toppling.

**Board Grade and Corrugation:**

For this design, I assume a medium-grade corrugated cardboard board with a flute pitch of approximately 38.1mm (a typical value for general-purpose packaging). This will provide sufficient stiffness and strength while maintaining reasonable weight and cost considerations.

Please note that these assumptions may need to be adjusted based on further testing or simulation results from physical drop tests. I recommend revising the design based on observed performance and stability during these tests.

**Next Steps:**

To refine this design, we can conduct physical drop tests using the 120mm cube box with the proposed insert. This will help identify any weaknesses or areas for improvement in the design. Based on the results of these tests, we can iterate on the design to optimize its performance and stability.

Let me know if you have any further questions or if there's anything else I can assist you with.

arturo › /timeline
◆ #14 · Result counted towards Function health
Insert Design measured Task outcome: Revised Cardboard Insert Design
Time          2026-08-17T04:12:36.385Z
Id            bbd77a5c-9c5a-4bce-b440-49361cf1724c

◆ #13 · Result not counted
An AI model wrote the result of Task task-2 and nobody has checked it, so Arturo has not learned from it. It may still create follow-on work from it.
Time          2026-08-17T04:12:32.679Z
Id            425bde8f-f1b1-4ea1-880d-4363cbc29d67

◆ #12 · Task completed
Task completed  task-2
Time            2026-08-17T04:12:32.679Z
Id              70e3de71-13e4-4272-a521-3f27c246360c

◆ #11 · Task started
Task started  task-2
Time          2026-08-17T04:12:25.140Z
Id            eaa6ebf6-c19a-419b-8b22-f9c4d1d98792

◆ #10 · Task queued
Task queued for Insert Design Analyst: task-2
Time          2026-08-17T04:12:24.958Z
Id            ffd1e17c-3faa-48ee-9227-1d2cc592400d

◆ #9 · Human task completed
Human task human-task-1 completed by Packaging Technician
Time          2026-08-17T04:11:38.602Z
Id            36bcfd88-953d-43e3-a614-199ff78e1101

◆ #8 · Human task created
Human task created  human-task-1
Time                2026-08-17T04:10:59.422Z
Id                  8f7673f5-f460-4265-aa94-60b59f32adcd

◆ #7 · Result counted towards Function health
Insert Design measured Task outcome: Revised design based on physical drop test results has been completed
Time          2026-08-17T04:10:34.603Z
Id            8bf0e26c-253f-42c1-8311-8c5a025ff0b0

◆ #6 · Result not counted
An AI model wrote the result of Task task-1 and nobody has checked it, so Arturo has not learned from it. It may still create follow-on work from it.
Time          2026-08-17T04:10:31.178Z
Id            9076e8d4-e91f-40c9-b4d0-bf325226b0de

◆ #5 · Task completed
Task completed  task-1
Time            2026-08-17T04:10:31.178Z
Id              a99b1b13-50d1-4d1e-94a2-250eb5561b26

arturo › /exit

Arturo stopped.
⠙
```
