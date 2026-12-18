import { MAX_SPEED } from './rover-run.js';

export function createSimulatorAudio(hasThrusters) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  // Fade both ends of a long noise loop so the loop point is inaudible.
  const buffer = context.createBuffer(1, context.sampleRate * 7, context.sampleRate);
  const samples = buffer.getChannelData(0);
  const fade = context.sampleRate * 0.17;
  let noise = 0;
  for (let i = 0; i < samples.length; i++) {
    noise = noise * 0.93 + (Math.random() * 2 - 1) * 0.07;
    samples[i] = noise * Math.min(1, i / fade, (samples.length - 1 - i) / fade);
  }
  const wind = context.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  const windFilter = context.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 470;
  windFilter.Q.value = 0.48;
  const windGain = context.createGain();
  windGain.gain.value = 0;
  wind.connect(windFilter).connect(windGain).connect(master);

  const motor = context.createOscillator();
  motor.type = hasThrusters ? 'sine' : 'triangle';
  const harmonic = context.createOscillator();
  harmonic.type = hasThrusters ? 'triangle' : 'sine';
  const harmonicGain = context.createGain();
  harmonicGain.gain.value = 0.23;
  const engineFilter = context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 250;
  const engineGain = context.createGain();
  engineGain.gain.value = 0.065;
  motor.frequency.value = hasThrusters ? 75 : 44;
  harmonic.frequency.value = motor.frequency.value * 2;
  motor.connect(engineFilter).connect(engineGain).connect(master);
  harmonic.connect(harmonicGain).connect(engineFilter);

  for (const source of [wind, motor, harmonic]) source.start();

  let enabled = false;
  function applyVisibility() {
    master.gain.setTargetAtTime(enabled && !document.hidden ? 0.72 : 0, context.currentTime, 0.035);
  }
  document.addEventListener('visibilitychange', applyVisibility);

  return {
    unlock() { return context.resume(); },
    coin() {
      const start = context.currentTime;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.35, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      gain.connect(master);
      for (const [frequency, offset] of [[988, 0], [1319, 0.09]]) {
        const tone = context.createOscillator();
        tone.type = 'square';
        tone.frequency.value = frequency;
        tone.connect(gain);
        tone.start(start + offset);
        tone.stop(start + 0.46);
      }
    },
    beep(go = false) {
      const start = context.currentTime;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = 'sine';
      tone.frequency.value = go ? 880 : 440;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + (go ? 0.6 : 0.22));
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + 0.65);
    },
    crash(volume = 1, heavy = true) {
      const start = context.currentTime;
      const level = Math.min(1, Math.max(0, volume));
      const length = heavy ? 0.7 : 0.45;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.8 * level + 0.0001, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(heavy ? 2600 : 1800, start);
      filter.frequency.exponentialRampToValueAtTime(220, start + length);
      const burst = context.createBufferSource();
      burst.buffer = buffer;
      burst.connect(filter).connect(gain).connect(context.destination);
      burst.start(start, Math.random() * 5);
      burst.stop(start + length);
      // Low thud plus a metallic clank.
      for (const [type, from, to, peak] of [['sine', heavy ? 120 : 160, 40, 0.9], ['square', heavy ? 340 : 480, 190, 0.25]]) {
        const tone = context.createOscillator();
        const toneGain = context.createGain();
        tone.type = type;
        tone.frequency.setValueAtTime(from, start);
        tone.frequency.exponentialRampToValueAtTime(to, start + length * 0.6);
        toneGain.gain.setValueAtTime(peak * level + 0.0001, start);
        toneGain.gain.exponentialRampToValueAtTime(0.0001, start + length * 0.6);
        tone.connect(toneGain).connect(context.destination);
        tone.start(start);
        tone.stop(start + length);
      }
    },
    setEnabled(value) {
      if (enabled === value) return;
      enabled = value;
      applyVisibility();
    },
    update(speed, turbulence, pressure) {
      const now = context.currentTime;
      const pace = Math.min(1, Math.max(0, speed / MAX_SPEED));
      const gust = Math.min(1, Math.max(0, turbulence / 2));
      const density = Math.min(1, Math.sqrt(Math.max(0, pressure) / 101.3));
      const pitch = (hasThrusters ? 75 : 44) + pace * (hasThrusters ? 155 : 109);
      motor.frequency.setTargetAtTime(pitch, now, 0.075);
      harmonic.frequency.setTargetAtTime(pitch * (hasThrusters ? 2.45 : 2.02), now, 0.075);
      engineFilter.frequency.setTargetAtTime(190 + pace * 670, now, 0.12);
      engineGain.gain.setTargetAtTime(0.065 + pace * 0.065, now, 0.12);
      windFilter.frequency.setTargetAtTime(390 + pace * 510 + gust * 220, now, 0.2);
      windGain.gain.setTargetAtTime(density * (0.18 + pace * 0.13 + gust * 0.13), now, 0.2);
    },
    dispose() {
      document.removeEventListener('visibilitychange', applyVisibility);
      for (const source of [wind, motor, harmonic]) source.stop();
      void context.close().catch(() => {});
    },
  };
}
