# Nabu Rover workflow model

**Design record:** `DES-ROVER-001` · **Status:** proposed · **Created/updated (UTC):** 2026-12-16

Nabu Rover is an **HMP practice environment**. The goal is for an engineer to see how documented procedures, run evidence, and human decisions change what Agent Nabu can do on the next request. The rover qualification test makes those effects observable; driving the rover is not the whole experiment.

## The runtime and the Rover demo

**Nabu Agent HMP** is a Node.js runtime for giving an AI agent a documented workflow. The host routes a request to an applicable workflow; the runtime assembles the relevant project rules and knowledge; the AI provider writes the reply. The runtime is read-only by default: executing a backend operation or writing a record takes separate host permission.

You can see the same ideas in Rover today. The Simulator's setup and **Workflow steps** preview show the procedure; the run log and **Trace** show what actually happened. Rover's own chat dispatcher classifies requests, supplies scoped excerpts from browser records, and validates workflow edits before the engineer confirms them. It can save and reuse investigations and research, but neither executes workflows nor invokes the Nabu Agent HMP runtime. The fully traced, reviewed loop below is still a design proposal.

## What a workflow is

A workflow is a versioned procedure: when it applies, which inputs it needs, what happens in order, when it stops, and what evidence counts as success. It is not a particular build, a run log, or permission to act.

| Record | Example | Role |
| --- | --- | --- |
| **Workflow definition** | Proposed `qualify_rover_build` | One procedure for all eight planets. The planet is an input, not a different set of steps. A reviewed revision defines expected behavior. |
| **Saved run configuration** | Current browser record `earth_rover_test` | Reusable planet, location, Sun position, and component selections. The library currently calls this a workflow and displays the procedure alongside it. In the proposed model it references the shared workflow rather than becoming another HMP procedure. |
| **Run evidence** | One completed qualification attempt | The actual inputs, workflow revision, distance, result, stop reason, and supporting telemetry. A saved configuration may change; a retained run must still show what was actually tested. |
| **Related knowledge** | An investigation of low-light sensor failure | An investigation tells the agent what failure to check for again. Research compares options; unknowns record missing evidence and who can resolve them. A finding or draft is not approval. |

### `qualify_rover_build` — proposed procedure

- **Trigger:** An engineer requests a qualification attempt for a rover build on a specific planet.
- **Inputs:** Planet, location on that planet, Sun position, and complete component selection. Resolve missing or conflicting inputs before a run; do not silently substitute settings.
- **Ordered steps:** `select_planet` → `select_location` → `set_sun_position` → `review_rover_components` → `confirm_start` → `run_simulation` → `verify_result`. The current simulator performs the first five as setup. Start is the engineer's confirmation for that run, not authorization for the agent to drive or edit a saved configuration.
- **Stop conditions:** Reaching the distance target, a reported failure, or a manual stop. A manual stop is not a pass. If evidence is missing, report that the result cannot be verified.
- **Verification:** Check the terminal result, horizontal distance, and log against the actual inputs. Qualification requires 1,000 m without failure and applies only to the tested build and planet under the recorded conditions. It does not qualify every configuration on that planet.

## How PA-RAG uses the workflow

Process-aware RAG uses the **request type and workflow identity** to decide what knowledge to retrieve, not just which documents sound similar to the prompt.

1. **Route by intent.** “Update my saved Earth workflow” is an assignment; “Why did TRACE-12 stop?” is an investigation; “Compare sensors for this test” is research. Discovery is a read-only explanation of the documented procedure. Trivial discussion is also read-only. Resolve references to actual records or ask the engineer to clarify.
2. **Retrieve by scope.** Get the applicable product rules, the selected workflow revision, and linked investigations relevant to the configuration or incident. Retrieve named studies when requested or referenced, and relevant unknowns for material assignments. Distinguish reviewed workflow expectations from draft observations. For an investigation, the host supplies the exact run evidence; the model does not infer a cause from the workflow alone.
3. **Apply authority separately.** Retrieval does not grant tool access. Only the host can authorize a supported operation for an assignment; a chat answer, investigation, or research recommendation does not start a run. Replacing saved components requires a separate explicit request and host authorization, not an ordinary run or a fresh chat.
4. **Verify and trace.** The simulator or host supplies the outcome. The trace shows the request type, selected workflow ID and revision, retrieved record IDs, any confirmation, and the evidence behind the result. It does not expose private model reasoning. Retain the investigation as a regression reference even after a later run passes.

## First experiment to build

Use the existing Earth test below the horizon. Keep the location, Sun position, and other components fixed:

1. Run with the optical camera and inspect the logged low-light failure. Ask Agent Nabu to investigate that specific run.
2. In a fresh chat, ask about another attempt on the same planet. The trace should show the same procedure and the linked investigation. The agent should surface the earlier failure before a retry, not silently change the sensor or start the simulator.
3. Explicitly authorize a trial with terrain radar. Compare the results using the same qualification check. A successful alternative is evidence for that configuration; it does not prove that the optical camera works in darkness. Updating the reusable configuration is a separate decision.

The existing [run tests](./test/rover-run.test.js) cover the low-light failure and an Earth pass with an unaffected sensor. They do **not** verify the proposed cross-session retrieval and authorization loop. That loop succeeds when a user can explain what the second request retrieved, what decision it informed, and what remained under human control without reading the first chat.

**Implemented today:** Manual setup and runs, browser-local simulation traces and planet records, intent routing, confirmation for configuration edits, and reuse of saved investigations and research. **Proposed:** The shared reviewed workflow, durable linked evidence, and a trace of task routing, retrieval, and authorizations. Rover does not register or approve workflows in Nabu Agent HMP.

References: [HMP protocol](../hmp-revision.md), [Nabu Agent HMP runtime](../nabu-agent-hmp/README.md), [current application](./README.md).
