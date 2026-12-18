import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Simulator from './Simulator.jsx';
import { componentGroups, defaultBuild } from './build-compatibility.js';
import WorkshopRover from './WorkshopRover.jsx';
import NabuRobot from './NabuRobot.jsx';
import { roverThemes } from './heavy-rover.js';
import ChatMarkdown, { MarkdownPreview } from './ChatMarkdown.js';
import { buildParts, describePlanetWorkflow, WORKFLOW_STORAGE_KEY } from './simulation-workflows.js';
import { chargeFailedRun, collectCoin, fuelPricesUsd, loadWorkshop, ownsComponent, prepareWorkshopRun, purchaseComponent, saveWorkshop, workshopBudget, WORKSHOP_STORAGE_KEY } from './workshop-budget.js';
import { describeSunPosition, getSunPosition } from './solar-conditions.js';
import { getPlanetLocation } from './planet-locations.js';
import { addRunTrace, deleteRunTrace, loadTraceHistory, saveTraceHistory, TRACE_STORAGE_KEY } from './simulation-trace.js';
import Welcome from './Welcome.jsx';
import { loadMissionProfile, PROFILE_STORAGE_KEY, restoreMissionProfile, signOutOfMission } from './mission-profile.js';
import { CHAT_MODELS_PATH, CHAT_PATH, MAX_CHAT_INPUT, chatPersonalization, recentChatContext } from './chat-conversation.js';
import { LanguageMenu, LocaleProvider, useLocale } from './Locale.jsx';
import { applyWorkflowTask, investigationDocument, investigationIndex, loadTaskRecords, researchReference, researchSnapshot,
  researchTitle, storeTaskResult, TASK_RECORDS_KEY,
  verifyInvestigationFixes } from './rover-task-data.js';
import './styles.css';

const tabs = [
  ['Agent Nabu', 'Chat with Agent Nabu', 'Ask about Rover or HMP, request a workflow edit, investigate a saved trace, or commission research.'],
  ['Workflows', 'Workflow library', 'Start a simulation to save its planet-specific workflow here.'],
  ['Investigations', 'Investigations', 'Ask Agent Nabu to investigate a saved trace by its TRACE ID.'],
  ['Research', 'Research studies', 'Ask Agent Nabu for a scenario analysis or comparison.'],
  ['Unknowns', 'Open questions', 'Unresolved decisions and their evidence requirements will appear here.'],
  ['Trace', 'Execution trace', 'Ended simulations will appear here, newest start time first.'],
];
const workshopStorageWarning = 'Browser storage is unavailable. Budget and workflow changes may not survive a reload.';
const traceStorageWarning = 'Browser storage is unavailable. Trace changes may not survive a reload.';
const fuelTypes = componentGroups.find(group => group.id === 'fuel').components;

function WorkshopFuelPrices() {
  const { t, money } = useLocale();
  return (
    <aside className="workshop-fuel-prices" aria-label={t('Fuel price (USD)')}>
      <h2>{t('Fuel Price')}</h2>
      <dl>
        {fuelTypes.map(({ id, name }) => <div key={id}><dt>{t(name)}</dt><dd>{money(fuelPricesUsd[id])}</dd></div>)}
      </dl>
      <p>{t('Per new planet workflow')}</p>
    </aside>
  );
}

