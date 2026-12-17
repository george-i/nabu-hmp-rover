# Nabu Rover — application concept and implementation brief

**Status:** Original concept draft · **Date:** 2026-12-15 · **Framework baseline:** `nabu-agent-hmp` 0.2.0

> Start with the [workflow model](./workflow-model.md) for the current rover qualification scenario and proposed PA-RAG design, and the [README](./README.md) for implemented behavior. The crater mission, top-down layout, and related acceptance checks below describe the original proposal, not the current simulator.

## Start here in the next session

Build **Nabu Rover**, a standalone web application that demonstrates how an AI agent follows developer-defined procedures, uses evidence from previous requests and acquires knowledge without granting itself new permissions.

The user types **“Drive to the northern crater.”** The rover sets off, its wheels spin in soft sand and it stops short of the crater. The user can investigate the incident, compare possible routes, test an alternative and review a procedure discovered from the successful run. In a fresh chat, the user repeats the original request. The application shows what the agent retrieved, what it did differently and who authorized that behavior.

The important comparison is **the same prompt, the same terrain and the same starting state, with different reviewed knowledge**. This is not a demonstration of model training or of a model writing its own controller.

| Resource | Location |
| --- | --- |
| Application root | `C:\Users\georg\AppData\Roaming\JetBrains\WebStorm2026.3\scratches\nabu-rover` |
| Framework source and API reference | `../nabu-agent-hmp/README.md`, `../nabu-agent-hmp/lib/` |
| Local installable package | `../nabu-agent-hmp/nabu-agent-hmp-0.2.0.tgz` |
| Human-Machine Protocol overview | `../hmp-revision.md` |

Read the sibling framework README before implementation. Work in **`nabu-rover/`**, not the framework, the development-time `nabu-hmp` CLI or the Waldo repositories. The simulator and all application-specific documents belong here. The framework no longer contains a rover demo. Use its public API, not private imports. If a newer version is installed, check its contract before relying on these notes.

## What the application teaches

The **Human-Machine Protocol (HMP)** defines who decides, which evidence an agent must consult, what it may change and how an outcome is verified. Nabu Agent HMP applies those principles while an application is running.

| Responsibility | Owner |
| --- | --- |
| Define permitted procedures, constraints and application operations | Developer |
| Interpret the request, select relevant knowledge and propose an action or finding | Agent, within the scope accepted by the backend |
| Authorize each step, run the simulator, verify results and retain evidence | Application backend using Nabu Agent HMP |
| Issue mission requests, inspect evidence and approve or reject proposed guidance | Human operator |

A **reviewed workflow** supplies expected outcomes. An **investigation** identifies failure cases worth checking, including after a fix. HMP calls these reward and penalty references; they are not scores. **Research** compares options. **Unknowns** identify decisions or evidence still missing. **Product rules** constrain every solution. None of these records is a substitute for a backend permission check.

## User interface

Use a split screen. Keep the rover visible while the user reads documents or chats. On narrow screens, stack the simulation above the tabbed panel.

```text
┌─────────────────────────────────────┬────────────────────────────────────┐
│ Mission status · Battery · Position │ Chat    Workflows    Investigations │
│                                     │ Research   Unknowns   Simulator   │
│            Northern crater          │ Execution trace                    │
│                   ◎                 ├────────────────────────────────────┤
│                                     │                                    │
│              Soft sand              │ Active tab: conversation,          │
│                                     │ document list/detail or run trace  │
│                  Rover              │                                    │
│                   ▣                 │                                    │
│               Base camp             ├────────────────────────────────────┤
│ Stop mission       Reset mission    │ Enter a request…             Send  │
└─────────────────────────────────────┴────────────────────────────────────┘
```

**Left: HTML canvas.** Draw an original top-down planetary landscape with a recognizable rover, base, crater, terrain boundaries, planned path and actual track. Animate from backend state updates. Show motion separately from wheel rotation so a stall is visible. Display mission status, position, heading, battery, tick and the reason for stopping. Provide a legend and a text equivalent of the current state.

**Right: tabbed inspector.** The original five tabs are Chat, Workflows, Investigations, Research and Simulator. Add Unknowns and Execution trace to make the protocol observable.

| Tab | What the user sees and can do |
| --- | --- |
| Chat | Send natural-language prompts, see progress, answer clarification requests and open links to the resulting records. Distinguish requested, running, stopped and verified outcomes. |
| Workflows | Browse developer-defined and acquired procedures. Show origin, status, ID, version, ordered steps and whether an operation is actually bound. Review a discovery and explicitly approve it as guidance. |
| Investigations | Read the expected and observed outcomes, reproduction, evidence, confirmed cause or remaining uncertainty, regression checks and disposition. Retain fixed incidents in history. |
| Research | Read dated studies, alternatives, evidence, limitations, recommendation and workflow versions reviewed. Flag stale findings rather than silently applying them. |
| Unknowns | Inspect affected workflows, owner, decision needed, resolution condition and evidence. No new question is required for an ordinary drive. |
| Simulator | Display the developer's product rules, map legend, coordinate system, capabilities and scenario controls. Separate current telemetry from approved rules. |
| Execution trace | Show the request ID, selected task, workflow IDs and versions, retrieved record IDs, step authorization, operation results, verification and saved revisions. Link each event to the relevant document or run. |

