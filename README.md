# Nabu Rover

You play an **engineer** working with **Agent Nabu** to build a rover compatible with all eight planets. To pass a planet’s test, the current build must travel **at least 1 km** in that environment. An Earth pass does not qualify the build for other planets.

**Available now:** the React workshop, manual WebGPU test ranges for all eight planets, and personalized Microsoft Copilot SDK chat with HMP-style tasks on saved browser records. Nabu does not drive the rover or operate the simulator.

The rover is a hands-on way to learn the **Human-Machine Protocol (HMP)**. See the [workflow model](./workflow-model.md) for what counts as a workflow, how process-aware retrieval would use run evidence, and what the engineer still controls.

## Run locally

Install [Node.js](https://nodejs.org/) 20.19+ (Node 20) or 22.12+. To run simulations, use a browser with WebGPU enabled and an available GPU adapter.

1. Clone the repository and open its root folder (the folder containing `package.json`):

   ```sh
   git clone https://github.com/george-i/nabu-hmp-rover.git
   cd nabu-hmp-rover
   ```

2. Copy [`.env.example`](./.env.example) to `.env` in the same folder. In **Windows Command Prompt**, run `copy .env.example .env`. In **PowerShell**, run `Copy-Item .env.example .env`. On **macOS or Linux**, run `cp .env.example .env`. If you already have a `.env`, edit it instead of overwriting it.
3. Open `.env` and set `USER_PASSWORD` to a password you choose for this app. This is required to sign in and is separate from your GitHub password. Leave `COPILOT_TOKEN` blank unless you want to [enable Agent Nabu chat](#chat-with-agent-nabu); the workshop and simulator don't need a Copilot token. Keep `.env` private and don't commit it.
4. Install dependencies, build the frontend, and start the Express server:

   ```sh
   npm ci
   npm run build
   npm start
   ```

5. Open [http://127.0.0.1:3000](http://127.0.0.1:3000). On the welcome page, enter a name, age, role, and the password you set in `USER_PASSWORD`. The server verifies the password; the browser saves only your profile details and a sign-in flag in local storage.

For frontend live reload, run `npm run dev` after installing dependencies instead of `npm run build` and `npm start`, and open the URL Vite prints. Restart the running server after changing `.env`.

A server session keeps you signed in across page reloads, until you log out, restart the server, or the session expires (30 days). Open the role chip and select **Log out** to return to the welcome page. Existing local profiles keep their details but must sign in with the app access password. Use localhost or HTTPS when entering the password. Clearing this site's browser data also clears its workshops, workflows, and traces.

## Interface language

Choose **English** (the default) or **Romanian** in the toolbar. This changes the interface immediately and saves your choice in this browser, even when signed out. Chat messages and recorded simulation log entries stay in their original language.

To add another language, create a catalog in [`src/locales/`](./src/locales/) following [`ro.js`](./src/locales/ro.js) and register it in [`src/i18n.js`](./src/i18n.js) with its label and formatting locale. Keep named placeholders such as `{planet}` intact. Missing translations fall back to the English source message.

## Chat with Agent Nabu

To enable chat, set `COPILOT_TOKEN` to a GitHub token with Copilot access in the project-root `.env` or the server environment, then restart the app. Leave `COPILOT_DEFAULT_MODEL` unset to use the SDK default, or set it to a model available to your token. `COPILOT_TASK_TIMEOUT_MS` controls how long to wait for each Copilot call (default: 60,000 ms). Copilot has no tools or direct storage access; the Rover app validates task results and applies the permissions below. `COPILOT_TASK_ALLOW_MUTATIONS` does not grant additional access.

After signing in, use **Operations console → Agent Nabu**. Nabu classifies each message before reading workspace records. It follows the language of your message rather than the toolbar setting. Your profile personalizes replies; it does not grant permissions.

| Intent | Example and effect |
| --- | --- |
| Assignment | “Update my Jupiter workflow to be compatible with Jupiter.” Nabu checks the planet’s hazards, Sun settings, and component catalog. Review the proposed selections and choose **Apply workflow edit** to update that saved workflow. The planet, procedure steps, initial fuel charge, and traces do not change. Compatibility checks are not a simulation pass. |
| Investigation | “Investigate why TRACE-12 failed.” Nabu explains the recorded outcome and saves completed findings under **Investigations** only if the trace confirms a rover failure and links to a saved workflow. Passed, manually ended, interrupted, and inconclusive runs do not create investigations. A repeat of the same recorded failure mode points to the existing investigation. |
| Research | “Compare my Mars and Earth setups for low-light testing.” Nabu uses saved knowledge and the app documentation. Completed analyses appear under **Research** without changing workflows. |
| Discover | “Reverse engineer the Mars workflow.” Nabu explains the documented procedure instead of reconstructing it or making changes. |
| Trivial discussion | “How does HMP separate evidence from approval?” Nabu can read saved workflows and findings but makes no changes. |

Investigations and research are stored in this browser and can be reused in later chats. Expand an item in its tab and select **Delete record** to remove it. Only users can delete records or traces. In **Simulator**, select **Load workflow** on the planet’s card to reuse its saved selections. The button is disabled for planets without a saved workflow. You still review the build and select **Start** yourself.

The **Research** tab shows a short title and a stable ID for each item. Copy that ID into chat, for example “Summarize `RES-12345678ABCD`,” to look up that record in the same browser without changing or duplicating it.

The **Investigations** tab shows its record count, an HMP-style `_investigations_index.yaml` preview, and Markdown records with YAML front matter. The previews are browser-local, not files registered with Nabu Agent HMP. Older findings without verified failure evidence are excluded; ask Nabu to re-investigate their traces if they’re still saved. Later tasks use relevant workflows as the baseline (**reward** references) and their linked investigations as regression checks (**penalty** references). A historical failure does not prove a new failure has the same cause, and a saved workflow does not prove a build passed.

A workflow edit alone does not close an investigation. For a component incompatibility, load the corrected workflow and pass a new 1 km run at the original location and Sun position. If the saved build removes the recorded incompatibility, Rover marks the investigation `fixed` and records the passing `TRACE` ID. A pass in different conditions or a pass after a positional incident such as a collision does not automatically verify that fix.

The **AI model** dropdown lists models available through Copilot. Your selection applies to subsequent messages in this page, including follow-ups; choose **Default** to use `COPILOT_DEFAULT_MODEL` or, if unset, the SDK default. Follow-ups include recent user and assistant messages from the same chat, even if you switch models. **New chat**, reloading, or logging out clears the conversation.

When you send a chat message, the browser sends recent conversation, profile details, and a bounded snapshot of saved workflows, trace excerpts, and findings to the Rover server. The server sends the conversation to Copilot for classification, then shares only records relevant to the permitted task, your profile name and role, and your age only if your role is Student. The Copilot token stays on the server. Chat cannot see unsaved Workshop selections or live runs.

## Test a rover build

Select the hull, engine, fueling type, sensor, and motion system in **Workshop**. The ARES-IX reference rover stays stationary: drag to orbit it or scroll to zoom. Its color presets carry over to the Simulator and do not affect compatibility.

Choose any engine and **Fueling type** independently. An incompatible pair fails at startup, before the rover moves. The result and saved run log identify the mismatched parts. The usual first-run fuel charge still applies. These are game rules, separate from planetary hazards.

| Engine | Supported fueling types |
| --- | --- |
| Brushless motor | Electric battery |
| Air-breathing turbine | Compressed gas, gasoline |
| Piston engine | Gasoline |
| Sealed drive unit | Electric battery, compressed gas, nuclear power module |

The Workshop starts with a **$250,000 USD budget**. The rover preview lists the fuel price for starting a new planet workflow: **electric $15,000**, **compressed gas $25,000**, **nuclear $45,000**, and **gasoline $10,000**. These are game prices, not real fuel costs. One workable allocation is electric for Earth, Mercury, and Mars; compressed gas for Venus; and nuclear for the four giant planets. The budget covers those eight starts, but the rest of each build still has to meet the planet's compatibility requirements.

Open **Simulator** and follow the five centered setup steps in the sidebar:

1. Select one planet.
2. Select one of six locations on the planet. The location changes the modeled outside temperature, not the rendered test range.
3. Choose **High Sun**, **Low Sun**, or **Below the horizon**. This fixed position changes temperature and scene lighting and can add a visibility hazard.
4. Review the installed components. The run uses the build shown in this step.
5. Read the controls and select **Start**. The stepper closes and the wider rover view opens as the run begins.

Before **Start**, the simulator shows the fuel charge and blocks a new workflow if the remaining budget cannot cover it. Starting a run for a planet without a workflow saves the workflow and its initial fuel charge in the browser, even if the run later fails. The remaining budget is **$250,000 minus the initial charges of all currently saved workflows**. Deleting a workflow restores its original charge; starting on that planet again uses the selected fuel's price. Reusing an existing workflow is free and can update its saved location and Sun position without replacing its rover components. The run log records the actual location, Sun position, and components used. Local procedures are not registered as reviewed HMP workflows.

The **Workflow steps** section shows a YAML `steps` list of ordered `snake_case` identifiers, matching the shape of an HMP workflow index. It is a preview, not a registered index entry. Saved selections are shown separately, and existing workflows adopt the new format on reload without losing those selections.

Hold **W / S** to drive forward or reverse and **A / D** to steer (arrow keys also work). Hold **Shift** for rear boost or **Space** to fire the hover jets if the build has thrusters. You can also hold the on-screen drive, steering, boost, and hover buttons. In atmospheric ranges, thruster builds can use **Climb** and **Descend** to adjust baseline altitude. Drag to orbit the camera, scroll to zoom, and press **Y** to end the run.

Check **Distance traveled** and **Time elapsed**. Climbing in place does not count toward the kilometer. The scrollable log records initial conditions, periodic readings, and incidents.

| Planet | Test range |
| --- | --- |
| Mercury | Airless crater field with exposed rocks. |
| Venus | Basalt plains and ridges under dense amber haze. |
| Earth | Cedar Lake, with forested shorelines and water hazards. |
| Mars | Red dunes and sandstone ridges. |
| Jupiter | Cloud-top flight over rust-colored storm bands. |
| Saturn | Golden cloud bands beneath visible rings. |
| Uranus | Flight over pale cyan methane haze. |
| Neptune | A deep-blue storm deck with strong modeled turbulence. |

Rock strikes, tree strikes, water contact, and leaving the test range fail a run. Flight briefings give the minimum safe height above the cloud datum; descent into the hazardous cloud layer also fails. A run passes only when it reaches 1,000 m without a failure.

At the end of a run, the cockpit shows the result, reason, and initial and final environmental readings. The log records the installed build and, for an incompatibility, the hazard, affected component, and observed failure. It does not recommend replacements. Ask Agent Nabu to investigate the saved `TRACE` ID, or paste a log excerpt for informal discussion. Select **View run log** for the full record or **Restart run** to set up another attempt. The sidebar’s **Close** button stays available during both panels.

Use the expand icon beside **Simulation log** to fill the simulator view with the log. Use the same button or press **Escape** from the log to restore its size. In the Operations console, **Trace** lists up to 20 runs saved in this browser, newest start time first, each with a stable ID such as `TRACE-12`. Expand a record to read the full simulation log or select **Delete trace** to remove just that record. Deleting a trace does not change the workflow or budget.

## Compatibility data

- [`data/rover-components.json`](./data/rover-components.json): workshop component IDs, names, categories, and defaults.
- [`data/hazards.json`](./data/hazards.json) and [`planets/`](./planets/): hazard names and each test range’s baseline hazards. The Sun selection can add **Low-Sun glare** (optical camera fails after 12 simulated seconds of exposure) or **Low-light conditions** (7 seconds). High Sun adds neither hazard. These presets model local lighting, not real planetary ephemerides or terrain shadowing.
- [`data/compatibility.json`](./data/compatibility.json): incompatible component–hazard pairs, exposure time in simulation seconds, and the observed failure. The first matching exposure to reach its limit ends the run. Physical collisions and other positional hazards are checked separately.
- [`src/planet-locations.js`](./src/planet-locations.js): illustrative temperature profiles for each location and Sun position, not live weather. Existing compatibility hazards remain separate from these temperature readings.

After **Start**, ambient wind changes with speed and turbulence, and the engine pitch rises with rover speed. Use the cockpit’s **Sound on/off** button to mute both. Audio pauses when the drawer or browser tab is hidden and stops when the run ends.

Closing the simulator pauses the run and timer; reopening resumes the same cockpit, distance, and log. **Restart run** and **New simulation** end an active run before returning to the first setup step. The live run is not saved across reloads, but workflows remain in the same browser and site until deleted or browser data is cleared. Collision shapes and environmental readings are simplified, not real-world engineering validation.

The simulator requires a WebGPU-enabled browser with an available adapter. Serve it on localhost or HTTPS. Hazard exposure thresholds and atmospheric readings are demo rules, not real-world engineering ratings.
