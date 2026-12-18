import React, { useEffect, useRef, useState } from 'react';
import { PASS_DISTANCE } from './rover-run.js';
import { createSimulatorAudio } from './simulator-audio.js';
import { captureBuild, usesThrusters } from './build-compatibility.js';
import { RoverThemes } from './WorkshopRover.jsx';
import { buildParts } from './simulation-workflows.js';
import { DEFAULT_SUN_POSITION, describeSunPosition, getSunPosition, sunPositions } from './solar-conditions.js';
import { getPlanetLocation, getPlanetLocations } from './planet-locations.js';
import { getWorkflowFuelCost } from './workshop-budget.js';
import { useLocale } from './Locale.jsx';

const planets = Object.values(import.meta.glob('../planets/*.json', { eager: true, import: 'default' }))
  .sort((a, b) => a.order - b.order);

const driveKeys = new Map(Object.entries({
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'reverse', ArrowDown: 'reverse',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'hover',
}));

function DriveButton({ action, onInput, disabled, firing, shortcut, children }) {
  return (
    <button type="button" aria-keyshortcuts={shortcut} className={firing ? 'firing' : undefined} disabled={disabled}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onInput(`pointer:${event.pointerId}`, action);
      }}
      onLostPointerCapture={event => onInput(`pointer:${event.pointerId}`)}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) onInput(`button:${action}`, action);
      }}
      onKeyUp={event => {
        if (event.key === 'Enter' || event.key === ' ') onInput(`button:${action}`);
      }}
      onBlur={() => onInput(`button:${action}`)}>{children}</button>
  );
}