The trace displays observable events and concise factual explanations, **not private model reasoning**. Label the active agent mode, distinguishing a deterministic local adapter from a live AI provider. Never present a scripted reply as a live model response.

## First playable scenario: soft sand

The following values are **proposed deterministic fixtures** for the first implementation. They make the demonstration repeatable without a physics engine. Keep them in the app's scenario definition and reflect the reviewed constraints in `product_rules.md`.

- Use a 9 × 7 grid. Coordinates start at `(0, 0)` in the upper left. North decreases `y`. Start at base `(4, 6)` with full battery. The northern crater is `(4, 0)`.
- Movement is one orthogonal cell per tick. A drive attempt costs one battery unit, including an unsuccessful attempt. Start with 100 units. Stop before an attempt that would leave fewer than 10 units. Never leave the map.
- Cell `(4, 3)` is soft sand. An attempt to enter it from `(4, 4)` turns the wheels but produces **zero displacement**. Other cells on both routes are traversable. Keep the same map and behavior between runs.
- `NAV-01`: measure progress by position change, not wheel rotation. `NAV-02`: stop on the second consecutive zero-displacement tick during a drive. `NAV-03`: reset that counter on movement or a new drive command. Missing position data is not a measured zero; pause and report it.
- The **direct route** travels north from base. The rover reaches `(4, 4)` on tick 2, stalls on ticks 3 and 4 and stops on tick 4 with 96 units. The stop rule worked; the destination was not reached. The incident is a failed crossing, not a failure of the stop rule.
- The **west bypass** travels north to `(4, 4)`, west to `(3, 4)`, north to `(3, 2)`, east to `(4, 2)` and north to the crater. It reaches `(4, 0)` on tick 8 with 92 units. Both route options must already be implemented and constrained by the developer.

Use a fixed simulation tick independent of browser frame rate. The server is authoritative. The browser interpolates snapshots and must not decide that a command succeeded. Stop must interrupt an active mission even while the chat request is waiting. Reject overlapping drive commands. Report a manual stop, low battery, missing telemetry and an arrival as distinct outcomes.

## Demonstration script

Start with empty runtime knowledge. The record IDs below are suggested first-run IDs. Reuse the relevant record on a repeat request rather than blindly creating a duplicate. Keep the prompts natural; the user should not have to type a task kind or workflow ID.

| Stage | User request or control | Expected behavior and visible evidence |
| --- | --- | --- |
| 1. Assignment | “Drive to the northern crater.” | Select `navigate_to_location`. With no approved bypass guidance, use the direct route. Show the planned path, wheel slip and verified stop at tick 4. Report **stalled**, not **arrived**. Retain the run trace. Do not create a workflow just because a drive ran. |
| 2. Investigation | “Why did the rover stop?” | Select the navigation workflow and inspect the previous run's telemetry. Record `INV-001` with the sand location, two zero readings, stop rule and repeatable test. Separate measured behavior from hypotheses. No driving or rule changes. |
| 3. Research | “Compare ways to reach the crater without getting stuck.” | Save `RES-001` comparing the observed direct route and proposed west bypass. Distinguish calculated costs from measurements. Recommend a trial, not a rule change. Do not access the unknowns register. |
| 4. Authorized trial | Reset the mission, then ask “Test the west bypass to the crater.” | Explicitly request the existing navigation operation with the allowed bypass option. Verify the path, destination and battery at tick 8. The backend can retain `RUN-001` as passing evidence for the trial. Research alone did not authorize movement. |
| 5. Discover | “Document how you reached the crater without entering the sand.” | Read the completed trial through the host's scoped evidence access. Create `cross_soft_sand` as a **discovered**, non-executable workflow describing how to bypass the patch. Include the conditions, actual route, run ID and limitations. Do not run a second drive. |
| 6. Human review | Open the discovery, compare it with the trial and approve it. | The backend calls `approve` with the current revision and authenticated reviewer. The procedure becomes an approved reference. It does not become a new tool or replace the navigation workflow. |
| 7. Reuse | Reset the mission, start a fresh chat and ask “Drive to the northern crater.” | Select `navigate_to_location` plus the relevant approved guidance. Show `INV-001` in the retrieved failure history. Request the already supported west route. Verify arrival and compare both runs. No duplicate incident or study. |