function Workshop({ build, setBuild, theme, setTheme, budgetUsd, storageError, plate, workshop, onBuy }) {
  const { t, money } = useLocale();
  const [working, setWorking] = React.useState(false);
  const workTimer = React.useRef(0);
  React.useEffect(() => () => clearTimeout(workTimer.current), []);
  function startWorking() {
    setWorking(true);
    clearTimeout(workTimer.current);
    workTimer.current = setTimeout(() => setWorking(false), 2800);
  }
  return (
    <section className="workshop" aria-labelledby="workshop-title">
      <header className="section-heading workshop-heading">
        <div className="section-heading-copy">
          <p className="eyebrow">{t('01 / Assembly')}</p>
          <h1 id="workshop-title">{t('Rover workshop')}</h1>
          <p className="planet-intro">{t('Engineer a rover for every planet, one test range at a time.')}</p>
        </div>
        <dl className="workshop-budget">
          <dt>{t('Budget (USD)')}</dt><dd>{money(budgetUsd)}</dd>
        </dl>
      </header>
      {storageError && <p className="workshop-storage-warning" role="status">{t(workshopStorageWarning)}</p>}
      <WorkshopRover theme={theme} setTheme={setTheme} plate={plate} build={build} overlay={<>
        <WorkshopFuelPrices />
        <div className="workshop-helper" role="status">
          <NabuRobot working={working} />
          <span className="sr-only">{working ? t('Agent Nabu is working on the rover…') : t('Agent Nabu is ready to refit your rover.')}</span>
        </div>
      </>} />
      <div className="catalog">
        <h2>{t('Configure rover parts')}</h2>
        <div className="part-grid">
          {componentGroups.map(group => (
            <label className="part-group" key={group.id}>
              <span>{t(group.name)}</span>
              <select value={build[group.id]} onChange={event => {
                const part = group.components.find(candidate => candidate.id === event.target.value);
                if (!ownsComponent(workshop, part.id)) {
                  if (part.priceUsd > budgetUsd) {
                    window.alert(t('Not enough budget to buy {part} ({price}).', { part: t(part.name), price: money(part.priceUsd) }));
                    return;
                  }
                  if (!window.confirm(t('Buy and install {part} for {price}?', { part: t(part.name), price: money(part.priceUsd) }))) return;
                  if (onBuy(part)) return;
                }
                setBuild(previous => ({ ...previous, [group.id]: part.id }));
                startWorking();
              }}>
                {group.components.map(part => (
                  <option value={part.id} key={part.id}>
                    {t(part.name)}{ownsComponent(workshop, part.id) ? (part.priceUsd ? ` · ${t('Owned')}` : '') : ` · ${money(part.priceUsd)}`}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}

function WorkflowLibrary({ workflows, storageError, onDelete }) {
  const { t, money } = useLocale();
  return (
    <section className="workflow-library" aria-label={t('Workflow library')}>
      <h3>{t('Workflow library')}</h3>
      {storageError && <p role="status">{t(workshopStorageWarning)}</p>}
      {workflows.map(workflow => {
        const { title, trigger, stopConditions, expectedOutcome } = describePlanetWorkflow(workflow, t);
        return (
        <details key={workflow.id} className="workflow-document">
          <summary><strong>{title}</strong> <code>{workflow.id}</code></summary>
          <button type="button" className="workflow-delete" aria-label={t('Delete {title} workflow', { title })}
            onClick={() => onDelete(workflow)}>{t('Delete workflow')}</button>
          <dl className="component-list">
            <div><dt>{t('Workflow ID')}</dt><dd><code>{workflow.id}</code></dd></div>
            <div><dt>{t('Version (UTC)')}</dt><dd><code>{workflow.version}</code></dd></div>
            <div><dt>{t('Scope')}</dt><dd>{t('{planet} only · {range}', { planet: t(workflow.planetName), range: t(workflow.rangeName) })}</dd></div>
            <div><dt>{t('Last used location')}</dt><dd>{t(getPlanetLocation(workflow.planetId, workflow.locationId)?.name ?? 'Not recorded yet')}</dd></div>
            <div><dt>{t('Last used Sun position')}</dt><dd>{workflow.sunPosition ? describeSunPosition(getSunPosition(workflow.sunPosition), t) : t('Not recorded yet')}</dd></div>
            <div><dt>{t('Initial fuel charge')}</dt><dd>{workflow.fuelCostUsd === null ? t('Not recorded') : money(workflow.fuelCostUsd)}</dd></div>
            <div><dt>{t('Status')}</dt><dd>{t('Local procedure · not reviewed in HMP')}</dd></div>
          </dl>
          <h4>{t('Trigger')}</h4>
          <p>{trigger}</p>
          <h4>{t('Required inputs')}</h4>
          <ul>{workflow.inputs.map(input => <li key={input}>{t(input)}</li>)}</ul>
          <h4>{t('Workflow steps')}</h4>
          <pre className="workflow-steps"><code>{['steps:', ...workflow.steps.map(step => `  - ${step}`)].join('\n')}</code></pre>
          <h4>{t('Stop conditions')}</h4>
          <p>{stopConditions}</p>
          <h4>{t('Expected outcome')}</h4>
          <p>{expectedOutcome}</p>
          <h4>{t('Rover components')}</h4>
          {workflow.build ? (
            <dl className="component-list">
              {buildParts(workflow.build).map(({ id, group, name }) => <div key={id}><dt>{t(group)}</dt><dd>{t(name)}</dd></div>)}
            </dl>
          ) : <p>{t('Not recorded yet. Start a simulation on this planet to save its selected components.')}</p>}
        </details>
        );
      })}
    </section>
  );
}

function TraceLibrary({ records, title, onDelete, storageError }) {
  const { t, dateTime } = useLocale();
  return (
    <section className="trace-library" aria-label={title}>
      <h3>{title}</h3>
      {storageError && <p role="status">{t(traceStorageWarning)}</p>}
      {records.map(({ id, startedAt, log, planetName, locationName }) => {
        const site = [planetName, locationName].filter(name => typeof name === 'string' && name.trim()).map(name => t(name)).join(' / ');
        return (
          <details className="trace-record" key={id}>
            <summary><code>TRACE-{id}</code> · {site && <><strong>{site}</strong> · </>}{t('Started')} <time dateTime={new Date(startedAt).toISOString()}>{dateTime(startedAt)}</time></summary>
            <button type="button" className="trace-delete" aria-label={t('Delete trace {id}', { id: `TRACE-${id}` })} onClick={() => onDelete(id)}>{t('Delete trace')}</button>
            <ol className="trace-log" aria-label={t('Simulation log')}>
              {log.map(({ time, text }, index) => (
                <li key={index}><time dateTime={`PT${time}S`}>{Math.floor(time)}s</time> <span>{text}</span></li>
              ))}
            </ol>
          </details>
        );
      })}
    </section>
  );
}

function TaskLibrary({ records, title, onDelete }) {
  const { t } = useLocale();
  const investigations = records[0]?.intent === 'investigation';
  return <section className="trace-library" aria-label={title}>
    <h3>{title}</h3>
    {investigations && <details className="trace-record">
      <summary><code>_investigations_index.yaml</code></summary>
      <pre className="workflow-steps"><code>{investigationIndex(records)}</code></pre>
    </details>}
    {records.map(record => <details className="trace-record" key={record.id}>
      <summary>{investigations ? <><code>{record.id}</code> · {record.title} · <code>{record.status}</code></> :
        <span className="research-entry"><code>{researchReference(record.id)}</code><MarkdownPreview text={researchTitle(record)} /></span>}</summary>
      <button type="button" className="trace-delete" onClick={() => onDelete(record.id)}>{t('Delete record')}</button>
      {investigations ? <pre className="workflow-steps"><code>{investigationDocument(record)}</code></pre>
        : <ChatMarkdown text={record.summary} />}
    </details>)}
  </section>;
}

function WorkflowEdit({ result, onApply, onDiscard }) {
  const { t } = useLocale();
  const { workflowId, before, patch } = result.action;
  return <div className="workflow-document">
    <h3>{t('Review workflow edit')} · <code>{workflowId}</code></h3>
    <dl className="component-list">
      {componentGroups.filter(group => patch.build?.[group.id] && patch.build[group.id] !== before.build?.[group.id]).map(group => (
        <div key={group.id}><dt>{t(group.name)}</dt><dd>{t(group.components.find(part => part.id === patch.build[group.id]).name)}</dd></div>
      ))}
      {patch.locationId && patch.locationId !== before.locationId && <div><dt>{t('Location')}</dt><dd>{t(getPlanetLocation(workflowId.replace(/_rover_test$/, ''), patch.locationId).name)}</dd></div>}
      {patch.sunPosition && patch.sunPosition !== before.sunPosition && <div><dt>{t('Sun position')}</dt><dd>{describeSunPosition(getSunPosition(patch.sunPosition), t)}</dd></div>}
    </dl>
    <button type="button" onClick={onApply}>{t('Apply workflow edit')}</button>{' '}
    <button type="button" onClick={onDiscard}>{t('Discard edit')}</button>
  </div>;
}

function Chat({ profile, workflows, storageError, onDeleteWorkflow, traceRecords, onDeleteTrace, traceStorageError,
  taskRecords, getTaskSnapshot, onTaskRecord, onApplyWorkflow, onDeleteTaskRecord }) {
  const { t } = useLocale();
  const [selected, setSelected] = useState(0);
  const [composerShare, setComposerShare] = useState(0);
  const [transcript, setTranscript] = useState([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [chatError, setChatError] = useState('');
  const [proposal, setProposal] = useState(null);
  const [taskStatus, setTaskStatus] = useState('');
  const [catalog, setCatalog] = useState(undefined);
  const [model, setModel] = useState('');
  const id = useId();
  const buttons = useRef([]);
  const content = useRef(null);
  const messages = useRef(null);
  const composer = useRef(null);
  const drag = useRef(null);
  const request = useRef(null);
  const field = useRef(null);
  const displayed = pending ? [...transcript, { role: 'user', content: pending }] : transcript;
  const defaultModelName = catalog?.models.find(option => option.id === catalog.defaultModel)?.name ?? catalog?.defaultModel;
  const defaultLabel = defaultModelName ? t('Default ({name})', { name: defaultModelName }) : t('Default');

  useEffect(() => {
    const controller = new AbortController();
    async function loadModels() {
      try {
        const response = await fetch(CHAT_MODELS_PATH, { signal: controller.signal });
        const result = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setCatalog(Array.isArray(result?.models) ? result : null);
      } catch {
        if (!controller.signal.aborted) setCatalog(null);
      }
    }
    void loadModels();
    return () => controller.abort();
  }, []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (selected === 0) messages.current.scrollTop = messages.current.scrollHeight;
  }, [selected, transcript, pending]);

  async function sendMessage(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || request.current) return;
    const controller = new AbortController();
    const turns = [...transcript, { role: 'user', content: text }];
    request.current = controller;
    setPending(text);
    setDraft('');
    setChatError('');
    setTaskStatus('');
    setProposal(null);
    field.current?.focus();
    function showChatError(message) {
      if (controller.signal.aborted) return;
      setDraft(text);
      setChatError(message);
    }
    try {
      const response = await fetch(CHAT_PATH, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ messages: recentChatContext(turns), model: model || undefined,
          profile: chatPersonalization(profile), workspace: getTaskSnapshot(text) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.reply !== 'string' || !result.reply.trim()) {
        showChatError(result?.error || 'Chat is unavailable. Try sending your message again.');
      } else if (!controller.signal.aborted) {
        setTranscript([...turns, { role: 'assistant', content: result.reply }]);
        if (result.intent === 'assignment' && result.action?.resource === 'workflows') setProposal(result);
        else if (result.action) setTaskStatus(onTaskRecord(result));
      }
    } catch {
      showChatError('Could not reach Agent Nabu. Check your connection and try again.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending('');
    }
  }

  function startNewChat() {
    setTranscript([]);
    setDraft('');
    setChatError('');
    setProposal(null);
    setTaskStatus('');
    field.current?.focus();
  }

  function resizeComposer(share) {
    setComposerShare(Math.min(100, Math.max(0, share)));
  }

  function startResize(event) {
    if (event.button !== 0 || drag.current) return;
    const divider = event.currentTarget;
    const available = content.current.clientHeight - divider.offsetHeight
      - parseFloat(getComputedStyle(messages.current).minHeight)
      - parseFloat(getComputedStyle(composer.current).minHeight);
    if (available <= 0) return;
    divider.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, y: event.clientY, share: composerShare, available };
  }

  function moveResize(event) {
    if (drag.current?.pointerId !== event.pointerId) return;
    const { y, share, available } = drag.current;
    resizeComposer(share + 100 * (y - event.clientY) / available);
  }

  function resizeWithKey(event) {
    const sizes = { ArrowUp: composerShare + 5, ArrowDown: composerShare - 5, Home: 0, End: 100 };
    if (typeof sizes[event.key] !== 'number') return;
    event.preventDefault();
    resizeComposer(sizes[event.key]);
  }

  function moveTab(event, index) {
    const destinations = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = destinations[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    setSelected(next);
    buttons.current[next]?.focus();
  }

  return (
    <section className="console" aria-labelledby="console-title">
      <header className="section-heading">
        <p className="eyebrow">{t('02 / Mission control')}</p>
        <h2 id="console-title">{t('Operations console')}</h2>
      </header>
      <div className="tabs" role="tablist" aria-label={t('Operations console')}>
        {tabs.map(([name], index) => (
          <button key={name} type="button" role="tab" ref={node => { buttons.current[index] = node; }}
            id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-label={index === 0 ? t(name) : undefined}
            className={index === 0 ? 'nabu-tab' : undefined} title={index === 0 ? t(name) : undefined}
            aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
            onClick={() => setSelected(index)} onKeyDown={event => moveTab(event, index)}>
            {index === 0 ? <NabuRobot thinking={!!pending} /> : t(name)}{name === 'Workflows' && <> <span className="workflow-count">{workflows.length}</span></>}
            {name === 'Investigations' && <> <span className="workflow-count">{taskRecords.filter(record => record.intent === 'investigation').length}</span></>}
            {name === 'Research' && <> <span className="workflow-count">{taskRecords.filter(record => record.intent === 'research').length}</span></>}
            {name === 'Trace' && <> <span className="trace-count">{traceRecords.length}</span></>}
          </button>
        ))}
      </div>
      <div className="console-content" ref={content}>
        {tabs.map(([name, title, description], index) => (
          <div className={index === 0 ? `tab-panel chat-messages${displayed.length ? ' has-messages' : ''}` : 'tab-panel'} key={name} role="tabpanel"
            id={`${id}-panel-${index}`} ref={index === 0 ? messages : undefined}
            style={index === 0 ? { flexGrow: 1 - composerShare / 100 } : undefined}
            aria-labelledby={`${id}-tab-${index}`} hidden={selected !== index} tabIndex={0}>
            {index === 0 && displayed.length > 0 ? <div className="chat-log" role="log" aria-label={t('Conversation')}>
              {displayed.map(({ role, content: text }, turn) => (
                <article key={turn} className={`chat-message chat-${role}`}>
                  <h3>{t(role === 'user' ? 'You' : 'Agent Nabu')}</h3>
                  <ChatMarkdown text={text} />
                </article>
              ))}
              {pending && <article className="chat-message chat-assistant chat-thinking">
                <h3>{t('Agent Nabu')}</h3>
                <p>{t('Thinking…')}</p>
              </article>}
              {proposal && <WorkflowEdit result={proposal} onApply={() => {
                setTaskStatus(onApplyWorkflow(proposal));
                setProposal(null);
              }} onDiscard={() => { setProposal(null); setTaskStatus('Workflow edit discarded.'); }} />}
              {taskStatus && <p role="status">{t(taskStatus)}</p>}
            </div> : name === 'Workflows' && workflows.length > 0 ? <WorkflowLibrary workflows={workflows} storageError={storageError} onDelete={onDeleteWorkflow} /> :
            (name === 'Investigations' || name === 'Research') && taskRecords.some(record => record.intent === (name === 'Research' ? 'research' : 'investigation')) ?
              <TaskLibrary records={taskRecords.filter(record => record.intent === (name === 'Research' ? 'research' : 'investigation'))}
                title={t(title)} onDelete={recordId => { if (onDeleteTaskRecord(recordId)) buttons.current[index]?.focus(); }} /> :
            name === 'Trace' && traceRecords.length > 0 ? <TraceLibrary records={traceRecords} title={t(title)} storageError={traceStorageError}
              onDelete={traceId => { if (onDeleteTrace(traceId)) buttons.current[index]?.focus(); }} /> : <div className="empty-state">
              <span className="marker" aria-hidden="true">✦</span>
              <h3>{t(title)}</h3>
              <p>{t(description)}</p>
              {name === 'Workflows' && storageError && <p role="status">{t(workshopStorageWarning)}</p>}
              {name === 'Trace' && traceStorageError && <p role="status">{t(traceStorageWarning)}</p>}
            </div>}
          </div>
        ))}
        <div className="chat-divider" role="separator" tabIndex={0} hidden={selected !== 0}
          aria-label={t('Chat composer size')} aria-orientation="horizontal" aria-controls={`${id}-composer`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(composerShare)}
          onPointerDown={startResize} onPointerMove={moveResize}
          onLostPointerCapture={event => { if (drag.current?.pointerId === event.pointerId) drag.current = null; }}
          onKeyDown={resizeWithKey} />
        <form className="composer" id={`${id}-composer`} ref={composer} hidden={selected !== 0} onSubmit={sendMessage}
          style={{ flexGrow: composerShare / 100 }}>
          <div className="composer-row">
            <label className="sr-only" htmlFor={`${id}-message`}>{t('Mission message')}</label>
            <textarea id={`${id}-message`} ref={field} rows={1} placeholder={t('Message Nabu')} value={draft}
              maxLength={MAX_CHAT_INPUT} readOnly={Boolean(pending)} onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }} />
            <button type="submit" disabled={Boolean(pending) || !draft.trim()}>{t('Send')}</button>
          </div>
          {chatError && <p className="chat-error" role="alert">{t(chatError)}</p>}
          <div className="chat-footer">
            <div className="chat-model">
              <label htmlFor={`${id}-model`}>{t('AI model')}</label>
              <select id={`${id}-model`} value={model} onChange={event => setModel(event.target.value)}
                disabled={Boolean(pending) || !catalog?.models.length}>
                <option value="">{catalog === undefined ? t('Default (loading models…)') : catalog === null ? t('Default (model list unavailable)') : defaultLabel}</option>
                {catalog?.models.map(({ id: modelId, name }) => <option key={modelId} value={modelId}>{name}</option>)}
              </select>
            </div>
            <button type="button" disabled={Boolean(pending) || !(transcript.length || draft || chatError)} onClick={startNewChat}>{t('New chat')}</button>
          </div>
        </form>
      </div>
    </section>
  );
}

function RoverWorkspace({ profile }) {
  const { t } = useLocale();
  const simulator = useRef(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simulatorVisited, setSimulatorVisited] = useState(false);
  const [build, setBuild] = useState(defaultBuild);
  const [theme, setThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem('nabu-rover.theme.v1');
      return saved && roverThemes[saved] ? saved : 'industrial';
    } catch { return 'industrial'; }
  });
  const setTheme = (id) => {
    setThemeState(id);
    try { localStorage.setItem('nabu-rover.theme.v1', id); } catch { /* storage unavailable */ }
  };
  const [workshop, setWorkshop] = useState(() => loadWorkshop());
  const { workflows } = workshop;
  const budgetUsd = workshopBudget(workshop);
  const [storageError, setStorageError] = useState(false);
  const [traceHistory, setTraceHistory] = useState(() => loadTraceHistory());
  const [traceStorageError, setTraceStorageError] = useState(false);
  const [taskRecords, setTaskRecords] = useState(() => loadTaskRecords());
  const unsavedTraces = useRef(null);
  const updateTraceHistory = useCallback(update => {
    const history = update(unsavedTraces.current ?? loadTraceHistory());
    try {
      saveTraceHistory(window.localStorage, history);
      unsavedTraces.current = null;
      setTraceStorageError(false);
    } catch {
      unsavedTraces.current = history;
      setTraceStorageError(true);
    }
    setTraceHistory(history);
  }, []);
  const chargeFailure = useRef(null);
  const collectCoinRef = useRef(null);
  const recordRunEnd = useCallback(entry => {
    updateTraceHistory(history => addRunTrace(history, entry));
    if (entry.phase === 'failed') chargeFailure.current?.(entry);
  }, [updateTraceHistory]);

  function deleteTrace(id) {
    if (!window.confirm(t('Delete trace {id}?', { id: `TRACE-${id}` }))) return false;
    updateTraceHistory(history => deleteRunTrace(history, id));
    return true;
  }

  useEffect(() => {
    function syncTrace(event) {
      if (!unsavedTraces.current && (event.key === TRACE_STORAGE_KEY || event.key === null)) setTraceHistory(loadTraceHistory());
    }
    window.addEventListener('storage', syncTrace);
    return () => window.removeEventListener('storage', syncTrace);
  }, []);

  useEffect(() => {
    function syncWorkshop(event) {
      if (!storageError && [WORKSHOP_STORAGE_KEY, WORKFLOW_STORAGE_KEY, null].includes(event.key)) setWorkshop(loadWorkshop());
    }
    window.addEventListener('storage', syncWorkshop);
    return () => window.removeEventListener('storage', syncWorkshop);
  }, [storageError]);

  function persistWorkshop(next) {
    try {
      saveWorkshop(window.localStorage, next);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
    setWorkshop(next);
  }

  function currentWorkshop() {
    return storageError ? workshop : loadWorkshop();
  }

  chargeFailure.current = entry => {
    const current = currentWorkshop();
    const next = chargeFailedRun(current, entry);
    if (next !== current) persistWorkshop(next);
  };
  collectCoinRef.current = coin => {
    const current = currentWorkshop();
    const next = collectCoin(current, coin);
    if (next !== current) persistWorkshop(next);
  };

  useEffect(() => {
    function syncTaskRecords(event) {
      if (event.key === TASK_RECORDS_KEY || event.key === null) setTaskRecords(loadTaskRecords());
    }
    window.addEventListener('storage', syncTaskRecords);
    return () => window.removeEventListener('storage', syncTaskRecords);
  }, []);

  useEffect(() => {
    if (traceStorageError || storageError || !taskRecords.some(record => record.status === 'open')) return;
    const saved = loadTaskRecords();
    const next = verifyInvestigationFixes(saved, workflows, traceHistory.records);
    if (next === saved) return;
    try { window.localStorage.setItem(TASK_RECORDS_KEY, JSON.stringify(next)); }
    catch { return; }
    setTaskRecords(next);
  }, [storageError, taskRecords, traceHistory, traceStorageError, workflows]);

  function getTaskSnapshot(prompt) {
    const records = loadTaskRecords();
    return {
      workflows,
      traces: (unsavedTraces.current ?? loadTraceHistory()).records.map(({ id, startedAt, planetName, locationName, phase, log }) => ({
        id, startedAt, planetName, locationName, phase,
        log: [...log.slice(0, 5), ...log.slice(Math.max(5, log.length - 12))].map(({ time, text, kind }) => ({ time, text: text.slice(0, 450), kind })),
      })),
      records: [...workflows.flatMap(workflow => records.filter(record => record.affected_workflows?.includes(workflow.id)).slice(0, 6))
        .map(record => ({ ...record, summary: record.summary.slice(0, 2500) })), ...researchSnapshot(records, prompt)],
    };
  }

  function saveTaskRecords(records) {
    window.localStorage.setItem(TASK_RECORDS_KEY, JSON.stringify(records));
    setTaskRecords(records);
  }

  function saveTaskResult(result) {
    const trace = result.intent === 'investigation' ? (unsavedTraces.current ?? loadTraceHistory()).records.find(trace =>
      trace.id === result.action.traceId && trace.startedAt === result.action.traceStartedAt) : undefined;
    if (result.intent === 'investigation' && !trace) return 'The trace changed or was deleted. Findings were not saved.';
    try {
      const current = loadTaskRecords();
      const id = result.intent === 'investigation' ? `inv_${crypto.randomUUID().replaceAll('-', '')}` : `research-${crypto.randomUUID()}`;
      const next = storeTaskResult(current, result, id, { trace, workflows: trace ? currentWorkshop().workflows : [] });
      if (next === current) return 'No task record was saved.';
      saveTaskRecords(next);
      return result.intent === 'investigation' ? 'Investigation saved.' : t('Research saved as {id}.', { id: researchReference(id) });
    } catch { return 'Browser storage is unavailable. Findings were not saved.'; }
  }

  function deleteTaskRecord(id) {
    if (!window.confirm(t('Delete this record?'))) return false;
    try { saveTaskRecords(loadTaskRecords().filter(record => record.id !== id)); }
    catch { window.alert(t('Browser storage is unavailable. The record was not deleted.')); return false; }
    return true;
  }

  function applyWorkflow(result) {
    const current = currentWorkshop();
    const next = applyWorkflowTask(current.workflows, result);
    if (next === current.workflows) return 'The workflow changed or could not be edited. Request a new edit.';
    try {
      saveWorkshop(window.localStorage, { ...current, workflows: next });
      setWorkshop({ ...current, workflows: next });
      setStorageError(false);
      return loadTaskRecords().some(record => record.status === 'open' && record.affected_workflows?.includes(result.action.workflowId))
        ? 'Workflow updated. Rerun the corrected build in the original conditions to verify the fix.' : 'Workflow updated.';
    } catch { return 'Browser storage is unavailable. The workflow was not updated.'; }
  }

  function startWorkshopRun(planet, sunPosition, selectedBuild, locationId, start) {
    const current = currentWorkshop();
    const next = prepareWorkshopRun(current, planet, sunPosition, selectedBuild, locationId);
    if (!next || !start()) {
      setWorkshop(current);
      return false;
    }
    if (next !== current || storageError) persistWorkshop(next);
    else setWorkshop(next);
    return true;
  }

  function deleteWorkflow(workflow) {
    const { title } = describePlanetWorkflow(workflow, t);
    if (!window.confirm(t('Delete the {title} workflow?', { title }))) return;
    const current = currentWorkshop();
    persistWorkshop({ ...current, workflows: current.workflows.filter(entry => entry.id !== workflow.id) });
  }

  // Returns an error message, or null once the part is owned (bought now or earlier).
  function buyComponent(part) {
    const current = currentWorkshop();
    if (ownsComponent(current, part.id)) return null;
    const next = purchaseComponent(current, part.id);
    if (!next) return 'Insufficient budget';
    persistWorkshop(next);
    return null;
  }
  return (
    <>
      <div className="shell">
        <aside className="rail" aria-label={t('Simulator launcher')}>
          <button type="button" aria-haspopup="dialog" aria-controls="simulator" aria-expanded={simulatorOpen}
            onClick={() => {
              simulator.current.showModal();
              setSimulatorVisited(true);
              setSimulatorOpen(true);
            }}>{t('Simulator')}</button>
        </aside>
        <main className="workspace">
          <Workshop build={build} setBuild={setBuild} theme={theme} setTheme={setTheme} budgetUsd={budgetUsd} storageError={storageError} plate={profile.name}
            workshop={workshop} onBuy={buyComponent} />
          <Chat profile={profile} workflows={workflows} storageError={storageError} onDeleteWorkflow={deleteWorkflow}
            traceRecords={traceHistory.records} onDeleteTrace={deleteTrace} traceStorageError={traceStorageError} taskRecords={taskRecords}
            getTaskSnapshot={getTaskSnapshot} onTaskRecord={saveTaskResult} onApplyWorkflow={applyWorkflow} onDeleteTaskRecord={deleteTaskRecord} />
        </main>
      </div>
      <dialog id="simulator" className="simulator" ref={simulator} aria-labelledby="simulator-title"
        onClose={event => { if (event.target === event.currentTarget) setSimulatorOpen(false); }}>
        <div className="drawer">
          <header className="drawer-heading">
            <div><p className="eyebrow">{t('03 / Test range')}</p><h2 id="simulator-title">{t('Simulator')}</h2></div>
            <form method="dialog"><button type="submit" autoFocus>{t('Close')}</button></form>
          </header>
          {simulatorVisited && <Simulator build={build} visible={simulatorOpen} theme={theme} setTheme={setTheme} plate={profile.name}
            workflows={workflows} budgetUsd={budgetUsd} onStartRun={startWorkshopRun} onRunEnded={recordRunEnd} onCoin={(planetName, distance) => collectCoinRef.current?.({ planetName, distance })} />}
        </div>
      </dialog>
    </>
  );
}

function App() {
  const { t } = useLocale();
  const [profile, setProfile] = useState(null);
  const [checking, setChecking] = useState(true);
  const [logoutError, setLogoutError] = useState(false);
  const sessionCheck = useRef(null);

  useEffect(() => {
    async function checkSession() {
      sessionCheck.current?.abort();
      const controller = new AbortController();
      sessionCheck.current = controller;
      const saved = await restoreMissionProfile(loadMissionProfile(), { signal: controller.signal });
      if (!controller.signal.aborted) {
        setProfile(saved);
        setChecking(false);
      }
    }
    function syncProfile(event) {
      if (event.key === PROFILE_STORAGE_KEY || event.key === null) void checkSession();
    }
    void checkSession();
    window.addEventListener('storage', syncProfile);
    return () => {
      sessionCheck.current?.abort();
      window.removeEventListener('storage', syncProfile);
    };
  }, []);

  function updateProfile(next) {
    sessionCheck.current?.abort();
    setProfile(next);
  }

  async function logOut() {
    try {
      updateProfile(await signOutOfMission(profile));
      setLogoutError(false);
    } catch {
      setLogoutError(true);
    }
  }

  return (
    <>
      <header className="masthead">
        <div className="brand"><span className="marker" aria-hidden="true">✦</span> Nabu Rover</div>
        <div className="masthead-actions">
          <LanguageMenu />
          {profile?.signedIn && <details className="profile-menu">
            <summary className="status">{t(profile.role)}</summary>
            <div className="profile-menu-content">
              <p>{profile.name}</p>
              <button type="button" onClick={logOut}>{t('Log out')}</button>
              {logoutError && <p className="profile-error" role="alert">{t('Could not log out. Check your connection and try again.')}</p>}
            </div>
          </details>}
        </div>
      </header>
      {checking ? <main className="welcome" role="status">{t('Checking mission access…')}</main> : profile?.signedIn ? <RoverWorkspace profile={profile} /> :
        <Welcome key={profile ? 'saved' : 'new'} profile={profile} onSignIn={updateProfile} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<LocaleProvider><App /></LocaleProvider>);

