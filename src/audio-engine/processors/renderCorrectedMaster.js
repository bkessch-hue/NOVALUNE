import { analyzeAudioBuffer } from "../analyzer/analyzeAudioBuffer.js";
import { encodeWav } from "../export/encodeWav.js";
import { applyFinalLimiter } from "../mastering/finalLimiter.js";

function dbToGain(db) {
  return 10 ** (db / 20);
}

function mapFilterType(type) {
  const filters = {
    highpass: "highpass",
    low_shelf: "lowshelf",
    high_shelf: "highshelf",
    bell: "peaking",
    notch: "notch"
  };

  return filters[type] || "peaking";
}

function connectNode(previous, next) {
  previous.connect(next);
  return next;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createBufferCopy(context, audioBuffer) {
  const copy = context.createBuffer(audioBuffer.numberOfChannels, audioBuffer.length, audioBuffer.sampleRate);

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    copy.copyToChannel(audioBuffer.getChannelData(channel), channel);
  }

  return copy;
}

function applyNoiseGate(audioBuffer, gate) {
  if (!gate?.enabled) return { gatedSampleCount: 0, mode: "disabled" };

  const threshold = dbToGain(gate.thresholdDb);
  const reduction = 0.35;
  let gatedSampleCount = 0;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      if (Math.abs(samples[index]) < threshold) {
        samples[index] *= reduction;
        gatedSampleCount += 1;
      }
    }
  }

  return { gatedSampleCount, mode: "sample_reduction" };
}

function applyStereoCorrections(audioBuffer, stereo) {
  if (!stereo?.enabled || audioBuffer.numberOfChannels < 2) {
    return { mode: "disabled", widthChange: 0, balanceCorrection: 0, normalizationGain: 1 };
  }

  const left = audioBuffer.getChannelData(0);
  const right = audioBuffer.getChannelData(1);
  const widthScalar = clamp(1 + (stereo.widthChange || 0), 0.85, 1.15);
  const balanceCorrection = clamp(stereo.balanceCorrection || 0, -0.12, 0.12);
  const leftGain = clamp(1 + balanceCorrection, 0.88, 1.12);
  const rightGain = clamp(1 - balanceCorrection, 0.88, 1.12);
  let maxPeak = 0;

  for (let index = 0; index < audioBuffer.length; index += 1) {
    const mid = (left[index] + right[index]) * 0.5;
    const side = (left[index] - right[index]) * 0.5 * widthScalar;
    left[index] = (mid + side) * leftGain;
    right[index] = (mid - side) * rightGain;
    maxPeak = Math.max(maxPeak, Math.abs(left[index]), Math.abs(right[index]));
  }

  const normalizationGain = maxPeak > 0.999 ? 0.999 / maxPeak : 1;
  if (normalizationGain < 1) {
    for (let index = 0; index < audioBuffer.length; index += 1) {
      left[index] *= normalizationGain;
      right[index] *= normalizationGain;
    }
  }

  return {
    mode: "mid_side_balance",
    widthChange: stereo.widthChange || 0,
    balanceCorrection,
    normalizationGain
  };
}

function applySaturation(audioBuffer, saturation) {
  if (!saturation?.enabled || !(saturation.driveDb > 0)) return { mode: "disabled", driveDb: 0, mix: 0 };

  const drive = dbToGain(clamp(saturation.driveDb, 0, 12));
  const mix = clamp(saturation.mix ?? 0.35, 0, 1);
  let maxPeak = 0;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      const dry = samples[index];
      const wet = Math.tanh(dry * drive) / Math.tanh(drive);
      samples[index] = dry * (1 - mix) + wet * mix;
      maxPeak = Math.max(maxPeak, Math.abs(samples[index]));
    }
  }

  return { mode: "tanh_parallel", driveDb: saturation.driveDb, mix, maxPeak };
}

function applyClipper(audioBuffer, clipper) {
  if (!clipper?.enabled) return { mode: "disabled", ceilingDb: null, clippedSamples: 0 };

  const ceiling = dbToGain(clipper.ceilingDb ?? -0.8);
  const softness = clamp(clipper.softness ?? 0.45, 0.05, 0.95);
  let clippedSamples = 0;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      const sample = samples[index];
      const absolute = Math.abs(sample);
      if (absolute > ceiling) clippedSamples += 1;
      const shaped = Math.tanh(sample / Math.max(0.0001, ceiling * softness)) * ceiling;
      samples[index] = absolute > ceiling * softness ? shaped : sample;
    }
  }

  return { mode: "soft_clip", ceilingDb: clipper.ceilingDb ?? -0.8, clippedSamples };
}

function applyAutomation(audioBuffer, automation) {
  if (!automation?.enabled) return { mode: "disabled", gainStartDb: 0, gainEndDb: 0 };

  const startGainDb = clamp(automation.gainStartDb ?? 0, -6, 6);
  const endGainDb = clamp(automation.gainEndDb ?? 0, -6, 6);

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      const progress = samples.length > 1 ? index / (samples.length - 1) : 0;
      samples[index] *= dbToGain(startGainDb + (endGainDb - startGainDb) * progress);
    }
  }

  return { mode: "linear_gain_curve", gainStartDb: startGainDb, gainEndDb: endGainDb };
}