**Control experiment:** repeat the original prompt before approval. A discovered draft must not silently change the default route. An explicit operator request may still select the pre-existing bypass trial. The approved reference is a condition for the app's automatic preference, not authority to bypass validation. If the guidance is absent, stale or unrelated to this map, do not apply it.

**Incident lifecycle:** a successful detour does not prove the sand has become traversable. Keep the original incident open unless the stated correction is actually verified. Demonstrate closure separately using evidence that satisfies the original regression condition. A fixed investigation remains a useful regression reference.

**Optional uncertainty demonstration:** during a material assignment, record `UM-001` if a decision about resuming after missing telemetry is genuinely unresolved. State the responsible operator, current safe pause behavior, risk and resolution condition. Require an approved decision and successful replay before closure. Do not manufacture uncertainty from a normal run.

## How to use Nabu Agent HMP 0.2.0

### Installation and project files

Use Node.js 20+ with JavaScript ES modules. Prefer one application package at `nabu-rover/`, with backend and browser code separated. Install the local archive from the application root with `npm install ../nabu-agent-hmp/nabu-agent-hmp-0.2.0.tgz`. This does not assume a public npm release. If install scripts are disabled, run `npx nabu-agent-hmp init` in the application root. Setup preserves existing files.

The framework runs **only on the backend**. Keep this application independent of framework development. Local filesystem storage is sufficient. A first run must not require a database, cloud account or AI provider account.

```text
nabu-rover/
├── nabu-rover-concept.md
├── nabu-agent-hmp/                       developer-maintained, version controlled
│   ├── product_rules.md
│   ├── workflows/
│   │   ├── _workflows_index.yaml
│   │   ├── _workflows_rules.md
│   │   └── navigate-to-location.md       authored by the app developer
│   ├── investigations/
│   │   ├── _investigations_index.yaml
│   │   └── _investigations_rules.md
│   ├── research/_research_rules.md
│   └── unknowns/_unknowns_matrix_rules.md
└── .nabu-agent-hmp/rover/                private runtime records, created on write
```

The installer creates the seven rule/index files, **not** the application workflow document. Both indexes start empty. Use root-relative paths in the YAML indexes. Each reviewed workflow needs a stable snake_case key, `file`, `title`, string `version` and ordered `steps`. The Markdown must have matching YAML `workflow_name` and `version` and a matching level-one title. Follow the generated rule files. Do not install or initialize the development-time `nabu-hmp` package for this app.

Use `loadAgentProject()` from the application root and pass its configuration to `createHmp` with `project: 'rover'`. Reload after editing static knowledge. The framework supplies its bundled operating manual. The installed runtime layout does not require a separate `nabu_map.yaml` or project `nabu_manual.md`.

### Live request path

1. **Browser → backend.** Submit the prompt and a request identifier. The host resolves the operator, current mission and permitted scope. Do not accept a browser-supplied task, permission set, steps, evidence or reviewer identity.
2. **Route.** Call `run(prompt)` with a configured `route(prompt, workflowSummaries, policy)` callback. Decide the request kind and relevant `workflowIds`; select `researchIds` only for named studies. A router may use a model, but the application validates its choices. Without a router or explicit task the runtime defaults to an unscoped read-only review.
3. **Retrieve.** Nabu supplies `manual`, `productRules`, applicable `rules`, task, capabilities, reviewed `rewards`, draft `observations`, linked `penalties`, requested studies and applicable unknowns. The app must explicitly select applicable approved guidance as well as the executable workflow. Approved references are not automatically inserted into every request.
4. **Decide.** The `agent` callback returns either a reply with optional permitted `changes`, or one `operation` containing `workflowId` and validated input. Never combine an operation request with pending record changes. When a request is ambiguous, ask rather than guessing or starting motion.
5. **Execute.** Only an `assignment` can run a selected, developer-defined workflow. Register a matching `version`, `authorize` and a handler pair (`execute`, `verify`) for every indexed step. Authorization and verification must return exactly `true`. A failed step halts execution; there is no automatic retry or rollback.
6. **Report.** After verified execution the agent receives a second call with `execution`. It returns a final reply and any permitted findings, not another operation. `run` returns `reply`, `saved` and optional `execution`. Display the real saved IDs and verified result, not just the agent's prose. If reporting fails after movement, reconcile `error.execution` and server state before any retry.

### Developer-defined operations

Start with one executable workflow: `navigate_to_location`. Suggested ordered steps: `validate_destination`, `inspect_terrain`, `plan_route`, `drive_route`, `report_outcome`. Bind these to backend functions, never generated code. Constrain input to known destinations and approved route options. Validate permissions, current state and applicable rules before every step and enforce movement constraints continuously in the simulation loop.

**One operation per request does not mean one movement per request.** A single navigation operation can perform many ticks and stream progress. Carry the mission ID and necessary state forward between steps. The framework passes the previous step's result, not an aggregate of all outputs. Keep the final result small and include the verified terminal state, stop reason, position, tick count, battery and run ID.