function Cockpit({ telemetry, planetName, flight, hasThrusters, drive, onRestart, muted, onToggleSound, blocked, logRef, logMaximized, setLogMaximized, onInput, theme, setTheme }) {
  const { t, formatLocale } = useLocale();
  const { distance, elapsed, speed, altitude, temperature, pressure, radiation, turbulence, phase, log, boosting, hovering } = telemetry;
  const running = phase === 'running';
  const seconds = Math.floor(elapsed);
  const elapsedLabel = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const followLog = useRef(true);
  useEffect(() => {
    if (followLog.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log, logMaximized, logRef]);

  const metrics = [
    ['Speed', `${(Math.abs(speed) * 3.6).toFixed(0)} km/h${speed < -0.1 ? ' (R)' : ''}`], [flight ? 'Above cloud datum' : 'Altitude', `${altitude.toFixed(1)} m`],
    ['Outside temperature', `${temperature.toFixed(1)} °C`], ['Ambient pressure', `${pressure.toFixed(1)} kPa`],
    ['Radiation', `${radiation.toFixed(2)} µSv/h`], ['Turbulence', `${turbulence.toFixed(1)} m/s`],
  ];
  return (
    <div className="cockpit" inert={blocked}>
      <div className="cockpit-telemetry" aria-label={t('Cockpit telemetry')} inert={logMaximized}>
        <div className="distance-display">
          <label htmlFor="range-distance">{t('Distance traveled')}</label>
          <strong>{Math.floor(distance).toLocaleString(formatLocale)} <small>/ {PASS_DISTANCE.toLocaleString(formatLocale)} m</small></strong>
          <progress id="range-distance" value={distance} max={PASS_DISTANCE} />
          <span role="status">{t({ ready: 'Awaiting start', running: 'Test target: 1 km', passed: 'Build passed on {planet}',
            failed: 'Run failed — see the log', ended: 'Simulation ended without a pass' }[phase], { planet: t(planetName) })}</span>
        </div>
        <div className="elapsed-display"><span>{t('Time elapsed')}</span><strong>{elapsedLabel}</strong></div>
        <dl>{metrics.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
      </div>
      <section className={`cockpit-log${logMaximized ? ' is-maximized' : ''}`} aria-labelledby="run-log-title" onKeyDown={event => {
        if (event.key === 'Escape' && logMaximized) {
          event.preventDefault();
          setLogMaximized(false);
        }
      }}>
        <header className="cockpit-log-heading">
          <h4 id="run-log-title">{t('Simulation log')}</h4>
          <button type="button" className="log-size-toggle" aria-controls="run-log-entries" aria-expanded={logMaximized}
            aria-label={t(logMaximized ? 'Restore simulation log size' : 'Maximize simulation log')}
            title={t(logMaximized ? 'Restore log size' : 'Maximize log')} onClick={() => setLogMaximized(!logMaximized)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={logMaximized ? 'M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5' : 'M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5'} />
            </svg>
          </button>
        </header>
        <ol id="run-log-entries" ref={logRef} tabIndex={0} aria-labelledby="run-log-title" onScroll={event => {
          const el = event.currentTarget;
          followLog.current = el.scrollHeight - el.scrollTop - el.clientHeight < 4;
        }}>
          {log.map(({ time, text }, index) => <li key={index}><time>{Math.floor(time)}s</time> {text}</li>)}
        </ol>
      </section>
      <section className="cockpit-controls" aria-label={t('Rover controls')} inert={logMaximized}>
        <div className="cockpit-buttons">
          {[['left', 'A', 'Left'], ['right', 'D', 'Right'], ['forward', 'W', 'Drive'], ['reverse', 'S', 'Reverse']].map(([action, shortcut, label]) => (
            <DriveButton key={action} action={action} shortcut={shortcut} disabled={!running} onInput={onInput}>{t(label)}</DriveButton>
          ))}
        </div>
        <div className="thruster-controls">
          <DriveButton action="boost" shortcut="Shift" disabled={!running} onInput={onInput} firing={boosting}>{t('Rear Boost [Shift]')}</DriveButton>
          <DriveButton action="hover" shortcut="Space" disabled={!running || !hasThrusters} onInput={onInput} firing={hovering}>{t('Hover Jets [Space]')}</DriveButton>
        </div>
        <p className="control-hint">{t('Drag to orbit · Scroll to zoom')}{!hasThrusters && ` · ${t('Hover requires thrusters')}`}</p>
        <RoverThemes theme={theme} setTheme={setTheme} />
        <div className="control-footer">
          {flight && hasThrusters && <>
            <button type="button" disabled={!running} onClick={() => drive.current?.lift(1)}>{t('Climb')}</button>
            <button type="button" disabled={!running} onClick={() => drive.current?.lift(-1)}>{t('Descend')}</button>
          </>}
          <button type="button" aria-label={t('Simulator sound')} aria-pressed={!muted} onClick={onToggleSound}>
            {t(muted ? 'Sound off' : 'Sound on')}</button>
          <button type="button" aria-keyshortcuts="Y" disabled={!running} onClick={() => drive.current?.end()}>{t('End run')}</button>
          <button type="button" onClick={onRestart}>{t('Restart run')}</button></div>
      </section>
    </div>
  );
}

function SetupContent({ children }) {
  return <div className="setup-scroll"><div className="setup-content">{children}</div></div>;
}

function SetupNavigation({ onBack, onContinue, disabled, label = 'Next' }) {
  const { t } = useLocale();
  return (
    <nav className="setup-navigation" aria-label={t('Simulation setup navigation')}>
      <button type="button" onClick={onBack} disabled={!onBack}>{t('Back')}</button>
      <button type="button" onClick={onContinue} disabled={disabled}>{t(label)}</button>
    </nav>
  );
}

function PlanetViewport({ planet, location, build, sunPosition, plate, started, fuelCost, budgetUsd, onCoin, onStart, onRunEnded, onBack, onRestart, setupHeading, visible, muted, setMuted, theme, setTheme }) {
  const { t, money, formatLocale } = useLocale();
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const coinHandler = useRef(null);
  coinHandler.current = distance => {
    if (!mutedRef.current) sound.current?.coin();
    onCoin?.(distance);
  };
  const collisionHandler = useRef(null);
  collisionHandler.current = ({ kind, volume }) => {
    if (!mutedRef.current) sound.current?.crash(volume, kind === 'player');
  };
  const [countdown, setCountdown] = useState(null);
  const countdownHandler = useRef(null);
  countdownHandler.current = value => {
    setCountdown(value);
    if (value !== null && !mutedRef.current) sound.current?.beep(value === 0);
  };
  const { environment, name } = planet;
  const hasFuelPrice = Number.isSafeInteger(fuelCost);
  const canAfford = hasFuelPrice && (fuelCost === 0 || fuelCost <= budgetUsd);
  const hasThrusters = usesThrusters(build);
  const viewport = useRef(null);
  const drive = useRef(null);
  const dialogAction = useRef(null);
  const logRef = useRef(null);
  const sound = useRef(null);
  const inputs = useRef(new Map());
  const [status, setStatus] = useState({ kind: 'loading' });
  const statusText = status.kind === 'loading' ? t('Loading {planet} test range…', { planet: t(name) }) : t(status.text ?? '');
  const [telemetry, setTelemetry] = useState(null);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [logMaximized, setLogMaximized] = useState(false);

  useEffect(() => {
    const canvasHost = viewport.current;
    const controller = new AbortController();
    const reportError = error => {
      if (!controller.signal.aborted) setStatus({ kind: 'error', text: error.message });
    };

    async function load() {
      if (!navigator.gpu) throw new Error('WebGPU is unavailable. Use a WebGPU-enabled browser on localhost or HTTPS.');
      const { mountPlanet } = await import('./earth.js');
      if (controller.signal.aborted) return;
      const session = await mountPlanet(canvasHost, environment, {
        signal: controller.signal, reportError, build, sunPosition, planetName: name, location, onRunEnded, plate,
        onCoin: distance => coinHandler.current?.(distance),
        onCollision: event => collisionHandler.current?.(event),
        onCountdown: value => countdownHandler.current?.(value),
        onUpdate: snapshot => { if (!controller.signal.aborted) setTelemetry(snapshot); },
      });
      if (controller.signal.aborted) session?.dispose();
      else if (session) {
        drive.current = session;
        setStatus({ kind: 'ready' });
      }
    }

    load().catch(reportError);
    return () => {
      controller.abort();
      drive.current?.dispose();
      drive.current = null;
    };
  }, [environment, build, sunPosition, name, location, onRunEnded, plate]);

  const phase = telemetry?.phase;
  const outcome = { passed: 'Build passed', failed: 'Run failed', ended: 'Run ended without a pass' }[phase];
  const showResult = status.kind === 'ready' && !!outcome && !resultDismissed;
  useEffect(() => { if (status.kind === 'ready') drive.current?.setTheme(theme); }, [status.kind, theme]);
  useEffect(() => () => {
    sound.current?.dispose();
    sound.current = null;
  }, []);

  const canPlaySound = visible && status.kind === 'ready' && phase === 'running' && !muted;
  const speed = telemetry?.speed;
  const turbulence = telemetry?.turbulence;
  const pressure = telemetry?.pressure;
  useEffect(() => {
    sound.current?.setEnabled(canPlaySound);
    if (canPlaySound) sound.current?.update(Math.abs(speed), turbulence, pressure);
  }, [canPlaySound, speed, turbulence, pressure]);

  function unlockSound() {
    try {
      sound.current ??= createSimulatorAudio(hasThrusters);
      void sound.current?.unlock().catch(() => {});
    } catch {
      // Audio output is optional; the simulator can still be driven silently.
    }
  }

  function toggleSound() {
    if (muted && phase === 'running') unlockSound();
    setMuted(!muted);
  }

  useEffect(() => {
    if (visible && showResult) dialogAction.current?.focus();
  }, [visible, showResult]);

  function updateInput(source, action) {
    if (action) inputs.current.set(source, action);
    else inputs.current.delete(source);
    const active = new Set(inputs.current.values());
    drive.current?.setControls({ throttle: Number(active.has('forward')) - Number(active.has('reverse')),
      turn: Number(active.has('left')) - Number(active.has('right')), boost: active.has('boost'), hover: active.has('hover') });
  }

  useEffect(() => {
    if (!visible || logMaximized || phase !== 'running' || status.kind !== 'ready') return;
    function keyDown(event) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return;
      if (event.code === 'KeyY') {
        event.preventDefault();
        drive.current?.end();
        return;
      }
      const action = driveKeys.get(event.code);
      if (!action || (action === 'hover' && (!hasThrusters || event.target.matches?.('button:focus-visible')))) return;
      event.preventDefault();
      if (!event.repeat && !document.hidden) updateInput(event.code, action);
    }
    function keyUp(event) {
      if (!inputs.current.has(event.code)) return;
      event.preventDefault();
      updateInput(event.code);
    }
    const clear = () => { inputs.current.clear(); drive.current?.setControls(); };
    const onVisibility = () => { if (document.hidden) clear(); };
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onVisibility);
      clear();
    };
  }, [visible, logMaximized, phase, status.kind, hasThrusters]);

  function restart() {
    drive.current?.end();
    onRestart();
  }

  return (
    <>
      {started && <div className="planet-toolbar">
        <button type="button" onClick={restart}>{t('New simulation')}</button>
        <h3 id="simulation-step-heading">{t(name)} / {t(location.name)}</h3>
      </div>}
      {!started && <>
        <SetupContent>
          {setupHeading}
          <section className="cockpit-briefing setup-briefing" aria-label={t('Driving instructions')}>
            <p>{t(name)} · {t(location.name)}</p>
            <p>{describeSunPosition(getSunPosition(sunPosition), t)}</p>
            <p>{t('Travel 1 km without damaging the rover.')}</p>
            <p>{t(!hasFuelPrice ? 'No fuel price is available for this build.' : fuelCost === 0 ?
              'No fuel charge: this planet already has a saved workflow.' :
              'Fuel charge for a new workflow: {cost}. Budget: {budget}.', { cost: money(fuelCost), budget: money(budgetUsd) })}</p>
            {hasFuelPrice && !canAfford && <p role="status">{t('Not enough budget to start a new workflow. Select a lower-priced fuel in the Workshop or reuse a saved planet workflow.')}</p>}
            {environment.flight && <p>{t('This range starts above the clouds. The hazardous layer begins at {altitude} m above the cloud datum.', { altitude: environment.flight.minAltitude })}</p>}
            <dl>
              <div><dt><kbd>W / S</kbd></dt><dd>{t('Drive forward / reverse')}</dd></div>
              <div><dt><kbd>A / D</kbd></dt><dd>{t('Steer left / right')}</dd></div>
              <div><dt><kbd>Shift</kbd></dt><dd>{t('Rear boost')}</dd></div>
              <div><dt><kbd>Space</kbd></dt><dd>{t(hasThrusters ? 'Hover jets' : 'Hover jets (requires thrusters)')}</dd></div>
              <div><dt><kbd>Y</kbd></dt><dd>{t('End run')}</dd></div>
            </dl>
            <p>{t('Drag to orbit the camera. Scroll to zoom.')}</p>
            {status.kind !== 'ready' && <p role="status">{statusText}</p>}
          </section>
        </SetupContent>
        <SetupNavigation label="Start" onBack={onBack} disabled={!canAfford || status.kind !== 'ready' || phase !== 'ready'} onContinue={() => {
          if (!onStart(() => drive.current?.start())) return;
          if (!muted) unlockSound();
          requestAnimationFrame(() => {
            if (!dialogAction.current) logRef.current?.focus();
          });
        }} />
      </>}
      <div className="planet-viewport" hidden={!started} data-flight-state={outcome ? phase : started ? 'launch' : undefined}>
        <div className="canvas-host" ref={viewport} inert={logMaximized || showResult} />
        <p className="viewport-overlay" role="status" hidden={status.kind === 'ready'}>{statusText}</p>
        {countdown !== null && !showResult && (
          <p className="start-countdown" role="status" aria-live="assertive" key={countdown}>{countdown === 0 ? t('GO!') : countdown}</p>
        )}
        {started && status.kind === 'ready' && telemetry && (
          <Cockpit telemetry={telemetry} planetName={name} flight={environment.flight} hasThrusters={hasThrusters} drive={drive} onRestart={restart}
            muted={muted} onToggleSound={toggleSound} blocked={showResult} logRef={logRef}
            logMaximized={logMaximized} setLogMaximized={setLogMaximized} onInput={updateInput} theme={theme} setTheme={setTheme} />
        )}
        {showResult && (
          <div className="cockpit-overlay">
            <section className="cockpit-briefing cockpit-result" role="dialog" aria-labelledby="result-title">
              <p className="eyebrow">{t('Simulation result')}</p>
              <h4 id="result-title">{t(outcome)}</h4>
              <p>{t('{distance} / {target} m traveled · {seconds} s elapsed', { distance: Math.floor(telemetry.distance).toLocaleString(formatLocale),
                target: PASS_DISTANCE.toLocaleString(formatLocale), seconds: Math.floor(telemetry.elapsed) })}</p>
              <dl>
                <div><dt>{t('Reason')}</dt><dd>{telemetry.log.findLast(entry => entry.kind === 'result')?.text}</dd></div>
                <div><dt>{t('Environment log')}</dt><dd>
                  <p>{telemetry.log.find(entry => entry.kind === 'environment')?.text}</p>
                  <p>{telemetry.log.findLast(entry => entry.kind === 'environment')?.text}</p>
                </dd></div>
              </dl>
              <div className="result-actions">
                <button type="button" ref={dialogAction} onClick={() => {
                  setResultDismissed(true);
                  requestAnimationFrame(() => logRef.current?.focus());
                }}>{t('View run log')}</button>
                <button type="button" onClick={restart}>{t('Restart run')}</button>
              </div>
            </section>
          </div>
        )}
      </div>
    </>
  );
}