export async function renderCorrectedMaster(audioBuffer, plan, options = {}) {
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  if (!OfflineContext) {
    throw new Error("This browser does not support OfflineAudioContext, which is required for rendering corrected audio.");
  }

  const context = new OfflineContext(audioBuffer.numberOfChannels, audioBuffer.length, audioBuffer.sampleRate);
  const source = context.createBufferSource();
  source.buffer = createBufferCopy(context, audioBuffer);

  let current = source;
  const inputGain = context.createGain();
  inputGain.gain.value = dbToGain(plan.gain.inputTrimDb || 0);
  current = connectNode(current, inputGain);

  for (const move of plan.eq.filter((item) => item.enabled)) {
    const filter = context.createBiquadFilter();
    filter.type = mapFilterType(move.type);
    filter.frequency.value = move.frequencyHz;
    filter.Q.value = move.q;
    if (filter.type === "peaking" || filter.type === "lowshelf" || filter.type === "highshelf") {
      filter.gain.value = move.gainDb;
    }
    current = connectNode(current, filter);
  }

  if (plan.dynamics.compressor.enabled) {
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = plan.dynamics.compressor.thresholdDb;
    compressor.ratio.value = plan.dynamics.compressor.ratio;
    compressor.attack.value = plan.dynamics.compressor.attackMs / 1000;
    compressor.release.value = plan.dynamics.compressor.releaseMs / 1000;
    compressor.knee.value = 8;
    current = connectNode(current, compressor);

    const makeup = context.createGain();
    makeup.gain.value = dbToGain(plan.dynamics.compressor.makeupGainDb || 0);
    current = connectNode(current, makeup);
  }

  const outputGain = context.createGain();
  outputGain.gain.value = dbToGain(plan.gain.outputGainDb || 0);
  current = connectNode(current, outputGain);
  current.connect(context.destination);

  source.start(0);
  let renderedBuffer = await context.startRendering();
  const gateStats = applyNoiseGate(renderedBuffer, plan.dynamics.noiseGate);
  const stereoStats = applyStereoCorrections(renderedBuffer, plan.stereo);
  const automationStats = applyAutomation(renderedBuffer, plan.automation);
  const saturationStats = applySaturation(renderedBuffer, plan.saturation);
  const clipperStats = applyClipper(renderedBuffer, plan.clipper);
  const limiterStats = plan.limiter?.enabled === false
    ? { mode: "disabled", maxReductionDb: 0, outputPeak: 0, appliedGain: 1 }
    : applyFinalLimiter(renderedBuffer, plan.limiter.ceilingDb);

  const bitDepth = options.bitDepth === 24 ? 24 : 16;
  const wavBlob = encodeWav(renderedBuffer, { bitDepth });

  return {
    audioBuffer: renderedBuffer,
    wavBlob,
    bitDepth,
    limiterStats,
    gateStats,
    stereoStats,
    automationStats,
    saturationStats,
    clipperStats,
    finalAnalysis: analyzeAudioBuffer(renderedBuffer, options.analysisOptions || {}),
    processingHistory: [
      {
        type: "input_gain",
        valueDb: plan.gain.inputTrimDb,
        reversible: true,
        reason: plan.gain.reason
      },
      ...plan.eq.map((move) => ({
        type: "eq",
        filterType: move.type,
        frequencyHz: move.frequencyHz,
        gainDb: move.gainDb,
        q: move.q,
        reversible: true,
        reason: move.reason,
        measurement: move.measurement
      })),
      {
        type: "compressor",
        enabled: plan.dynamics.compressor.enabled,
        settings: plan.dynamics.compressor,
        reversible: true
      },
      {
        type: "noise_gate",
        enabled: plan.dynamics.noiseGate.enabled,
        settings: plan.dynamics.noiseGate,
        stats: gateStats,
        reversible: true
      },
      {
        type: "stereo",
        enabled: plan.stereo.enabled,
        settings: plan.stereo,
        stats: stereoStats,
        reversible: true
      },
      {
        type: "automation",
        enabled: Boolean(plan.automation?.enabled),
        settings: plan.automation || { enabled: false },
        stats: automationStats,
        reversible: true
      },
      {
        type: "saturation",
        enabled: Boolean(plan.saturation?.enabled),
        settings: plan.saturation || { enabled: false },
        stats: saturationStats,
        reversible: true
      },
      {
        type: "clipper",
        enabled: Boolean(plan.clipper?.enabled),
        settings: plan.clipper || { enabled: false },
        stats: clipperStats,
        reversible: true
      },
      {
        type: "output_gain",
        valueDb: plan.gain.outputGainDb,
        reversible: true,
        reason: plan.gain.reason
      },
      {
        type: "final_limiter",
        ceilingDb: plan.limiter.ceilingDb,
        stats: limiterStats,
        reversible: true,
        reason: plan.limiter.reason
      }
    ]
  };
}