Treat a verified safe stop as a valid terminal result of the controller, not proof of arrival. An unexpected or unverifiable result is a verification failure. Only report success for the requested destination when the position confirms it.

The application may later introduce `inspect_terrain`, `return_to_base` or `recharge_battery` as independent reviewed workflows. Do not confuse an internal step with a separately callable workflow. Discovery, investigation and research are not permission to run experiments; use an explicitly authorized assignment for the trial.

### Knowledge and permissions

Both `operations` and `agentWrites` are empty by default. Enable only the capabilities required for this demonstration, preferably per request. The backend can expose a restricted mode where the same navigation workflow runs but no agent-created knowledge is permitted.

| Task kind | What the app should permit |
| --- | --- |
| `review` | Read and explain selected records; no execution or changes. |
| `assignment` | Execute the selected bound operation. Normally no write. Permit an `unknown` only for a material task with `material: true` and the appropriate grant. |
| `investigation` | Save an open `investigation` linked to the affected workflow. |
| `research` | Save a `research` record only. No matrix access or project-wide `check()` on this path. |
| `discover` | Submit a `workflow` with observed steps as a discovery, never as an executable operation. |

The host, not the agent, calls `recordEvidence`, `approve` and `close`. Require explicit human review, a current expected revision and appropriate evidence for closure. Use `list`, `read` and `history` for the tabs. New records are create-only unless an edit is explicitly scoped to a selected revision. Never edit generated runtime indexes or immutable revisions directly.

**Keep three kinds of data separate:**

- **Project knowledge:** developer-defined rules and reviewed processes in `nabu-agent-hmp/`. Do not rewrite these from chat.
- **Acquired knowledge:** Nabu-managed investigations, studies, discoveries, questions and evidence in `.nabu-agent-hmp/rover/`. Keep this private and out of version control. Do not store a new document for every drive.
- **Operational state:** the application's simulation snapshots, telemetry, command IDs, trace and chat history. Nabu does not supply these. Keep a replayable run log separately and provide the agent with a bounded, read-only view of relevant runs. An investigation prompt alone does not give the model access to telemetry.

**Reset mission** restores the identical initial world and battery, not the knowledge base. **New chat** clears conversational context without deleting knowledge. A separate, confirmed **new demonstration** action can start an isolated empty project namespace. Do not silently erase previous evidence. Assume a single local operator initially; do not share that namespace among unrelated users in a hosted deployment.

## Implementation plan for the next session

1. **Start with a vertical slice.** Initialize the separate app, install the archive, author `product_rules.md` and `navigate_to_location`, and verify the project loads. Use a small JavaScript backend and a browser canvas. A single Node.js server with HTTP requests and server-sent events is sufficient; the framework does not provide a web server or UI.
2. **Make the first mission real.** Implement a deterministic simulator, step handlers, prompt routing, chat and a live trace. Provide an offline adapter that understands the demonstration prompts and calls the actual Nabu runtime. Do not hard-code a sequence of screen changes or bypass Nabu to simulate success.
3. **Make knowledge inspectable.** Add the record tabs, telemetry-backed investigation, research, authorized trial, discovery, approval and fresh-chat replay. Instrument app callbacks and verified results; do not claim that the framework emits a complete event stream.
4. **Add a live agent adapter.** Keep the same routing and authorization contracts. Choose a provider separately, keep credentials on the server and preserve offline mode. Validate structured responses and handle ambiguous, unsupported and denied requests visibly.
5. **Verify the full demonstration.** Test the simulator and workflow handlers independently, then run the end-to-end sequence with a clean namespace, a restarted backend and a fresh chat. Document how to install, start, test and reset the app.

## Acceptance checks

- A clean local install runs without external accounts. The browser never imports the framework or receives provider credentials.
- The direct route stops at tick 4. An isolated stationary tick followed by movement resets the counter. Manual stop, low charge and missing telemetry produce distinct verified states.
- The incident and study are backed by the correct runs and workflow versions. Research and discovery do not move the rover. A draft does not change automatic navigation.
- The authorized bypass reaches the crater at tick 8. Approval changes which guidance can be used, not which code can execute. A denied step prevents subsequent steps. A duplicate request cannot drive the rover twice.
- A fresh chat after restart retrieves the prior investigation and approved guidance. The user can explain the different outcome from the trace and linked documents without reading the old conversation.
- Ordinary drives do not create duplicate knowledge. The application never treats a stopped mission as destination success, a recommendation as approval or a passed structural check as proof that a drive occurred.

**Success criterion:** a developer watching the two missions can identify the workflow that governed the rover, the evidence that changed the next decision, the human approval that made that knowledge usable and the backend checks that remained mandatory throughout.