const setupSteps = ['Planet', 'Location', 'Sun position', 'Components', 'Start'];
const finalStep = setupSteps.length - 1;

export default function Simulator({ build, visible, theme, setTheme, plate, workflows, budgetUsd, onStartRun, onRunEnded, onCoin }) {
  const { t } = useLocale();
  const [step, setStep] = useState(0);
  const [planet, setPlanet] = useState(null);
  const [location, setLocation] = useState(null);
  const [sunPosition, setSunPosition] = useState(DEFAULT_SUN_POSITION);
  const [reviewedBuild, setReviewedBuild] = useState(null);
  const [workflowBuild, setWorkflowBuild] = useState(null);
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const heading = useRef(null);

  useEffect(() => {
    if (visible && !started) heading.current?.focus();
  }, [visible, step, started]);

  function newRun() {
    setStarted(false);
    setStep(0);
    setPlanet(null);
    setLocation(null);
    setReviewedBuild(null);
    setWorkflowBuild(null);
    setSunPosition(DEFAULT_SUN_POSITION);
  }

  const titles = ['Choose a planet', 'Choose a location', 'Select Sun position', 'Review rover components', 'Rover controls'];
  const setupHeading = <h3 id="simulation-step-heading" ref={heading} tabIndex={-1}>{t(titles[step])}</h3>;
  const goBack = () => setStep(step - 1);
  function loadWorkflow(entry, workflow) {
    const savedLocation = getPlanetLocation(entry.id, workflow.locationId) ?? null;
    const savedBuild = workflow.build ? captureBuild(workflow.build) : null;
    setPlanet(entry);
    setLocation(savedLocation);
    setSunPosition(workflow.sunPosition ?? DEFAULT_SUN_POSITION);
    setWorkflowBuild(savedBuild);
    setReviewedBuild(savedLocation ? savedBuild ?? captureBuild(build) : null);
    setStep(savedLocation ? 3 : 1);
  }

  return (
    <section className={`planet-detail ${started ? 'simulation-run' : 'simulation-setup'}${step === 0 ? ' planet-selection' : ''}`} aria-labelledby="simulation-step-heading">
      {!started && <ol className="setup-steps" aria-label={t('Simulation setup steps')}>
        {setupSteps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}>
          <span>{index + 1}</span>{t(label)}
        </li>)}
      </ol>}
      {step < finalStep && <>
        <SetupContent key={step}>
          {setupHeading}
          {step === 0 && <>
            {budgetUsd <= 0 && <p role="status" className="planet-intro">{t('The budget is spent. You can only load a saved planet workflow.')}</p>}
            <ul className="planet-grid">
              {planets.map(entry => {
                const workflow = workflows.find(saved => saved.planetId === entry.id);
                return <li className="planet-card" key={entry.id}>
                  <button type="button" className="planet-select" data-planet={entry.id} aria-pressed={planet?.id === entry.id}
                    disabled={budgetUsd <= 0 && !workflow}
                    onClick={() => {
                      if (planet?.id !== entry.id) setLocation(null);
                      setPlanet(entry);
                      setWorkflowBuild(null);
                    }}>
                    <span className="planet-orb" aria-hidden="true" style={{ '--planet-color': entry.color }} />
                    <strong>{t(entry.name)}</strong>
                    <span>{t(entry.description)}</span>
                    <small className="planet-ready">{t(entry.environment.flight ? 'Atmospheric range' : 'Surface range')}</small>
                  </button>
                  <button type="button" className="load-saved-workflow" disabled={!workflow}
                    aria-label={t('Load workflow for {planet}', { planet: t(entry.name) })}
                    onClick={() => loadWorkflow(entry, workflow)}>{t('Load workflow')}</button>
                </li>;
              })}
            </ul>
          </>}
          {step === 1 && <div className="setup-card">
            <fieldset className="setup-options">
              <legend>{t('Locations on {planet}', { planet: t(planet.name) })}</legend>
              <p className="planet-intro">{t('The location and Sun position set the outside temperature. The test range stays the same.')}</p>
              {getPlanetLocations(planet.id).map(site => (
                <label key={site.id}>
                  <input type="radio" name="simulation-location" value={site.id} checked={location?.id === site.id}
                    onChange={() => setLocation(site)} />
                  <span>{t(site.name)}</span>
                </label>
              ))}
            </fieldset>
          </div>}
          {step === 2 && <div className="setup-card">
            <fieldset className="setup-options">
              <legend>{t('Sun position at {location}', { location: t(location.name) })}</legend>
              <p id="sun-position-hint" className="planet-intro">{t('Elevation is relative to the local horizon. The position stays fixed during the run.')}</p>
              {sunPositions.map(position => (
                <label key={position.id}>
                  <input type="radio" name="sun-position" value={position.id} checked={sunPosition === position.id}
                    onChange={() => setSunPosition(position.id)} aria-describedby="sun-position-hint" />
                  <span><strong>{describeSunPosition(position, t)}</strong><small>{t(position.description)}</small></span>
                </label>
              ))}
            </fieldset>
          </div>}
          {step === 3 && <div className="setup-card">
            <p className="planet-intro">{t('These are the components that will be used in the {planet} run.', { planet: t(planet.name) })}</p>
            <dl className="component-list">
              {buildParts(reviewedBuild).map(({ group, name }) => <div key={group}><dt>{t(group)}</dt><dd>{t(name)}</dd></div>)}
            </dl>
          </div>}
        </SetupContent>
        <SetupNavigation onBack={step > 0 ? goBack : undefined} disabled={(step === 0 && !planet) || (step === 1 && !location)} onContinue={() => {
          if (step === 2) setReviewedBuild(workflowBuild ?? captureBuild(build));
          setStep(step + 1);
        }} />
      </>}
      {step === finalStep && <PlanetViewport planet={planet} location={location} build={reviewedBuild} visible={visible} sunPosition={sunPosition} plate={plate}
        started={started} budgetUsd={budgetUsd} fuelCost={getWorkflowFuelCost(workflows, planet.id, reviewedBuild.fuel)}
        onCoin={distance => onCoin?.(planet.name, distance)}
        onStart={start => {
          if (!onStartRun(planet, sunPosition, reviewedBuild, location.id, start)) return false;
          setStarted(true);
          return true;
        }}
        onRunEnded={onRunEnded} muted={muted} setMuted={setMuted} theme={theme} setTheme={setTheme} onRestart={newRun} onBack={goBack} setupHeading={setupHeading} />}
    </section>
  );
}
