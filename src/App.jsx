import { useEffect, useRef, useState } from "react";
import { analyzeAudioBuffer, createCorrectionPlan, createDiagnosis, encodeWav, renderCorrectedMaster } from "./audio-engine/index.js";

const MAX_AUDIO_BYTES = 250 * 1024 * 1024;
const ACCEPTED_AUDIO_EXTENSIONS = ["wav", "mp3", "m4a", "aac", "flac", "aif", "aiff"];
const ACCEPTED_AUDIO_INPUT = [
  ".wav",
  ".mp3",
  ".m4a",
  ".aac",
  ".flac",
  ".aif",
  ".aiff",
  "audio/wav",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/aac",
  "audio/flac",
  "audio/aiff",
  "audio/x-aiff"
].join(",");

const tracks = [
  { name: "Lead Vocal", tag: "Vox", color: "violet", level: 78, pan: 46, start: 3 },
  { name: "Guitar Bus", tag: "Gtr", color: "cyan", level: 64, pan: 58, start: 9 },
  { name: "Bass Line", tag: "Bas", color: "blue", level: 71, pan: 50, start: 0 },
  { name: "Drums", tag: "Drm", color: "amber", level: 83, pan: 52, start: 6 },
  { name: "Harmony Pad", tag: "Pad", color: "green", level: 55, pan: 41, start: 12 }
];

const issues = [
  { label: "Vocal harshness", status: "Fix ready", strength: 86 },
  { label: "Low-end masking", status: "Detected", strength: 71 },
  { label: "Stereo width", status: "Improve", strength: 62 },
  { label: "Peak control", status: "Safe", strength: 91 }
];

const navItems = ["Dashboard", "Projects", "AI Enhance", "Mastering", "Compare", "Subscription", "Settings"];
const SUBSCRIPTION_STORAGE_KEY = "novaune-subscription-v1";
const SETTINGS_STORAGE_KEY = "novaune-settings-v1";
const ENGINEER_STORAGE_KEY = "novaune-engineer-v1";
const TRIAL_DAYS = 7;
const defaultSettings = {
  displayName: "Creator",
  masteringPreset: "Streaming",
  targetLufs: -14,
  truePeakCeilingDb: -1,
  fullAutomaticMode: true,
  loudnessMatchedCompare: true,
  musicalAnimations: true,
  visualIntensity: 85,
  preferredExportBitDepth: 24,
  notifications: true
};
const subscriptionPlans = [
  {
    id: "basic",
    name: "Basic",
    price: 15,
    tagline: "For creators starting out",
    featureIds: ["monthlyProjects", "autoCorrect", "wavExport", "standardMastering", "beforeAfter"]
  },
  {
    id: "creator",
    name: "Creator",
    price: 29,
    tagline: "For regular music releases",
    featureIds: ["unlimitedProjects", "autoCorrect", "wavExport", "standardMastering", "beforeAfter", "priorityRendering", "processingHistory"]
  },
  {
    id: "pro",
    name: "Pro Studio",
    price: 59,
    tagline: "For serious studios",
    featureIds: ["unlimitedProjects", "autoCorrect", "wavExport", "standardMastering", "beforeAfter", "priorityRendering", "processingHistory", "advancedAnalysis", "highQualityExport", "batchMastering"]
  },
  {
    id: "label",
    name: "Label",
    price: 99,
    tagline: "For teams and labels",
    featureIds: ["unlimitedProjects", "autoCorrect", "wavExport", "standardMastering", "beforeAfter", "priorityRendering", "processingHistory", "advancedAnalysis", "highQualityExport", "batchMastering", "teamSeats", "cloudSessions", "commercialPriority", "dedicatedSupport"]
  }
];
const featureCatalog = {
  monthlyProjects: { label: "7 projects/month", status: "Available locally", description: "Basic project allowance for local sessions." },
  unlimitedProjects: { label: "Unlimited projects", status: "Available locally", description: "No local project count limit in this version." },
  autoCorrect: { label: "Auto Correct", status: "Available now", description: "Analyze, diagnose, correct, and render a mastered WAV." },
  wavExport: { label: "WAV export", status: "Available now", description: "Download the corrected/mastered WAV file." },
  standardMastering: { label: "Standard mastering", status: "Available now", description: "Correction plan, EQ, gain staging, and safe peak control." },
  beforeAfter: { label: "Before/After compare", status: "Available now", description: "Switch between original and mastered result in the compare panel." },
  priorityRendering: { label: "Priority rendering", status: "Available locally", description: "Shorter Auto Correct progress delays for paid tiers." },
  processingHistory: { label: "Processing history", status: "Available now", description: "See the exact processing operations used for the master." },
  advancedAnalysis: { label: "Advanced analysis", status: "Available now", description: "Unlock additional spectrum, stereo, and noise metrics." },
  highQualityExport: { label: "High-quality exports", status: "Available now", description: "Render the mastered WAV at 24-bit PCM instead of 16-bit." },
  batchMastering: { label: "Batch mastering", status: "UI ready", description: "Entitlement is ready; multi-file queue requires the next import workflow upgrade." },
  teamSeats: { label: "Team seats", status: "Needs backend", description: "Requires accounts, authentication, and billing seats." },
  cloudSessions: { label: "Cloud sessions", status: "Needs backend", description: "Requires cloud storage and a project database." },
  commercialPriority: { label: "Commercial priority", status: "Plan ready", description: "Commercial support entitlement for Label customers." },
  dedicatedSupport: { label: "Dedicated support", status: "Plan ready", description: "Support entitlement for Label customers." }
};
const autoCorrectSteps = [
  { key: "upload", label: "Upload" },
  { key: "analyze", label: "Analyze" },
  { key: "diagnose", label: "Diagnose" },
  { key: "correct", label: "Correct" },
  { key: "master", label: "Master" },
  { key: "ready", label: "Export Ready" }
];
const compareModes = [
  { id: "before", label: "Before", description: "Original imported track." },
  { id: "after", label: "After", description: "NOVAUNE mastered result." },
  { id: "difference", label: "Difference Only", description: "Null-test residual: what changed between before and after." },
  { id: "artifacts", label: "Artifacts Only", description: "High-frequency residual focus for checking distortion, harshness, or processing damage." },
  { id: "loudness_matched", label: "Loudness-Matched A/B", description: "After version gain-matched to the original for fair tone judgment." },
  { id: "phone", label: "Phone Preview", description: "After version through a small speaker band-limit." },
  { id: "car", label: "Car Preview", description: "After version with car-cabin bass and midrange emphasis." },
  { id: "club", label: "Club Preview", description: "After version with club-style sub and top-end translation check." }
];
const defaultEngineerSettings = {
  name: "Custom engineer chain",
  inputTrimDb: 0,
  highpassEnabled: true,
  highpassHz: 28,
  lowShelfEnabled: true,
  lowShelfDb: 0,
  lowShelfHz: 95,
  midBellEnabled: true,
  midBellDb: 0,
  midBellHz: 260,
  midBellQ: 1.1,
  presenceEnabled: true,
  presenceDb: 0,
  presenceHz: 3600,
  presenceQ: 1.4,
  deEsserEnabled: false,
  deEsserDb: -1.4,
  deEsserHz: 7200,
  dynamicEqEnabled: false,
  dynamicEqDb: -1.2,
  dynamicEqHz: 4200,
  compressorEnabled: false,
  compressorThresholdDb: -18,
  compressorRatio: 1.6,
  compressorAttackMs: 18,
  compressorReleaseMs: 130,
  compressorMakeupDb: 0.6,
  stereoEnabled: true,
  stereoWidth: 0,
  stereoBalance: 0,
  saturationEnabled: false,
  saturationDriveDb: 2,
  saturationMix: 0.18,
  clipperEnabled: false,
  clipperCeilingDb: -0.7,
  clipperSoftness: 0.45,
  limiterEnabled: true,
  limiterCeilingDb: -1,
  outputGainDb: 0,
  automationEnabled: false,
  automationStartDb: 0,
  automationEndDb: 0
};
const engineerPresets = [
  { id: "clean", name: "Clean Streaming", settings: { highpassHz: 30, lowShelfDb: -0.4, midBellDb: -0.5, presenceDb: 0.6, compressorEnabled: true, compressorRatio: 1.45, limiterCeilingDb: -1 } },
  { id: "trap", name: "Trap Loud", settings: { lowShelfDb: 1.1, midBellDb: -0.8, presenceDb: 0.8, compressorEnabled: true, compressorThresholdDb: -20, compressorRatio: 1.9, saturationEnabled: true, saturationDriveDb: 3.2, saturationMix: 0.24, clipperEnabled: true, outputGainDb: 1.2 } },
  { id: "gospel", name: "Gospel Clean", settings: { highpassHz: 35, lowShelfDb: -0.6, midBellDb: -0.3, presenceDb: 0.9, deEsserEnabled: true, stereoWidth: 4, limiterCeilingDb: -1.2 } },
  { id: "club", name: "Club Translation", settings: { lowShelfDb: 1.4, lowShelfHz: 78, midBellDb: -1, presenceDb: 0.4, compressorEnabled: true, compressorRatio: 1.75, saturationEnabled: true, clipperEnabled: true, outputGainDb: 0.8 } },
  { id: "podcast", name: "Podcast Cleanup", settings: { highpassHz: 70, lowShelfDb: -1.2, midBellDb: -0.8, presenceDb: 1.2, deEsserEnabled: true, compressorEnabled: true, compressorThresholdDb: -22, compressorRatio: 2.1, limiterCeilingDb: -1.5 } }
];

function makeBars(seed, count = 56) {
  return Array.from({ length: count }, (_, index) => {
    const value = Math.sin((index + 1) * seed) * 34 + Math.cos(index * 0.73) * 18 + 48;
    return Math.max(12, Math.min(92, Math.round(value)));
  });
}

function formatFileSize(bytes) {
  if (!bytes) return "0 MB";
  const megabytes = bytes / 1024 / 1024;
  return `${megabytes.toFixed(megabytes >= 10 ? 0 : 1)} MB`;
}

function formatDuration(totalSeconds = 0) {
  if (!Number.isFinite(totalSeconds)) return "0:00";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatDb(value) {
  if (!Number.isFinite(value)) return "-- dB";
  return `${value.toFixed(1)} dB`;
}

function formatLufs(value) {
  if (!Number.isFinite(value)) return "-- LUFS";
  return `${value.toFixed(1)} LUFS`;
}

function formatSigned(value, suffix = "") {
  if (!Number.isFinite(value)) return `--${suffix}`;
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}${suffix}`;
}

function calculateMixScore(diagnosis) {
  if (!diagnosis) return 87;
  const severityPenalty = diagnosis.summary.highestSeverity * 38;
  const issuePenalty = Math.min(18, diagnosis.summary.issueCount * 3);
  return Math.round(Math.max(42, Math.min(98, 96 - severityPenalty - issuePenalty)));
}

function dbToGain(db) {
  return 10 ** (db / 20);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function createEmptyAudioBuffer(channelCount, length, sampleRate) {
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const context = new OfflineContext(channelCount, length, sampleRate);
  return context.createBuffer(channelCount, length, sampleRate);
}

function normalizeBuffer(audioBuffer, ceiling = 0.92) {
  let peak = 0;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      peak = Math.max(peak, Math.abs(samples[index]));
    }
  }

  if (!peak || peak <= ceiling) return { peak, gain: 1 };
  const gain = ceiling / peak;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] *= gain;
    }
  }

  return { peak, gain };
}

function createGainMatchedBuffer(audioBuffer, gainDb) {
  const output = createEmptyAudioBuffer(audioBuffer.numberOfChannels, audioBuffer.length, audioBuffer.sampleRate);
  const gain = dbToGain(gainDb);

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const input = audioBuffer.getChannelData(channel);
    const target = output.getChannelData(channel);
    for (let index = 0; index < audioBuffer.length; index += 1) {
      target[index] = input[index] * gain;
    }
  }

  normalizeBuffer(output, 0.98);
  return output;
}

function highpassResidual(samples, sampleRate, cutoffHz = 2400) {
  const output = new Float32Array(samples.length);
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  let previousOutput = 0;
  let previousInput = samples[0] || 0;

  for (let index = 0; index < samples.length; index += 1) {
    const current = samples[index] || 0;
    previousOutput = alpha * (previousOutput + current - previousInput);
    output[index] = previousOutput;
    previousInput = current;
  }

  return output;
}

function createDifferenceBuffer(beforeBuffer, afterBuffer, options = {}) {
  const length = Math.min(beforeBuffer.length, afterBuffer.length);
  const channelCount = Math.min(beforeBuffer.numberOfChannels, afterBuffer.numberOfChannels);
  const output = createEmptyAudioBuffer(channelCount, length, beforeBuffer.sampleRate);
  const afterGain = dbToGain(options.afterGainDb || 0);
  const residualGain = options.artifactsOnly ? 5 : 2.5;

  for (let channel = 0; channel < channelCount; channel += 1) {
    const before = beforeBuffer.getChannelData(channel);
    const after = afterBuffer.getChannelData(channel);
    const residual = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      residual[index] = (after[index] * afterGain - before[index]) * residualGain;
    }

    const focused = options.artifactsOnly ? highpassResidual(residual, beforeBuffer.sampleRate, 2600) : residual;
    output.copyToChannel(focused, channel);
  }

  normalizeBuffer(output, options.artifactsOnly ? 0.88 : 0.94);
  return output;
}

async function renderSpeakerPreview(audioBuffer, profile) {
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  if (!OfflineContext) {
    throw new Error("This browser cannot render speaker previews because OfflineAudioContext is unavailable.");
  }

  const context = new OfflineContext(audioBuffer.numberOfChannels, audioBuffer.length, audioBuffer.sampleRate);
  const source = context.createBufferSource();
  source.buffer = audioBuffer;
  let current = source;

  function addFilter(type, frequencyHz, gainDb = 0, q = 0.71) {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequencyHz;
    filter.Q.value = q;
    if (type === "lowshelf" || type === "highshelf" || type === "peaking") {
      filter.gain.value = gainDb;
    }
    current.connect(filter);
    current = filter;
  }

  if (profile === "phone") {
    addFilter("highpass", 280, 0, 0.8);
    addFilter("peaking", 1800, 2.5, 1.2);
    addFilter("lowpass", 5200, 0, 0.7);
  } else if (profile === "car") {
    addFilter("lowshelf", 90, 3, 0.7);
    addFilter("peaking", 320, -1.5, 1.1);
    addFilter("peaking", 2500, 1.2, 1.4);
    addFilter("highshelf", 9000, -1, 0.7);
  } else if (profile === "club") {
    addFilter("highpass", 32, 0, 0.8);
    addFilter("lowshelf", 70, 4, 0.75);
    addFilter("peaking", 260, -1.2, 1.1);
    addFilter("highshelf", 8500, 1.8, 0.8);
  }

  current.connect(context.destination);
  source.start(0);
  const rendered = await context.startRendering();
  normalizeBuffer(rendered, 0.96);
  return rendered;
}

function addDays(date, days) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

function readStoredSubscription() {
  try {
    return JSON.parse(window.localStorage.getItem(SUBSCRIPTION_STORAGE_KEY)) || { planId: null, trialStartedAt: null };
  } catch {
    return { planId: null, trialStartedAt: null };
  }
}

function writeStoredSubscription(subscription) {
  window.localStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(subscription));
}

function readStoredSettings() {
  try {
    return { ...defaultSettings, ...(JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY)) || {}) };
  } catch {
    return defaultSettings;
  }
}

function writeStoredSettings(settings) {
  window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

function readStoredEngineerSettings() {
  try {
    return { ...defaultEngineerSettings, ...(JSON.parse(window.localStorage.getItem(ENGINEER_STORAGE_KEY)) || {}) };
  } catch {
    return defaultEngineerSettings;
  }
}

function writeStoredEngineerSettings(settings) {
  window.localStorage.setItem(ENGINEER_STORAGE_KEY, JSON.stringify(settings));
}

function getSubscriptionStatus(subscription) {
  const selectedPlan = subscriptionPlans.find((plan) => plan.id === subscription.planId) || null;
  const trialStartedAt = subscription.trialStartedAt ? new Date(subscription.trialStartedAt) : null;
  const trialEndsAt = trialStartedAt ? addDays(trialStartedAt, TRIAL_DAYS) : null;
  const now = new Date();
  const isTrialActive = Boolean(trialEndsAt && trialEndsAt > now && !selectedPlan);
  const trialDaysLeft = isTrialActive ? Math.max(1, Math.ceil((trialEndsAt - now) / 86400000)) : 0;

  const unlockedFeatureIds = selectedPlan
    ? selectedPlan.featureIds
    : isTrialActive
      ? subscriptionPlans.find((plan) => plan.id === "pro").featureIds
      : [];

  return {
    selectedPlan,
    unlockedFeatureIds,
    isTrialActive,
    trialDaysLeft,
    trialEndsAt,
    hasAccess: Boolean(selectedPlan || isTrialActive),
    label: selectedPlan ? `${selectedPlan.name} active` : isTrialActive ? `${trialDaysLeft} trial day${trialDaysLeft === 1 ? "" : "s"} left` : "No active plan"
  };
}

function hasFeature(subscriptionStatus, featureId) {
  return subscriptionStatus.unlockedFeatureIds.includes(featureId);
}

function getFeatureList(featureIds) {
  return featureIds.map((featureId) => ({ id: featureId, ...featureCatalog[featureId] })).filter((feature) => feature.label);
}

function createMasterFileName(fileName = "novaune-master") {
  const baseName = fileName.replace(/\.[^/.]+$/, "").replace(/[^a-z0-9-_ ]/gi, "").trim() || "novaune-master";
  return `${baseName}-novaune-master.wav`;
}

function describeEqMove(move) {
  if (move.type === "highpass") return "Remove sub rumble";
  if (move.frequencyHz < 130) return move.gainDb < 0 ? "Tighten bass" : "Lift bass weight";
  if (move.frequencyHz < 420) return "Clean low mids";
  if (move.frequencyHz < 5600) return "Smooth harshness";
  return "De-ess presence";
}

function buildSmartSuggestions({ importedAudio, plan }) {
  if (!importedAudio) {
    return [
      {
        id: "import_audio",
        title: "Import audio first",
        detail: "Load a song so NOVAUNE can analyze real peaks, tone, dynamics, and stereo data.",
        status: "Waiting",
        actionIds: []
      }
    ];
  }

  if (!plan) {
    return [
      {
        id: "analyze_track",
        title: "Analyze track",
        detail: "Create a real correction plan from the imported audio, then render the suggested master.",
        status: "Ready",
        actionIds: ["all"]
      }
    ];
  }

  const suggestions = [];

  if (Math.abs(plan.gain.inputTrimDb || 0) >= 0.1) {
    suggestions.push({
      id: "input_trim",
      title: "Fix unsafe peaks",
      detail: `Apply ${plan.gain.inputTrimDb} dB input trim before processing.`,
      status: "Gain",
      actionIds: ["input_trim"]
    });
  }

  for (const move of plan.eq.filter((item) => item.enabled)) {
    suggestions.push({
      id: `eq_${move.id}`,
      title: describeEqMove(move),
      detail: `${move.gainDb > 0 ? "+" : ""}${move.gainDb} dB at ${Math.round(move.frequencyHz)} Hz, Q ${move.q}.`,
      status: "EQ",
      actionIds: [`eq:${move.id}`]
    });
  }

  if (plan.dynamics.compressor.enabled) {
    suggestions.push({
      id: "compressor",
      title: "Control dynamics",
      detail: `${plan.dynamics.compressor.ratio}:1 compression with ${plan.dynamics.compressor.makeupGainDb || 0} dB makeup gain.`,
      status: "Dynamics",
      actionIds: ["compressor"]
    });
  }

  if (plan.stereo.enabled) {
    suggestions.push({
      id: "stereo",
      title: "Center stereo image",
      detail: `${Math.round((plan.stereo.balanceCorrection || 0) * 100)}% balance correction${plan.stereo.widthChange ? `, ${Math.round(plan.stereo.widthChange * 100)}% width lift` : ""}.`,
      status: "Stereo",
      actionIds: ["stereo"]
    });
  }

  if ((plan.gain.outputGainDb || 0) >= 0.1) {
    suggestions.push({
      id: "output_gain",
      title: "Lift loudness",
      detail: `Add ${plan.gain.outputGainDb} dB output gain toward ${plan.target.integratedLufs} LUFS.`,
      status: "Loudness",
      actionIds: ["output_gain"]
    });
  }

  if (!suggestions.length) {
    suggestions.push({
      id: "final_limiter",
      title: "Set final ceiling",
      detail: `Render through the final limiter at ${plan.limiter.ceilingDb} dB true peak ceiling.`,
      status: "Limiter",
      actionIds: ["limiter"]
    });
  }

  return suggestions.slice(0, 6);
}

function createSuggestionPlan(plan, actionIds) {
  const nextPlan = JSON.parse(JSON.stringify(plan));
  if (actionIds.includes("all")) {
    nextPlan.mode = "smart-suggestions-all";
    return nextPlan;
  }

  const selectedEqIds = new Set(
    actionIds
      .filter((actionId) => actionId.startsWith("eq:"))
      .map((actionId) => actionId.replace("eq:", ""))
  );

  nextPlan.mode = "smart-suggestion-single";
  nextPlan.gain.inputTrimDb = actionIds.includes("input_trim") ? plan.gain.inputTrimDb : 0;
  nextPlan.gain.outputGainDb = actionIds.includes("output_gain") ? plan.gain.outputGainDb : 0;
  nextPlan.eq = plan.eq.filter((move) => selectedEqIds.has(move.id)).map((move) => ({ ...move, enabled: true }));
  nextPlan.dynamics.compressor = actionIds.includes("compressor")
    ? plan.dynamics.compressor
    : { enabled: false, reason: "Compressor was not selected for this Smart Suggestion render." };
  nextPlan.dynamics.noiseGate = { enabled: false, reason: "Automatic gating remains disabled for full-song mastering." };
  nextPlan.stereo = actionIds.includes("stereo")
    ? plan.stereo
    : { enabled: false, widthChange: 0, balanceCorrection: 0, reason: "Stereo correction was not selected for this Smart Suggestion render." };
  nextPlan.limiter = { ...plan.limiter, enabled: true };
  nextPlan.explanations = actionIds.includes("limiter") ? [] : plan.explanations;
  nextPlan.reversibleActions = actionIds;

  return nextPlan;
}

function addEngineerEqMove(eq, enabled, move) {
  if (!enabled) return;
  eq.push({
    id: move.id,
    enabled: true,
    type: move.type,
    frequencyHz: move.frequencyHz,
    gainDb: move.gainDb,
    q: move.q,
    reason: move.reason
  });
}

function createEngineerPlan(engineerSettings, appSettings) {
  const eq = [];

  addEngineerEqMove(eq, engineerSettings.highpassEnabled, {
    id: "engineer-highpass",
    type: "highpass",
    frequencyHz: engineerSettings.highpassHz,
    gainDb: 0,
    q: 0.72,
    reason: "Engineer high-pass filter."
  });
  addEngineerEqMove(eq, engineerSettings.lowShelfEnabled && Math.abs(engineerSettings.lowShelfDb) >= 0.1, {
    id: "engineer-low-shelf",
    type: "low_shelf",
    frequencyHz: engineerSettings.lowShelfHz,
    gainDb: engineerSettings.lowShelfDb,
    q: 0.72,
    reason: "Engineer low-shelf tone move."
  });
  addEngineerEqMove(eq, engineerSettings.midBellEnabled && Math.abs(engineerSettings.midBellDb) >= 0.1, {
    id: "engineer-low-mid",
    type: "bell",
    frequencyHz: engineerSettings.midBellHz,
    gainDb: engineerSettings.midBellDb,
    q: engineerSettings.midBellQ,
    reason: "Engineer low-mid bell move."
  });
  addEngineerEqMove(eq, engineerSettings.presenceEnabled && Math.abs(engineerSettings.presenceDb) >= 0.1, {
    id: "engineer-presence",
    type: "bell",
    frequencyHz: engineerSettings.presenceHz,
    gainDb: engineerSettings.presenceDb,
    q: engineerSettings.presenceQ,
    reason: "Engineer presence bell move."
  });
  addEngineerEqMove(eq, engineerSettings.deEsserEnabled, {
    id: "engineer-deesser",
    type: "bell",
    frequencyHz: engineerSettings.deEsserHz,
    gainDb: engineerSettings.deEsserDb,
    q: 2.7,
    reason: "Engineer de-esser band reduction."
  });
  addEngineerEqMove(eq, engineerSettings.dynamicEqEnabled, {
    id: "engineer-dynamic-eq",
    type: "bell",
    frequencyHz: engineerSettings.dynamicEqHz,
    gainDb: engineerSettings.dynamicEqDb,
    q: 2,
    reason: "Engineer dynamic-EQ target rendered as a conservative static band in this local engine."
  });

  return {
    id: `engineer-plan-${Date.now()}`,
    engineVersion: "engineer-mode-v1",
    mode: "engineer-manual",
    target: {
      integratedLufs: appSettings.targetLufs,
      truePeakCeilingDb: engineerSettings.limiterCeilingDb
    },
    gain: {
      inputTrimDb: clamp(engineerSettings.inputTrimDb, -12, 6),
      outputGainDb: clamp(engineerSettings.outputGainDb, -6, 6),
      reason: "Manual Engineer Mode gain staging."
    },
    eq,
    dynamics: {
      compressor: engineerSettings.compressorEnabled
        ? {
            enabled: true,
            thresholdDb: engineerSettings.compressorThresholdDb,
            ratio: engineerSettings.compressorRatio,
            attackMs: engineerSettings.compressorAttackMs,
            releaseMs: engineerSettings.compressorReleaseMs,
            makeupGainDb: engineerSettings.compressorMakeupDb,
            reason: "Manual Engineer Mode bus compression."
          }
        : { enabled: false, reason: "Engineer compressor bypassed." },
      noiseGate: { enabled: false, reason: "Noise gate remains disabled for full-song mastering." }
    },
    stereo: engineerSettings.stereoEnabled
      ? {
          enabled: true,
          widthChange: clamp(engineerSettings.stereoWidth / 100, -0.12, 0.12),
          balanceCorrection: clamp(engineerSettings.stereoBalance / 100, -0.12, 0.12),
          reason: "Manual Engineer Mode stereo adjustment."
        }
      : { enabled: false, widthChange: 0, balanceCorrection: 0, reason: "Engineer stereo module bypassed." },
    saturation: {
      enabled: engineerSettings.saturationEnabled,
      driveDb: engineerSettings.saturationDriveDb,
      mix: engineerSettings.saturationMix
    },
    clipper: {
      enabled: engineerSettings.clipperEnabled,
      ceilingDb: engineerSettings.clipperCeilingDb,
      softness: engineerSettings.clipperSoftness
    },
    automation: {
      enabled: engineerSettings.automationEnabled,
      gainStartDb: engineerSettings.automationStartDb,
      gainEndDb: engineerSettings.automationEndDb
    },
    limiter: {
      enabled: engineerSettings.limiterEnabled,
      ceilingDb: engineerSettings.limiterEnabled ? engineerSettings.limiterCeilingDb : 0,
      expectedGainReductionDb: 0,
      reason: engineerSettings.limiterEnabled ? "Manual Engineer Mode final limiter." : "Limiter bypassed by engineer."
    },
    explanations: [{ problem: "Manual engineer chain", correction: `${eq.length} EQ moves plus selected dynamics/stereo/drive processors.` }],
    reversibleActions: ["engineer_manual_chain"],
    warnings: engineerSettings.limiterEnabled ? [] : ["Limiter is bypassed. Export may clip if output gain or processing is too hot."]
  };
}

function calculateReferenceDelta(analysis, referenceAnalysis) {
  if (!analysis || !referenceAnalysis) return null;

  return {
    loudnessDb: referenceAnalysis.levels.integratedLufs - analysis.levels.integratedLufs,
    peakDb: referenceAnalysis.levels.truePeakDb - analysis.levels.truePeakDb,
    dynamicsDb: referenceAnalysis.levels.dynamicRangeDb - analysis.levels.dynamicRangeDb,
    bassPercent: (referenceAnalysis.spectrum.lowFrequencyEnergy - analysis.spectrum.lowFrequencyEnergy) * 100,
    brightnessPercent: (referenceAnalysis.spectrum.highFrequencyEnergy - analysis.spectrum.highFrequencyEnergy) * 100,
    widthPercent: (Math.abs(referenceAnalysis.stereo.balance) - Math.abs(analysis.stereo.balance)) * 100
  };
}

function getFileExtension(fileName = "") {
  return fileName.split(".").pop()?.toLowerCase() || "";
}

function validateAudioFile(file) {
  if (!file) return "Choose an audio file to import.";

  const extension = getFileExtension(file.name);
  const isSupportedExtension = ACCEPTED_AUDIO_EXTENSIONS.includes(extension);
  const isAudioMime = file.type.startsWith("audio/");

  if (!isSupportedExtension || (!isAudioMime && file.type !== "")) {
    return "Unsupported file. Import WAV, MP3, M4A, AAC, FLAC, or AIFF where your browser supports decoding it.";
  }

  if (file.size > MAX_AUDIO_BYTES) {
    return `File is too large. The local import limit is ${formatFileSize(MAX_AUDIO_BYTES)}.`;
  }

  return "";
}

function buildWaveformPeaks(audioBuffer, pointCount = 128) {
  const peaks = [];
  const channelCount = audioBuffer.numberOfChannels;
  const samplesPerPoint = Math.max(1, Math.floor(audioBuffer.length / pointCount));
  let loudestPeak = 0;

  for (let point = 0; point < pointCount; point += 1) {
    const start = point * samplesPerPoint;
    const end = Math.min(start + samplesPerPoint, audioBuffer.length);
    const stride = Math.max(1, Math.floor((end - start) / 96));
    let peak = 0;

    for (let channel = 0; channel < channelCount; channel += 1) {
      const samples = audioBuffer.getChannelData(channel);
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += stride) {
        peak = Math.max(peak, Math.abs(samples[sampleIndex]));
      }
    }

    loudestPeak = Math.max(loudestPeak, peak);
    peaks.push(peak);
  }

  return peaks.map((peak) => Math.max(8, Math.round((peak / (loudestPeak || 1)) * 100)));
}

async function decodeAudioFile(file) {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;

  if (!AudioContextConstructor) {
    throw new Error("This browser does not support the Web Audio API needed to decode local audio files.");
  }

  const audioContext = new AudioContextConstructor();

  try {
    const arrayBuffer = await file.arrayBuffer();
    return await audioContext.decodeAudioData(arrayBuffer);
  } catch (error) {
    throw new Error(
      error instanceof DOMException
        ? `The browser could not decode this audio file (${error.name}). Try a WAV or MP3 file.`
        : "The browser could not decode this audio file. Try another supported audio format."
    );
  } finally {
    if (typeof audioContext.close === "function") {
      await audioContext.close();
    }
  }
}

function formatTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `00:${minutes}.${seconds}`;
}

function Waveform({ color = "violet", seed = 1.1, compact = false, peaks }) {
  const heights = peaks?.length ? peaks : makeBars(seed, compact ? 34 : 74);

  return (
    <div className={`waveform ${color} ${compact ? "compact" : ""}`}>
      {heights.map((height, index) => (
        <span key={`${seed}-${index}`} style={{ height: `${height}%` }} />
      ))}
    </div>
  );
}

function PanelMotion({ type }) {
  return (
    <div className={`panel-motion ${type}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

function ProofVisual({ mode, status }) {
  return (
    <div className={`proof-visual mode-${mode} ${status === "rendering" ? "rendering" : ""}`} aria-hidden="true">
      <div className="proof-road">
        <span />
        <span />
        <span />
      </div>
      <div className="proof-car">
        <i />
        <b />
      </div>
      <div className="proof-device">
        <span />
      </div>
      <div className="proof-beams">
        <span />
        <span />
        <span />
      </div>
      <div className="proof-delta">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

function ProcessingTimeline({ activeStep, hasAudio, masteredResult }) {
  const activeIndex = autoCorrectSteps.findIndex((step) => step.key === activeStep);
  const readyIndex = masteredResult ? autoCorrectSteps.length - 1 : activeIndex;

  return (
    <section className="processing-timeline" aria-label="Auto Correct progress">
      {autoCorrectSteps.map((step, index) => {
        const isComplete = index < readyIndex || masteredResult;
        const isActive = step.key === activeStep && !masteredResult;
        return (
          <div key={step.key} className={`process-step ${isComplete ? "complete" : ""} ${isActive ? "active" : ""} ${!hasAudio ? "disabled" : ""}`}>
            <span>{index + 1}</span>
            <strong>{step.label}</strong>
          </div>
        );
      })}
    </section>
  );
}

function MusicAtmosphere() {
  return (
    <div className="music-atmosphere" aria-hidden="true">
      {["♪", "♬", "♩", "♫", "♭", "♯"].map((note, index) => (
        <span key={`${note}-${index}`} style={{ "--note-index": index }}>{note}</span>
      ))}
    </div>
  );
}

function HeroEqualizer() {
  return (
    <div className="hero-eq" aria-hidden="true">
      {Array.from({ length: 18 }, (_, index) => (
        <i key={index} style={{ "--bar-index": index }} />
      ))}
    </div>
  );
}

function LiveMeters({ analysis, masteredResult, score, playbackProgress, isPlaying }) {
  const peakValue = analysis ? Math.max(0, Math.min(100, 100 + analysis.levels.truePeakDb)) : 72;
  const loudnessValue = analysis ? Math.max(0, Math.min(100, 100 + analysis.levels.integratedLufs * 3.4)) : 58;
  const stereoValue = analysis ? Math.max(8, Math.min(100, (1 - Math.abs(analysis.stereo.balance)) * 100)) : 80;

  return (
    <div className={`live-meters ${isPlaying ? "playing" : ""}`}>
      <div className="meter-card">
        <span>Peak</span>
        <i style={{ width: `${peakValue}%` }} />
        <strong>{analysis ? `${analysis.levels.truePeakDb.toFixed(1)} dB` : "Ready"}</strong>
      </div>
      <div className="meter-card">
        <span>Loudness</span>
        <i style={{ width: `${loudnessValue}%` }} />
        <strong>{masteredResult ? formatLufs(masteredResult.finalAnalysis.levels.integratedLufs) : analysis ? formatLufs(analysis.levels.integratedLufs) : "Scan"}</strong>
      </div>
      <div className="meter-card">
        <span>Stereo</span>
        <i style={{ width: `${stereoValue}%` }} />
        <strong>{analysis ? analysis.stereo.correlation.toFixed(2) : "Wide"}</strong>
      </div>
      <div className="meter-card score-meter">
        <span>Mix score</span>
        <i style={{ width: `${score}%` }} />
        <strong>{score}%</strong>
      </div>
      <div className="meter-card play-meter">
        <span>Playback</span>
        <i style={{ width: `${playbackProgress}%` }} />
        <strong>{isPlaying ? "Moving" : "Idle"}</strong>
      </div>
    </div>
  );
}

function Transport({
  isPlaying,
  isArmed,
  setIsArmed,
  importedAudio,
  currentTime,
  duration,
  loop,
  volume,
  muted,
  onPlayPause,
  onStop,
  onSkip,
  onSeek,
  onToggleLoop,
  onVolumeChange,
  onToggleMute
}) {
  const hasAudio = Boolean(importedAudio);

  return (
    <section className="transport" aria-label="Transport controls">
      <div className="transport-main">
        <button type="button" disabled={!hasAudio} onClick={() => onSkip(-10)}>Rewind</button>
        <button type="button" disabled={!hasAudio} className="play-button" onClick={onPlayPause}>
          {isPlaying ? "Pause" : "Play"}
        </button>
        <button type="button" disabled={!hasAudio} onClick={onStop}>Stop</button>
        <button type="button" disabled={!hasAudio} onClick={() => onSkip(10)}>Forward</button>
        <button type="button" disabled={!hasAudio} className={loop ? "loop active" : "loop"} onClick={onToggleLoop}>Loop</button>
        <button
          type="button"
          className={isArmed ? "record armed" : "record"}
          onClick={() => setIsArmed(!isArmed)}
        >
          Rec
        </button>
      </div>
      <div className="transport-seek">
        <span className="timecode" aria-live="polite">{formatDuration(currentTime)}</span>
        <input
          aria-label="Audio timeline seek"
          type="range"
          min="0"
          max={duration || 0}
          step="0.01"
          value={Math.min(currentTime, duration || 0)}
          disabled={!hasAudio}
          onInput={(event) => onSeek(Number(event.currentTarget.value))}
          onChange={(event) => onSeek(Number(event.target.value))}
        />
        <span className="timecode">{formatDuration(duration)}</span>
      </div>
      <div className="volume-control">
        <button type="button" disabled={!hasAudio} onClick={onToggleMute}>{muted ? "Unmute" : "Mute"}</button>
        <input
          aria-label="Audio volume"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={muted ? 0 : volume}
          disabled={!hasAudio}
          onInput={(event) => onVolumeChange(Number(event.currentTarget.value))}
          onChange={(event) => onVolumeChange(Number(event.target.value))}
        />
      </div>
    </section>
  );
}

function Sidebar({ activeNav, onNavigate }) {
  return (
    <aside className="sidebar">
      <div className="brand-block" aria-label="NOVAUNE">
        <div className="brand-mark">
          <span>N</span>
        </div>
        <div>
          <strong>NOVAUNE</strong>
          <small>Hear. Perfect. Evolve.</small>
        </div>
      </div>

      <nav className="side-nav" aria-label="Primary">
        {navItems.map((item) => (
          <button key={item} type="button" className={item === activeNav ? "active" : ""} onClick={() => onNavigate(item)}>
            <span className="nav-dot" />
            {item}
          </button>
        ))}
      </nav>

      <div className="storage-card">
        <span>Cloud session</span>
        <strong>68% synced</strong>
        <div className="storage-meter"><i /></div>
      </div>
    </aside>
  );
}

function StudioBoard({
  selectedTrack,
  setSelectedTrack,
  importedAudio,
  importError,
  importStatus,
  isDraggingAudio,
  onImportClick,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  audioRef,
  audioError,
  currentTime,
  duration,
  playbackProgress,
  loop,
  muted,
  onAudioLoadedMetadata,
  onAudioTimeUpdate,
  onAudioPlay,
  onAudioPause,
  onAudioEnded,
  onAudioError,
  isPlaying
}) {
  return (
    <section
      className={`panel studio-board ${isDraggingAudio ? "dragging-audio" : ""} ${isPlaying ? "is-playing" : ""}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="panel-header">
        <div>
          <span className="eyebrow">Main dashboard</span>
          <h1>AI music enhancement studio</h1>
        </div>
        <div className="studio-actions">
          <button type="button" className="import-button" onClick={onImportClick}>Import audio</button>
          <div className="project-chip">{importedAudio ? importedAudio.name : "Untitled master session"}</div>
        </div>
      </header>

      <div className={`audio-import-strip ${importedAudio ? "loaded" : ""}`}>
        <div>
          <strong>{importedAudio ? importedAudio.name : "Import audio to start a project"}</strong>
          <span>
            {importedAudio
              ? `${formatDuration(importedAudio.duration)} • ${formatFileSize(importedAudio.size)} • ${importedAudio.channels} ch • ${importedAudio.sampleRate.toLocaleString()} Hz`
              : `Drag and drop audio here, or use Import audio. Limit: ${formatFileSize(MAX_AUDIO_BYTES)}.`}
          </span>
        </div>
        {importStatus === "loading" && <span className="import-status">Decoding audio...</span>}
        {importError && <span className="import-error" role="alert">{importError}</span>}
        {audioError && <span className="import-error" role="alert">{audioError}</span>}
        {importedAudio && (
          <audio
            ref={audioRef}
            className="audio-player"
            controls
            preload="metadata"
            src={importedAudio.url}
            loop={loop}
            muted={muted}
            onLoadedMetadata={onAudioLoadedMetadata}
            onTimeUpdate={onAudioTimeUpdate}
            onPlay={onAudioPlay}
            onPause={onAudioPause}
            onEnded={onAudioEnded}
            onError={onAudioError}
          >
            Your browser does not support the audio element.
          </audio>
        )}
      </div>

      <div className="timeline">
        <div className="ruler">
          {[1, 5, 9, 13, 17, 21, 25, 29].map((mark) => <span key={mark}>{mark}</span>)}
        </div>
        <div className="playhead" style={{ left: `${playbackProgress}%` }} />
        {tracks.map((track, index) => {
          const trackName = importedAudio && index === 0 ? importedAudio.name : track.name;
          const waveformPeaks = importedAudio && index === 0 ? importedAudio.waveformPeaks : undefined;

          return (
          <button
            type="button"
            key={track.name}
            className={`track-row ${selectedTrack === index ? "selected" : ""}`}
            onClick={() => setSelectedTrack(index)}
          >
            <div className="track-meta">
                <span className={`track-badge ${track.color}`}>{track.tag}</span>
                <div>
                  <strong>{trackName}</strong>
                  <small>{importedAudio && index === 0 ? "Imported audio" : "M S FX"}</small>
                </div>
              </div>
              <div className="clip-lane">
                <div className={`clip-block ${track.color}`} style={{ left: `${track.start}%` }}>
                  {importedAudio && index === 0 && (
                    <span className="clip-playhead" style={{ left: `${playbackProgress}%` }} />
                  )}
                  <Waveform color={track.color} seed={index + 1.17} peaks={waveformPeaks} />
                </div>
              </div>
          </button>
          );
        })}
      </div>
    </section>
  );
}

function Mixer({ selectedTrack, onPendingAction }) {
  return (
    <section className="panel mixer-panel">
      <header className="compact-header">
        <span>Mixer</span>
        <button type="button" onClick={() => onPendingAction("Preset saving will be connected after processing history exists.")}>Save preset</button>
      </header>
      <PanelMotion type="mixer-motion" />
      <div className="mixer-strips">
        {tracks.map((track, index) => (
          <div key={track.name} className={selectedTrack === index ? "strip selected" : "strip"}>
            <span className={`strip-light ${track.color}`} />
            <strong>{track.tag}</strong>
            <div className="vu-meter"><i style={{ height: `${track.level}%` }} /></div>
            <input aria-label={`${track.name} level`} type="range" min="0" max="100" defaultValue={track.level} />
            <small>Pan {track.pan}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function AiPanel({ score, enhanced, onEnhance, onPendingAction, analysis, diagnosis, plan, masteredResult, autoCorrectStatus, activeStep, subscriptionStatus }) {
  const displayIssues = diagnosis?.issues?.length
    ? diagnosis.issues.slice(0, 5).map((issue) => ({
        label: issue.label,
        status: issue.type.replace(/_/g, " "),
        strength: Math.round(issue.severity * 100)
      }))
    : issues;
  const isRunning = autoCorrectStatus === "analyzing" || autoCorrectStatus === "processing";

  return (
    <section className="panel ai-panel">
      <header className="compact-header">
        <span>AI assistant</span>
        <button type="button" onClick={() => onPendingAction("Detailed analysis opens after Mix Analysis is connected in Phase 4.")}>Details</button>
      </header>
      <PanelMotion type={isRunning ? "ai-motion scanning" : "ai-motion"} />

      <div className="score-wrap">
        <div className="score-ring" style={{ "--score": `${score}%` }}>
          <strong>{score}</strong>
          <span>quality</span>
        </div>
        <button type="button" className="primary-action" onClick={onEnhance} disabled={isRunning}>
          {autoCorrectStatus === "processing" ? "Rendering..." : autoCorrectStatus === "analyzing" ? "Analyzing..." : masteredResult ? "Master ready" : enhanced ? "Run again" : "Auto correct"}
        </button>
      </div>

      <div className="ai-stage-label">
        <span>{masteredResult ? "Master complete" : activeStep ? `Now: ${activeStep.replace(/_/g, " ")}` : "Waiting for audio"}</span>
      </div>

      <div className="issue-list">
        {displayIssues.map((issue) => (
          <div key={issue.label} className="issue-item">
            <div>
              <strong>{issue.label}</strong>
              <small>{issue.status}</small>
            </div>
            <span>{issue.strength}%</span>
          </div>
        ))}
      </div>

      {analysis && (
        <div className="analysis-summary">
          <div><span>Peak</span><strong>{formatDb(analysis.levels.truePeakDb)} TP</strong></div>
          <div><span>Loudness</span><strong>{formatLufs(analysis.levels.integratedLufs)}</strong></div>
          <div><span>Dynamics</span><strong>{analysis.levels.dynamicRangeDb.toFixed(1)} dB</strong></div>
          <div><span>Issues</span><strong>{diagnosis?.summary.issueCount ?? 0}</strong></div>
        </div>
      )}

      {analysis && hasFeature(subscriptionStatus, "advancedAnalysis") && (
        <div className="analysis-summary advanced-analysis">
          <div><span>Stereo correlation</span><strong>{analysis.stereo.correlation.toFixed(2)}</strong></div>
          <div><span>Noise floor</span><strong>{formatDb(analysis.levels.noiseFloorDb)}</strong></div>
          <div><span>Low buildup</span><strong>{Math.round(analysis.spectrum.lowFrequencyBuildup * 100)}%</strong></div>
          <div><span>Harshness</span><strong>{Math.round(analysis.spectrum.harshnessScore * 100)}%</strong></div>
        </div>
      )}

      {plan && (
        <div className="plan-summary">
          <strong>Automatic plan</strong>
          <span>{plan.eq.length} EQ moves • compressor {plan.dynamics.compressor.enabled ? "on" : "off"} • limiter ceiling {plan.limiter.ceilingDb} dB</span>
          {plan.explanations.slice(0, 2).map((item) => (
            <p key={`${item.problem}-${item.correction}`}>{item.correction}</p>
          ))}
        </div>
      )}

      {masteredResult && (
        <div className="plan-summary mastered-summary">
          <strong>Corrected/mastered file created</strong>
          <span>{masteredResult.name} • {formatFileSize(masteredResult.blob.size)} • {masteredResult.bitDepth}-bit WAV</span>
          <p>After loudness: {formatLufs(masteredResult.finalAnalysis.levels.integratedLufs)} • True peak: {formatDb(masteredResult.finalAnalysis.levels.truePeakDb)} TP</p>
        </div>
      )}

      {masteredResult && hasFeature(subscriptionStatus, "processingHistory") && (
        <div className="plan-summary history-summary">
          <strong>Processing history</strong>
          {masteredResult.processingHistory.slice(0, 5).map((item, index) => (
            <p key={`${item.type}-${index}`}>{item.type.replace(/_/g, " ")} {item.valueDb ? `(${item.valueDb} dB)` : item.enabled === false ? "(skipped)" : ""}</p>
          ))}
        </div>
      )}

      <label className="slider-control">
        Intensity
        <input type="range" min="0" max="100" defaultValue="78" />
      </label>
      <label className="slider-control">
        Clarity lift
        <input type="range" min="0" max="100" defaultValue="64" />
      </label>
    </section>
  );
}

function ComparePanel({ importedAudio, analysis, masteredResult, compareVersion, compareProof, compareProofStatus, onCompareProofMode, onPendingAction, onDownloadMastered, subscriptionStatus, settings }) {
  const showingAfter = compareVersion === "after";
  const proofAudioUrl = compareProof.url || (compareProof.mode === "before" ? importedAudio?.url : "");
  const proofRequiresMaster = compareProof.mode !== "before";

  return (
    <section className="panel compare-panel" data-section="Compare">
      <header className="compact-header">
        <span>Before and after</span>
        <button type="button" onClick={() => onPendingAction(hasFeature(subscriptionStatus, "beforeAfter") ? masteredResult ? "Use the download link in the After card to save the mastered WAV." : "Run Auto Correct first to create a corrected/mastered file." : "Before/After proof modes unlock with any active plan or trial access.")}>Export A/B</button>
      </header>
      <div className="ab-switch" aria-label="Before and after switch">
        <button type="button" className={!showingAfter ? "active" : ""} onClick={() => onCompareProofMode("before")}>Before</button>
        <button type="button" className={showingAfter ? "active" : ""} disabled={!masteredResult || !hasFeature(subscriptionStatus, "beforeAfter")} onClick={() => onCompareProofMode("after")}>After</button>
        <span>{showingAfter && masteredResult ? `Mastered version selected${settings.loudnessMatchedCompare ? " • loudness match on" : ""}` : "Original version selected"}</span>
      </div>

      <div className="proof-mode-grid" aria-label="Master proof modes">
        {compareModes.map((mode) => {
          const disabled = !importedAudio || (mode.id !== "before" && (!masteredResult || !hasFeature(subscriptionStatus, "beforeAfter"))) || compareProofStatus === "rendering";
          return (
            <button key={mode.id} type="button" className={compareProof.mode === mode.id ? "active" : ""} disabled={disabled} onClick={() => onCompareProofMode(mode.id)}>
              <strong>{mode.label}</strong>
              <span>{mode.description}</span>
            </button>
          );
        })}
      </div>

      <div className="master-proof-panel">
        <div>
          <span className="eyebrow">Master proof player</span>
          <strong>{compareProofStatus === "rendering" ? "Rendering proof audio..." : compareProof.label}</strong>
          <p>{compareProof.detail}</p>
          <ProofVisual mode={compareProof.mode} status={compareProofStatus} />
        </div>
        {proofAudioUrl ? (
          <audio key={proofAudioUrl} controls preload="metadata" src={proofAudioUrl}>Your browser does not support the audio element.</audio>
        ) : (
          <span className="proof-empty">Import audio, then run Auto Correct to unlock every proof mode.</span>
        )}
        <dl>
          <div><dt>Proof LUFS</dt><dd>{Number.isFinite(compareProof.lufs) ? formatLufs(compareProof.lufs) : proofRequiresMaster && masteredResult ? formatLufs(masteredResult.finalAnalysis.levels.integratedLufs) : analysis ? formatLufs(analysis.levels.integratedLufs) : "--"}</dd></div>
          <div><dt>Proof peak</dt><dd>{Number.isFinite(compareProof.truePeakDb) ? `${formatDb(compareProof.truePeakDb)} TP` : proofRequiresMaster && masteredResult ? `${formatDb(masteredResult.finalAnalysis.levels.truePeakDb)} TP` : analysis ? `${formatDb(analysis.levels.truePeakDb)} TP` : "--"}</dd></div>
          <div><dt>File</dt><dd>{compareProof.size ? formatFileSize(compareProof.size) : proofAudioUrl ? "Playable" : "--"}</dd></div>
        </dl>
      </div>

      <div className="compare-grid">
        <div className={`compare-card before ${!showingAfter ? "selected-version" : ""}`}>
          <strong>Before</strong>
          <Waveform color="red" seed={2.2} compact peaks={importedAudio?.waveformPeaks} />
          <dl>
            <div><dt>LUFS</dt><dd>{analysis ? formatLufs(analysis.levels.integratedLufs) : "--"}</dd></div>
            <div><dt>True peak</dt><dd>{analysis ? `${formatDb(analysis.levels.truePeakDb)} TP` : "--"}</dd></div>
            <div><dt>Dynamics</dt><dd>{analysis ? `${analysis.levels.dynamicRangeDb.toFixed(1)} dB` : "--"}</dd></div>
          </dl>
        </div>
        <div className={`compare-card after ${showingAfter ? "selected-version" : ""}`}>
          <strong>After</strong>
          <Waveform color="green" seed={2.6} compact peaks={masteredResult?.waveformPeaks} />
          <dl>
            <div><dt>LUFS</dt><dd>{masteredResult ? formatLufs(masteredResult.finalAnalysis.levels.integratedLufs) : "--"}</dd></div>
            <div><dt>True peak</dt><dd>{masteredResult ? `${formatDb(masteredResult.finalAnalysis.levels.truePeakDb)} TP` : "--"}</dd></div>
            <div><dt>Limiter GR</dt><dd>{masteredResult ? `${masteredResult.limiterStats.maxReductionDb.toFixed(1)} dB` : "--"}</dd></div>
          </dl>
          {masteredResult && (
            <div className="mastered-file-actions">
              <audio controls preload="metadata" src={masteredResult.url}>Your browser does not support the audio element.</audio>
              <button type="button" onClick={onDownloadMastered}>Download final mix</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function ProjectPanel({ importedAudio, onImportClick, onPendingAction }) {
  return (
    <section className="panel project-panel" data-section="Projects">
      <header className="compact-header">
        <span>Recent projects</span>
        <button type="button" onClick={onImportClick}>Import audio</button>
      </header>
      <PanelMotion type="project-motion" />
      <div className="project-list">
        {importedAudio && (
          <button type="button" className="current-project" onClick={() => onPendingAction(`${importedAudio.name} is already loaded in the dashboard timeline.`)}>
            <span>Now</span>
            <strong>{importedAudio.name}</strong>
            <small>{formatDuration(importedAudio.duration)} loaded locally</small>
          </button>
        )}
        {["Midnight Vocals", "Bright Loop Pack", "Church Mix 02"].map((project, index) => (
          <button type="button" key={project} onClick={() => onPendingAction("Project loading will be connected in Phase 9 Save Project.")}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <strong>{project}</strong>
            <small>{index === 0 ? "Ready for mastering" : "Needs review"}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function InsightPanel({ importedAudio, suggestions, isBusy, onApplyAll, onApplySuggestion, onImportClick, appliedSuggestionIds }) {
  return (
    <section className="panel insight-panel" data-section="AI Enhance">
      <header className="compact-header">
        <span>Smart suggestions</span>
        <button type="button" onClick={importedAudio ? onApplyAll : onImportClick} disabled={isBusy}>
          {isBusy ? "Working..." : importedAudio ? "Apply all" : "Import audio"}
        </button>
      </header>
      <PanelMotion type={isBusy ? "suggestion-motion scanning" : "suggestion-motion"} />
      <div className="insight-grid">
        {suggestions.map((suggestion) => {
          const canApply = importedAudio && suggestion.actionIds.length > 0;
          const isApplied = appliedSuggestionIds.includes("all") || suggestion.actionIds.some((actionId) => appliedSuggestionIds.includes(actionId));

          return (
            <article key={suggestion.id} className={isApplied ? "insight-card applied" : "insight-card"}>
              <div>
                <strong>{suggestion.title}</strong>
                <span>{suggestion.detail}</span>
              </div>
              <button type="button" onClick={() => onApplySuggestion(suggestion)} disabled={!canApply || isBusy}>
                {isApplied ? "Reapply" : suggestion.status}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function EngineerModePanel({
  engineerSettings,
  onEngineerSettingsChange,
  onApplyPreset,
  onRender,
  onAnalyze,
  onSaveSnapshot,
  onRecallSnapshot,
  onReferenceImport,
  referenceInfo,
  referenceDelta,
  analysis,
  masteredResult,
  snapshots,
  isBusy,
  hasAudio
}) {
  const update = (key, value) => onEngineerSettingsChange({ ...engineerSettings, [key]: value });
  const meters = masteredResult?.finalAnalysis || analysis;

  return (
    <section className="panel engineer-panel" data-section="Mastering">
      <header className="compact-header">
        <span>Engineer mode</span>
        <div className="settings-actions">
          <button type="button" onClick={onAnalyze} disabled={!hasAudio || isBusy}>Analyze</button>
          <button type="button" onClick={onRender} disabled={!hasAudio || isBusy}>{isBusy ? "Rendering..." : "Render chain"}</button>
        </div>
      </header>
      <PanelMotion type={isBusy ? "ai-motion scanning" : "mixer-motion"} />

      <div className="engineer-topline">
        <label>
          Chain name
          <input value={engineerSettings.name} onChange={(event) => update("name", event.target.value)} />
        </label>
        <div className="engineer-presets">
          {engineerPresets.map((preset) => (
            <button key={preset.id} type="button" onClick={() => onApplyPreset(preset)}>{preset.name}</button>
          ))}
        </div>
      </div>

      <div className="engineer-grid">
        <div className="engineer-module">
          <header><strong>Gain + Filters</strong><span>Bypass-ready staging</span></header>
          <label>Input trim {formatSigned(engineerSettings.inputTrimDb, " dB")}<input type="range" min="-12" max="6" step="0.1" value={engineerSettings.inputTrimDb} onChange={(event) => update("inputTrimDb", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.highpassEnabled} onChange={(event) => update("highpassEnabled", event.target.checked)} />High-pass</label>
          <label>HPF {engineerSettings.highpassHz} Hz<input type="range" min="20" max="120" value={engineerSettings.highpassHz} onChange={(event) => update("highpassHz", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.lowShelfEnabled} onChange={(event) => update("lowShelfEnabled", event.target.checked)} />Low shelf</label>
          <label>Low shelf {formatSigned(engineerSettings.lowShelfDb, " dB")}<input type="range" min="-4" max="4" step="0.1" value={engineerSettings.lowShelfDb} onChange={(event) => update("lowShelfDb", Number(event.target.value))} /></label>
          <label>Low freq {engineerSettings.lowShelfHz} Hz<input type="range" min="55" max="160" value={engineerSettings.lowShelfHz} onChange={(event) => update("lowShelfHz", Number(event.target.value))} /></label>
        </div>

        <div className="engineer-module">
          <header><strong>EQ + De-ess</strong><span>Editable Auto Correct style bands</span></header>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.midBellEnabled} onChange={(event) => update("midBellEnabled", event.target.checked)} />Low-mid bell</label>
          <label>Low-mid {formatSigned(engineerSettings.midBellDb, " dB")}<input type="range" min="-4" max="3" step="0.1" value={engineerSettings.midBellDb} onChange={(event) => update("midBellDb", Number(event.target.value))} /></label>
          <label>Low-mid freq {engineerSettings.midBellHz} Hz<input type="range" min="140" max="520" value={engineerSettings.midBellHz} onChange={(event) => update("midBellHz", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.presenceEnabled} onChange={(event) => update("presenceEnabled", event.target.checked)} />Presence bell</label>
          <label>Presence {formatSigned(engineerSettings.presenceDb, " dB")}<input type="range" min="-4" max="3" step="0.1" value={engineerSettings.presenceDb} onChange={(event) => update("presenceDb", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.deEsserEnabled} onChange={(event) => update("deEsserEnabled", event.target.checked)} />De-esser</label>
          <label>De-ess {formatSigned(engineerSettings.deEsserDb, " dB")}<input type="range" min="-5" max="0" step="0.1" value={engineerSettings.deEsserDb} onChange={(event) => update("deEsserDb", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.dynamicEqEnabled} onChange={(event) => update("dynamicEqEnabled", event.target.checked)} />Dynamic EQ target</label>
        </div>

        <div className="engineer-module">
          <header><strong>Dynamics</strong><span>Bus compressor + stereo</span></header>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.compressorEnabled} onChange={(event) => update("compressorEnabled", event.target.checked)} />Compressor</label>
          <label>Threshold {formatSigned(engineerSettings.compressorThresholdDb, " dB")}<input type="range" min="-36" max="-6" step="0.5" value={engineerSettings.compressorThresholdDb} onChange={(event) => update("compressorThresholdDb", Number(event.target.value))} /></label>
          <label>Ratio {engineerSettings.compressorRatio.toFixed(1)}:1<input type="range" min="1" max="3" step="0.1" value={engineerSettings.compressorRatio} onChange={(event) => update("compressorRatio", Number(event.target.value))} /></label>
          <label>Attack {engineerSettings.compressorAttackMs} ms<input type="range" min="5" max="60" value={engineerSettings.compressorAttackMs} onChange={(event) => update("compressorAttackMs", Number(event.target.value))} /></label>
          <label>Release {engineerSettings.compressorReleaseMs} ms<input type="range" min="50" max="300" value={engineerSettings.compressorReleaseMs} onChange={(event) => update("compressorReleaseMs", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.stereoEnabled} onChange={(event) => update("stereoEnabled", event.target.checked)} />Stereo module</label>
          <label>Width {formatSigned(engineerSettings.stereoWidth, "%")}<input type="range" min="-12" max="12" value={engineerSettings.stereoWidth} onChange={(event) => update("stereoWidth", Number(event.target.value))} /></label>
          <label>Balance {formatSigned(engineerSettings.stereoBalance, "%")}<input type="range" min="-12" max="12" value={engineerSettings.stereoBalance} onChange={(event) => update("stereoBalance", Number(event.target.value))} /></label>
        </div>

        <div className="engineer-module">
          <header><strong>Color + Final</strong><span>Saturation, clipper, limiter</span></header>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.saturationEnabled} onChange={(event) => update("saturationEnabled", event.target.checked)} />Saturation</label>
          <label>Drive {formatSigned(engineerSettings.saturationDriveDb, " dB")}<input type="range" min="0" max="12" step="0.1" value={engineerSettings.saturationDriveDb} onChange={(event) => update("saturationDriveDb", Number(event.target.value))} /></label>
          <label>Mix {Math.round(engineerSettings.saturationMix * 100)}%<input type="range" min="0" max="1" step="0.01" value={engineerSettings.saturationMix} onChange={(event) => update("saturationMix", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.clipperEnabled} onChange={(event) => update("clipperEnabled", event.target.checked)} />Clipper</label>
          <label>Clip ceiling {formatSigned(engineerSettings.clipperCeilingDb, " dB")}<input type="range" min="-3" max="0" step="0.1" value={engineerSettings.clipperCeilingDb} onChange={(event) => update("clipperCeilingDb", Number(event.target.value))} /></label>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.limiterEnabled} onChange={(event) => update("limiterEnabled", event.target.checked)} />Limiter</label>
          <label>Limiter ceiling {formatSigned(engineerSettings.limiterCeilingDb, " dBTP")}<input type="range" min="-2" max="0" step="0.1" value={engineerSettings.limiterCeilingDb} onChange={(event) => update("limiterCeilingDb", Number(event.target.value))} /></label>
          <label>Output gain {formatSigned(engineerSettings.outputGainDb, " dB")}<input type="range" min="-6" max="6" step="0.1" value={engineerSettings.outputGainDb} onChange={(event) => update("outputGainDb", Number(event.target.value))} /></label>
        </div>
      </div>

      <div className="engineer-bottom-grid">
        <div className="engineer-module meters-module">
          <header><strong>Professional meters</strong><span>Current {masteredResult ? "after" : "before"} reading</span></header>
          <div className="meter-readouts">
            <div><span>Integrated</span><strong>{meters ? formatLufs(meters.levels.integratedLufs) : "--"}</strong></div>
            <div><span>True peak</span><strong>{meters ? `${formatDb(meters.levels.truePeakDb)} TP` : "--"}</strong></div>
            <div><span>RMS</span><strong>{meters ? formatDb(meters.levels.rmsDb) : "--"}</strong></div>
            <div><span>Crest</span><strong>{meters ? `${meters.levels.crestFactorDb.toFixed(1)} dB` : "--"}</strong></div>
            <div><span>Range</span><strong>{meters ? `${meters.levels.dynamicRangeDb.toFixed(1)} dB` : "--"}</strong></div>
            <div><span>Phase</span><strong>{meters ? meters.stereo.correlation.toFixed(2) : "--"}</strong></div>
          </div>
        </div>

        <div className="engineer-module reference-module">
          <header><strong>Reference matching</strong><span>{referenceInfo ? referenceInfo.name : "No reference loaded"}</span></header>
          <button type="button" onClick={onReferenceImport}>Import reference track</button>
          {referenceDelta ? (
            <div className="reference-deltas">
              <div><span>Loudness gap</span><strong>{formatSigned(referenceDelta.loudnessDb, " dB")}</strong></div>
              <div><span>Bass target</span><strong>{formatSigned(referenceDelta.bassPercent, "%")}</strong></div>
              <div><span>Brightness</span><strong>{formatSigned(referenceDelta.brightnessPercent, "%")}</strong></div>
              <div><span>Dynamics</span><strong>{formatSigned(referenceDelta.dynamicsDb, " dB")}</strong></div>
            </div>
          ) : <p>Upload a reference to compare loudness, bass, brightness, width, and dynamics.</p>}
        </div>

        <div className="engineer-module automation-module">
          <header><strong>Automation curves</strong><span>Render-time gain curve</span></header>
          <label className="module-toggle"><input type="checkbox" checked={engineerSettings.automationEnabled} onChange={(event) => update("automationEnabled", event.target.checked)} />Enable automation</label>
          <label>Start {formatSigned(engineerSettings.automationStartDb, " dB")}<input type="range" min="-6" max="6" step="0.1" value={engineerSettings.automationStartDb} onChange={(event) => update("automationStartDb", Number(event.target.value))} /></label>
          <label>End {formatSigned(engineerSettings.automationEndDb, " dB")}<input type="range" min="-6" max="6" step="0.1" value={engineerSettings.automationEndDb} onChange={(event) => update("automationEndDb", Number(event.target.value))} /></label>
          <div className="automation-curve"><i style={{ transform: `rotate(${(engineerSettings.automationEndDb - engineerSettings.automationStartDb) * 3}deg)` }} /></div>
        </div>

        <div className="engineer-module snapshot-module">
          <header><strong>Snapshots</strong><span>A/B/C/D versions</span></header>
          <button type="button" onClick={onSaveSnapshot} disabled={!masteredResult}>Save current snapshot</button>
          <div className="snapshot-list">
            {snapshots.length ? snapshots.map((snapshot) => (
              <button key={snapshot.id} type="button" onClick={() => onRecallSnapshot(snapshot)}>
                <strong>{snapshot.name}</strong>
                <span>{formatLufs(snapshot.lufs)} • {formatDb(snapshot.truePeakDb)} TP</span>
              </button>
            )) : <p>Render versions, save snapshots, then recall the best master.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

function SubscriptionPanel({ subscriptionStatus, onStartTrial, onSelectPlan, onClose }) {
  const unlockedFeatures = getFeatureList(subscriptionStatus.unlockedFeatureIds);

  return (
    <section className="panel subscription-panel" data-section="Subscription" role="dialog" aria-modal="true" aria-label="Subscription">
      <header className="compact-header">
        <span>Subscription</span>
        <div className="settings-actions">
          <button type="button" onClick={onStartTrial} disabled={subscriptionStatus.isTrialActive || Boolean(subscriptionStatus.selectedPlan)}>
            {subscriptionStatus.isTrialActive ? "Trial active" : subscriptionStatus.selectedPlan ? "Subscribed" : "Start 7-day trial"}
          </button>
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </header>
      <div className="subscription-status">
        <strong>{subscriptionStatus.label}</strong>
        <span>{subscriptionStatus.hasAccess ? "Pro tools are unlocked on this device." : "Start a 7-day trial or subscribe to unlock Auto Correct, mastering, and export."}</span>
      </div>
      {unlockedFeatures.length > 0 && (
        <div className="unlocked-features">
          <strong>Available on your access</strong>
          <div>
            {unlockedFeatures.map((feature) => (
              <span key={feature.id}>{feature.label}</span>
            ))}
          </div>
        </div>
      )}
      <div className="pricing-grid">
        {subscriptionPlans.map((plan) => {
          const isActive = subscriptionStatus.selectedPlan?.id === plan.id;
          const planFeatures = getFeatureList(plan.featureIds);
          return (
            <article key={plan.id} className={isActive ? "pricing-card active" : "pricing-card"}>
              <div>
                <strong>{plan.name}</strong>
                <span>{plan.tagline}</span>
              </div>
              <p><b>${plan.price}</b>/month</p>
              <ul>
                {planFeatures.map((feature) => <li key={feature.id}><span>{feature.label}</span><small>{feature.status}</small></li>)}
              </ul>
              <button type="button" onClick={() => onSelectPlan(plan.id)}>{isActive ? "Current plan" : "Subscribe"}</button>
            </article>
          );
        })}
      </div>
      <small className="billing-note">Payment checkout is not connected yet. These buttons activate local app access so the subscription flow can be tested before adding Stripe or another billing provider.</small>
    </section>
  );
}

function SettingsPanel({ settings, onSettingsChange, subscriptionStatus, onClose }) {
  function updateSetting(key, value) {
    onSettingsChange({ ...settings, [key]: value });
  }

  return (
    <section className="panel settings-panel" data-section="Settings" role="dialog" aria-modal="true" aria-label="Settings">
      <header className="compact-header">
        <span>Settings</span>
        <div className="settings-actions">
          <button type="button" onClick={() => onSettingsChange(defaultSettings)}>Reset defaults</button>
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </header>
      <div className="settings-grid">
        <label className="setting-control wide">
          Display name
          <input value={settings.displayName} onChange={(event) => updateSetting("displayName", event.target.value)} />
        </label>
        <label className="setting-control">
          Mastering preset
          <select value={settings.masteringPreset} onChange={(event) => updateSetting("masteringPreset", event.target.value)}>
            {['Clean', 'Warm', 'Punchy', 'Streaming', 'Gospel', 'Hip-Hop', 'R&B', 'Pop', 'Rock', 'EDM'].map((preset) => <option key={preset}>{preset}</option>)}
          </select>
        </label>
        <label className="setting-control">
          Target loudness
          <select value={settings.targetLufs} onChange={(event) => updateSetting("targetLufs", Number(event.target.value))}>
            <option value={-16}>-16 LUFS</option>
            <option value={-14}>-14 LUFS</option>
            <option value={-12}>-12 LUFS</option>
            <option value={-10}>-10 LUFS</option>
          </select>
        </label>
        <label className="setting-control">
          True peak ceiling
          <select value={settings.truePeakCeilingDb} onChange={(event) => updateSetting("truePeakCeilingDb", Number(event.target.value))}>
            <option value={-2}>-2.0 dBTP</option>
            <option value={-1.5}>-1.5 dBTP</option>
            <option value={-1}>-1.0 dBTP</option>
            <option value={-0.8}>-0.8 dBTP</option>
          </select>
        </label>
        <label className="setting-control">
          Export bit depth
          <select value={settings.preferredExportBitDepth} onChange={(event) => updateSetting("preferredExportBitDepth", Number(event.target.value))}>
            <option value={16}>16-bit WAV</option>
            <option value={24}>24-bit WAV</option>
          </select>
          {!hasFeature(subscriptionStatus, "highQualityExport") && <small>24-bit requires Pro Studio, Label, or trial access.</small>}
        </label>
        <label className="setting-toggle">
          <input type="checkbox" checked={settings.fullAutomaticMode} onChange={(event) => updateSetting("fullAutomaticMode", event.target.checked)} />
          Full automatic Auto Correct
        </label>
        <label className="setting-toggle">
          <input type="checkbox" checked={settings.loudnessMatchedCompare} onChange={(event) => updateSetting("loudnessMatchedCompare", event.target.checked)} />
          Loudness-matched comparison
        </label>
        <label className="setting-toggle">
          <input type="checkbox" checked={settings.musicalAnimations} onChange={(event) => updateSetting("musicalAnimations", event.target.checked)} />
          Musical animations
        </label>
        <label className="setting-toggle">
          <input type="checkbox" checked={settings.notifications} onChange={(event) => updateSetting("notifications", event.target.checked)} />
          Status notifications
        </label>
        <label className="setting-control wide">
          Visual intensity {settings.visualIntensity}%
          <input type="range" min="30" max="100" value={settings.visualIntensity} onChange={(event) => updateSetting("visualIntensity", Number(event.target.value))} />
        </label>
      </div>
      <div className="settings-note">
        <strong>Settings are saved on this device.</strong>
        <span>These preferences affect Auto Correct targets, export quality, visual motion, and the comparison experience.</span>
      </div>
    </section>
  );
}

export default function App() {
  const fileInputRef = useRef(null);
  const referenceInputRef = useRef(null);
  const audioRef = useRef(null);
  const audioBufferRef = useRef(null);
  const referenceUrlRef = useRef(null);
  const objectUrlRef = useRef(null);
  const masteredUrlRef = useRef(null);
  const compareProofUrlRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isArmed, setIsArmed] = useState(false);
  const [score, setScore] = useState(87);
  const [enhanced, setEnhanced] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(0);
  const [importedAudio, setImportedAudio] = useState(null);
  const [importError, setImportError] = useState("");
  const [audioError, setAudioError] = useState("");
  const [importStatus, setImportStatus] = useState("idle");
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const [activeNav, setActiveNav] = useState("Dashboard");
  const [appNotice, setAppNotice] = useState("");
  const [analysisResult, setAnalysisResult] = useState(null);
  const [diagnosisResult, setDiagnosisResult] = useState(null);
  const [correctionPlan, setCorrectionPlan] = useState(null);
  const [masteredResult, setMasteredResult] = useState(null);
  const [appliedSuggestionIds, setAppliedSuggestionIds] = useState([]);
  const [autoCorrectStatus, setAutoCorrectStatus] = useState("idle");
  const [autoCorrectStep, setAutoCorrectStep] = useState("");
  const [compareVersion, setCompareVersion] = useState("before");
  const [compareProof, setCompareProof] = useState({ mode: "before", url: "", label: "Before", detail: "Original imported track." });
  const [compareProofStatus, setCompareProofStatus] = useState("idle");
  const [subscription, setSubscription] = useState(() => readStoredSubscription());
  const [settings, setSettings] = useState(() => readStoredSettings());
  const [engineerSettings, setEngineerSettings] = useState(() => readStoredEngineerSettings());
  const [referenceInfo, setReferenceInfo] = useState(null);
  const [referenceAnalysis, setReferenceAnalysis] = useState(null);
  const [snapshots, setSnapshots] = useState([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSubscriptionOpen, setIsSubscriptionOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loop, setLoop] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);

  useEffect(() => () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    if (referenceUrlRef.current) {
      URL.revokeObjectURL(referenceUrlRef.current);
    }
    if (masteredUrlRef.current) {
      URL.revokeObjectURL(masteredUrlRef.current);
    }
    if (compareProofUrlRef.current) {
      URL.revokeObjectURL(compareProofUrlRef.current);
    }
  }, []);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = volume;
  }, [volume, importedAudio]);

  const playbackProgress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const subscriptionStatus = getSubscriptionStatus(subscription);
  const smartSuggestions = buildSmartSuggestions({ importedAudio, plan: correctionPlan });
  const referenceDelta = calculateReferenceDelta(masteredResult?.finalAnalysis || analysisResult, referenceAnalysis);
  const isCorrectionBusy = autoCorrectStatus === "analyzing" || autoCorrectStatus === "processing";
  const appStyle = {
    "--visual-intensity": settings.visualIntensity / 100
  };

  async function advanceAutoCorrectStep(step, message) {
    setAutoCorrectStep(step);
    setAppNotice(message);
    await new Promise((resolve) => window.setTimeout(resolve, hasFeature(subscriptionStatus, "priorityRendering") ? 70 : 180));
  }

  function setCompareProofUrl(nextProof, generatedUrl = "") {
    if (compareProofUrlRef.current) {
      URL.revokeObjectURL(compareProofUrlRef.current);
      compareProofUrlRef.current = null;
    }

    if (generatedUrl) {
      compareProofUrlRef.current = generatedUrl;
    }

    setCompareProof(nextProof);
  }

  async function analyzeCurrentAudio() {
    await advanceAutoCorrectStep("analyze", "Analyzing peak, loudness, dynamics, stereo balance, and frequency energy.");
    const analysis = analyzeAudioBuffer(audioBufferRef.current, { genre: "general", masteringGoal: settings.masteringPreset.toLowerCase() });

    await advanceAutoCorrectStep("diagnose", "Diagnosing real audio problems from the measured song data.");
    const diagnosis = createDiagnosis(analysis, { genre: "general" });

    await advanceAutoCorrectStep("correct", "Calculating conservative correction settings and safety limits.");
    const plan = createCorrectionPlan(analysis, diagnosis, { targetLufs: settings.targetLufs, targetCeilingDb: settings.truePeakCeilingDb });

    return { analysis, diagnosis, plan };
  }

  async function renderMasterFromPlan(plan, noticePrefix = "Smart Suggestions") {
    setAutoCorrectStatus("processing");
    await advanceAutoCorrectStep("master", "Rendering a clean corrected/mastered WAV. The original file remains untouched.");
    const rendered = await renderCorrectedMaster(audioBufferRef.current, plan, {
      analysisOptions: { genre: "general", masteringGoal: settings.masteringPreset.toLowerCase() },
      bitDepth: hasFeature(subscriptionStatus, "highQualityExport") && settings.preferredExportBitDepth === 24 ? 24 : 16
    });
    const finalDiagnosis = createDiagnosis(rendered.finalAnalysis, { genre: "general" });
    const masteredUrl = URL.createObjectURL(rendered.wavBlob);

    if (masteredUrlRef.current) {
      URL.revokeObjectURL(masteredUrlRef.current);
    }

    masteredUrlRef.current = masteredUrl;
    const nextMasteredResult = {
      name: createMasterFileName(importedAudio?.name),
      url: masteredUrl,
      blob: rendered.wavBlob,
      audioBuffer: rendered.audioBuffer,
      waveformPeaks: buildWaveformPeaks(rendered.audioBuffer),
      finalAnalysis: rendered.finalAnalysis,
      finalDiagnosis,
      limiterStats: rendered.limiterStats,
      processingHistory: rendered.processingHistory,
      bitDepth: rendered.bitDepth
    };

    setMasteredResult(nextMasteredResult);
    setEnhanced(true);
    setScore(calculateMixScore(finalDiagnosis));
    setAutoCorrectStatus("ready");
    setAutoCorrectStep("ready");
    setCompareVersion("after");
    setCompareProofUrl({ mode: "after", url: masteredUrl, label: "After", detail: "NOVAUNE mastered result." });
    setAppNotice(`${noticePrefix} rendered ${nextMasteredResult.name}. Final loudness ${formatLufs(rendered.finalAnalysis.levels.integratedLufs)}, true peak ${formatDb(rendered.finalAnalysis.levels.truePeakDb)} TP.`);

    return { rendered, nextMasteredResult };
  }

  async function handleEnhance() {
    if (!hasFeature(subscriptionStatus, "autoCorrect")) {
      openSubscriptionInfo("Auto Correct is a Pro feature. Start the 7-day trial or choose a subscription plan to unlock it.");
      return;
    }

    if (!audioBufferRef.current) {
      showNotice("Import an audio file first. Auto Correct needs decoded audio to analyze.");
      return;
    }

    setAutoCorrectStatus("analyzing");
    setAutoCorrectStep("upload");
    setAppNotice("Auto Correct is preparing the uploaded song.");

    try {
      const { analysis, diagnosis, plan } = await analyzeCurrentAudio();

      if (!settings.fullAutomaticMode) {
        setAnalysisResult(analysis);
        setDiagnosisResult(diagnosis);
        setCorrectionPlan(plan);
        setAppliedSuggestionIds([]);
        setEnhanced(true);
        setScore(calculateMixScore(diagnosis));
        setAutoCorrectStatus("ready");
        setAutoCorrectStep("correct");
        setAppNotice("Auto Correct created the analysis and correction plan. Turn on Full Automatic in Settings to render the mastered WAV automatically.");
        return;
      }

      setAnalysisResult(analysis);
      setDiagnosisResult(diagnosis);
      setCorrectionPlan(plan);
      setAppliedSuggestionIds(["all"]);
      await renderMasterFromPlan(plan, "Auto Correct");
    } catch (error) {
      setAutoCorrectStatus("error");
      setAutoCorrectStep("");
      setAppNotice(error instanceof Error ? `Auto Correct failed: ${error.message}` : "Auto Correct failed during analysis.");
    }
  }

  async function handleApplySmartSuggestion(suggestion = { title: "Smart Suggestions", actionIds: ["all"] }) {
    if (!hasFeature(subscriptionStatus, "autoCorrect")) {
      openSubscriptionInfo("Smart Suggestions use the Auto Correct engine. Start the 7-day trial or choose a subscription plan to unlock them.");
      return;
    }

    if (!audioBufferRef.current) {
      showNotice("Import an audio file first. Smart Suggestions need decoded audio to analyze.");
      return;
    }

    if (!suggestion.actionIds.length) {
      showNotice("This suggestion is informational until audio is imported and analyzed.");
      return;
    }

    setAutoCorrectStatus("analyzing");
    setAutoCorrectStep("upload");
    setAppNotice(`Smart Suggestions are preparing ${suggestion.title.toLowerCase()}.`);

    try {
      let analysis = analysisResult;
      let diagnosis = diagnosisResult;
      let plan = correctionPlan;

      if (!analysis || !diagnosis || !plan) {
        const next = await analyzeCurrentAudio();
        analysis = next.analysis;
        diagnosis = next.diagnosis;
        plan = next.plan;
        setAnalysisResult(analysis);
        setDiagnosisResult(diagnosis);
        setCorrectionPlan(plan);
        setScore(calculateMixScore(diagnosis));
      }

      const suggestionPlan = createSuggestionPlan(plan, suggestion.actionIds);
      setAppliedSuggestionIds(suggestion.actionIds.includes("all") ? ["all"] : suggestion.actionIds);
      await renderMasterFromPlan(suggestionPlan, suggestion.actionIds.includes("all") ? "Smart Suggestions" : suggestion.title);
    } catch (error) {
      setAutoCorrectStatus("error");
      setAutoCorrectStep("");
      setAppNotice(error instanceof Error ? `Smart Suggestions failed: ${error.message}` : "Smart Suggestions failed during rendering.");
    }
  }

  function showNotice(message) {
    if (!settings.notifications) return;
    setAppNotice(message);
  }

  function handleSettingsChange(nextSettings) {
    setSettings(nextSettings);
    writeStoredSettings(nextSettings);
    if (nextSettings.notifications) {
      setAppNotice("Settings saved.");
    }
  }

  function handleEngineerSettingsChange(nextSettings) {
    setEngineerSettings(nextSettings);
    writeStoredEngineerSettings(nextSettings);
  }

  function handleApplyEngineerPreset(preset) {
    const nextSettings = { ...engineerSettings, ...preset.settings, name: preset.name };
    handleEngineerSettingsChange(nextSettings);
    showNotice(`${preset.name} preset loaded into Engineer Mode.`);
  }

  async function handleEngineerAnalyze() {
    if (!audioBufferRef.current) {
      showNotice("Import an audio file first so Engineer Mode can analyze it.");
      return;
    }

    setAutoCorrectStatus("analyzing");
    setAutoCorrectStep("analyze");
    try {
      const analysis = analyzeAudioBuffer(audioBufferRef.current, { genre: "general", masteringGoal: settings.masteringPreset.toLowerCase() });
      const diagnosis = createDiagnosis(analysis, { genre: "general" });
      const plan = createEngineerPlan(engineerSettings, settings);
      setAnalysisResult(analysis);
      setDiagnosisResult(diagnosis);
      setCorrectionPlan(plan);
      setScore(calculateMixScore(diagnosis));
      setAutoCorrectStatus("ready");
      setAutoCorrectStep("correct");
      showNotice("Engineer Mode analyzed the track and prepared the manual chain.");
    } catch (error) {
      setAutoCorrectStatus("error");
      setAppNotice(error instanceof Error ? `Engineer analysis failed: ${error.message}` : "Engineer analysis failed.");
    }
  }

  async function handleRenderEngineerChain() {
    if (!hasFeature(subscriptionStatus, "autoCorrect")) {
      openSubscriptionInfo("Engineer Mode rendering uses the mastering engine. Start a trial or choose a plan to unlock it.");
      return;
    }

    if (!audioBufferRef.current) {
      showNotice("Import an audio file first before rendering the Engineer Mode chain.");
      return;
    }

    const plan = createEngineerPlan(engineerSettings, settings);
    setCorrectionPlan(plan);
    setAppliedSuggestionIds([]);

    try {
      if (!analysisResult) {
        const analysis = analyzeAudioBuffer(audioBufferRef.current, { genre: "general", masteringGoal: settings.masteringPreset.toLowerCase() });
        const diagnosis = createDiagnosis(analysis, { genre: "general" });
        setAnalysisResult(analysis);
        setDiagnosisResult(diagnosis);
      }
      await renderMasterFromPlan(plan, "Engineer Mode");
    } catch (error) {
      setAutoCorrectStatus("error");
      setAutoCorrectStep("");
      setAppNotice(error instanceof Error ? `Engineer Mode failed: ${error.message}` : "Engineer Mode failed during rendering.");
    }
  }

  function openReferencePicker() {
    referenceInputRef.current?.click();
  }

  async function importReferenceFile(file) {
    const validationError = validateAudioFile(file);
    if (validationError) {
      setAppNotice(validationError);
      return;
    }

    try {
      const audioBuffer = await decodeAudioFile(file);
      const analysis = analyzeAudioBuffer(audioBuffer, { genre: "general", masteringGoal: "reference" });
      const nextUrl = URL.createObjectURL(file);

      if (referenceUrlRef.current) {
        URL.revokeObjectURL(referenceUrlRef.current);
      }

      referenceUrlRef.current = nextUrl;
      setReferenceInfo({ name: file.name, duration: audioBuffer.duration, size: file.size, url: nextUrl });
      setReferenceAnalysis(analysis);
      showNotice(`Reference loaded: ${file.name}. Engineer Mode can now compare loudness, tone, width, and dynamics.`);
    } catch (error) {
      setAppNotice(error instanceof Error ? `Reference import failed: ${error.message}` : "Reference import failed.");
    }
  }

  function handleReferenceInputChange(event) {
    const [file] = event.target.files || [];
    if (file) {
      void importReferenceFile(file);
    }
    event.target.value = "";
  }

  function handleSaveSnapshot() {
    if (!masteredResult) {
      showNotice("Render a master first, then save it as a snapshot.");
      return;
    }

    const nextSnapshot = {
      id: `snapshot-${Date.now()}`,
      name: `${String.fromCharCode(65 + Math.min(snapshots.length, 25))}: ${engineerSettings.name}`,
      settings: engineerSettings,
      url: masteredResult.url,
      lufs: masteredResult.finalAnalysis.levels.integratedLufs,
      truePeakDb: masteredResult.finalAnalysis.levels.truePeakDb
    };
    setSnapshots((items) => [nextSnapshot, ...items].slice(0, 6));
    showNotice(`${nextSnapshot.name} saved as a session snapshot.`);
  }

  function handleRecallSnapshot(snapshot) {
    handleEngineerSettingsChange({ ...defaultEngineerSettings, ...snapshot.settings });
    showNotice(`${snapshot.name} settings recalled. Render the chain again to print that version.`);
  }

  function openSubscriptionInfo(message = "Choose a subscription plan or start the 7-day trial to unlock this feature.") {
    setActiveNav("Subscription");
    setIsSubscriptionOpen(true);
    setAppNotice(message);
  }

  function handleNavigate(item) {
    setActiveNav(item);

    if (item === "Settings") {
      setIsSettingsOpen(true);
      showNotice("Settings opened. You can adjust mastering, export, and animation preferences.");
      return;
    }

    if (item === "Subscription") {
      openSubscriptionInfo("Subscription opened. Start a trial or choose the plan that fits your workflow.");
      return;
    }

    const targetSection = item;
    const target = item === "Dashboard"
      ? document.querySelector("[data-section='Dashboard']")
      : document.querySelector(`[data-section='${targetSection}']`);

    target?.scrollIntoView({ behavior: "smooth", block: "start" });

      const pendingMessages = {
        Mastering: "Engineer Mode is active. Adjust the chain, import a reference, save snapshots, and render your own master.",
        Presets: "Presets will become functional after processing history and mastering presets are connected.",
        Settings: "Settings are ready. You can change mastering targets, automatic mode, export quality, and visual motion.",
        "AI Enhance": "Smart Suggestions are ready. Import audio, then apply one suggestion or apply the full correction plan.",
      Compare: "Compare is visible now with proof playback, loudness matching, difference, artifacts, and speaker previews.",
      Projects: "Projects are visible now. Saving/loading projects starts in Phase 9.",
      Subscription: "Subscription controls are available. Start a 7-day trial or choose a monthly plan.",
      Dashboard: "Dashboard is active. Import Audio is the currently working completed feature."
    };

    showNotice(pendingMessages[item]);
  }

  async function handleCompareProofMode(mode) {
    const selectedMode = compareModes.find((item) => item.id === mode);
    if (!selectedMode) return;

    if (!importedAudio || !audioBufferRef.current) {
      showNotice("Import audio first before using Before/After proof modes.");
      return;
    }

    if (mode === "before") {
      setCompareVersion("before");
      setCompareProofStatus("idle");
      setCompareProofUrl({ mode, url: importedAudio.url, label: selectedMode.label, detail: selectedMode.description });
      return;
    }

    if (!hasFeature(subscriptionStatus, "beforeAfter")) {
      openSubscriptionInfo("Advanced Before/After proof modes unlock with any active plan or trial access.");
      return;
    }

    if (!masteredResult?.audioBuffer) {
      showNotice("Run Auto Correct or Smart Suggestions first to create the After master.");
      return;
    }

    if (mode === "after") {
      setCompareVersion("after");
      setCompareProofStatus("idle");
      setCompareProofUrl({ mode, url: masteredResult.url, label: selectedMode.label, detail: selectedMode.description });
      return;
    }

    setCompareProofStatus("rendering");
    setAppNotice(`Rendering ${selectedMode.label} proof audio.`);

    try {
      const originalAnalysis = analysisResult || analyzeAudioBuffer(audioBufferRef.current, { genre: "general" });
      const afterAnalysis = masteredResult.finalAnalysis;
      const loudnessMatchDb = clamp(originalAnalysis.levels.integratedLufs - afterAnalysis.levels.integratedLufs, -12, 12);
      let proofBuffer;

      if (mode === "difference") {
        proofBuffer = createDifferenceBuffer(audioBufferRef.current, masteredResult.audioBuffer, { afterGainDb: loudnessMatchDb });
      } else if (mode === "artifacts") {
        proofBuffer = createDifferenceBuffer(audioBufferRef.current, masteredResult.audioBuffer, { afterGainDb: loudnessMatchDb, artifactsOnly: true });
      } else if (mode === "loudness_matched") {
        proofBuffer = createGainMatchedBuffer(masteredResult.audioBuffer, loudnessMatchDb);
      } else {
        proofBuffer = await renderSpeakerPreview(masteredResult.audioBuffer, mode);
      }

      const blob = encodeWav(proofBuffer, { bitDepth: 16 });
      const proofUrl = URL.createObjectURL(blob);
      const proofAnalysis = analyzeAudioBuffer(proofBuffer, { genre: "general" });

      setCompareVersion(mode === "loudness_matched" ? "after" : compareVersion);
      setCompareProofStatus("ready");
      setCompareProofUrl(
        {
          mode,
          url: proofUrl,
          label: selectedMode.label,
          detail: selectedMode.description,
          size: blob.size,
          lufs: proofAnalysis.levels.integratedLufs,
          truePeakDb: proofAnalysis.levels.truePeakDb
        },
        proofUrl
      );
      showNotice(`${selectedMode.label} proof is ready to play.`);
    } catch (error) {
      setCompareProofStatus("error");
      showNotice(error instanceof Error ? `${selectedMode.label} failed: ${error.message}` : `${selectedMode.label} failed to render.`);
    }
  }

  function handleExportMaster() {
    if (!hasFeature(subscriptionStatus, "wavExport")) {
      openSubscriptionInfo("Download/export is locked. Start the 7-day trial or subscribe to download the final mix.");
      return;
    }

    if (!masteredResult) {
      showNotice(importedAudio ? "Run Auto Correct first to create a corrected/mastered WAV." : "Import an audio file first, then run Auto Correct.");
      return;
    }

    const link = document.createElement("a");
    link.href = masteredResult.url;
    link.download = masteredResult.name;
    link.click();
    showNotice(`Export started for ${masteredResult.name}.`);
  }

  function handleStartTrial() {
    if (subscriptionStatus.hasAccess) {
      showNotice(`Access is already active: ${subscriptionStatus.label}.`);
      return;
    }

    const nextSubscription = { planId: null, trialStartedAt: new Date().toISOString() };
    setSubscription(nextSubscription);
    writeStoredSubscription(nextSubscription);
    showNotice(`Your ${TRIAL_DAYS}-day trial has started. Auto Correct, mastering, and export are unlocked.`);
  }

  function handleSelectPlan(planId) {
    const selectedPlan = subscriptionPlans.find((plan) => plan.id === planId);
    if (!selectedPlan) return;

    const nextSubscription = { planId, trialStartedAt: subscription.trialStartedAt || null, subscribedAt: new Date().toISOString() };
    setSubscription(nextSubscription);
    writeStoredSubscription(nextSubscription);
    showNotice(`${selectedPlan.name} is active locally at $${selectedPlan.price}/month. Connect real billing before production launch.`);
  }

  function openImportPicker() {
    fileInputRef.current?.click();
  }

  async function handlePlayPause() {
    if (!audioRef.current || !importedAudio) {
      showNotice("Import an audio file first, then the transport controls can play it.");
      return;
    }

    setAudioError("");

    if (audioRef.current.paused) {
      try {
        await audioRef.current.play();
      } catch (error) {
        setIsPlaying(false);
        setAudioError(error instanceof Error ? `Playback failed: ${error.message}` : "Playback failed in this browser.");
      }
      return;
    }

    audioRef.current.pause();
  }

  function handleStop() {
    if (!audioRef.current) return;
    audioRef.current.pause();
    audioRef.current.currentTime = 0;
    setCurrentTime(0);
    setIsPlaying(false);
  }

  function handleSkip(secondsToSkip) {
    if (!audioRef.current || !duration) return;
    const nextTime = Math.min(duration, Math.max(0, audioRef.current.currentTime + secondsToSkip));
    audioRef.current.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  function handleSeek(nextTime) {
    if (!audioRef.current) return;
    const safeTime = Math.min(duration || 0, Math.max(0, nextTime));
    audioRef.current.currentTime = safeTime;
    setCurrentTime(safeTime);
  }

  function handleVolumeChange(nextVolume) {
    const safeVolume = Math.min(1, Math.max(0, nextVolume));
    setVolume(safeVolume);
    setMuted(safeVolume === 0);
  }

  function handleToggleMute() {
    setMuted((value) => !value);
  }

  function handleAudioLoadedMetadata() {
    if (!audioRef.current) return;
    const nextDuration = Number.isFinite(audioRef.current.duration) ? audioRef.current.duration : importedAudio?.duration || 0;
    setDuration(nextDuration);
  }

  function handleAudioTimeUpdate() {
    if (!audioRef.current) return;
    setCurrentTime(audioRef.current.currentTime || 0);
  }

  function handleAudioError() {
    setIsPlaying(false);
    setAudioError("The browser could not play this audio file. Try importing a WAV or MP3 file.");
  }

  async function importAudioFile(file) {
    setImportError("");
    setAudioError("");

    const validationError = validateAudioFile(file);
    if (validationError) {
      setImportStatus("error");
      setImportError(validationError);
      return;
    }

    setImportStatus("loading");

    try {
      if (audioRef.current) {
        audioRef.current.pause();
      }

      const audioBuffer = await decodeAudioFile(file);
      const nextUrl = URL.createObjectURL(file);

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }

      objectUrlRef.current = nextUrl;
      audioBufferRef.current = audioBuffer;
      setImportedAudio({
        name: file.name,
        size: file.size,
        type: file.type || getFileExtension(file.name).toUpperCase(),
        url: nextUrl,
        duration: audioBuffer.duration,
        sampleRate: audioBuffer.sampleRate,
        channels: audioBuffer.numberOfChannels,
        waveformPeaks: buildWaveformPeaks(audioBuffer)
      });
      setSelectedTrack(0);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(audioBuffer.duration);
      setAnalysisResult(null);
      setDiagnosisResult(null);
      setCorrectionPlan(null);
      setMasteredResult(null);
      setAppliedSuggestionIds([]);
      if (masteredUrlRef.current) {
        URL.revokeObjectURL(masteredUrlRef.current);
        masteredUrlRef.current = null;
      }
      setEnhanced(false);
      setScore(87);
      setAutoCorrectStatus("idle");
      setAutoCorrectStep("upload");
      setCompareVersion("before");
      setCompareProofStatus("idle");
      setCompareProofUrl({ mode: "before", url: nextUrl, label: "Before", detail: "Original imported track." });
      setImportStatus("ready");
    } catch (error) {
      setImportStatus("error");
      setImportError(error instanceof Error ? error.message : "Audio import failed for an unknown reason.");
    }
  }

  function handleFileInputChange(event) {
    const [file] = event.target.files || [];
    if (file) {
      void importAudioFile(file);
    }
    event.target.value = "";
  }

  function hasDraggedFiles(event) {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
  }

  function handleDragEnter(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    setIsDraggingAudio(true);
  }

  function handleDragOver(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDraggingAudio(true);
  }

  function handleDragLeave(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsDraggingAudio(false);
    }
  }

  function handleDrop(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    setIsDraggingAudio(false);

    const [file] = event.dataTransfer.files || [];
    if (file) {
      void importAudioFile(file);
    }
  }

  return (
    <div className={`app-shell ${settings.musicalAnimations ? "music-motion-on" : "music-motion-off"}`} style={appStyle}>
      {settings.musicalAnimations && <MusicAtmosphere />}
      <input
        ref={fileInputRef}
        className="file-input"
        type="file"
        accept={ACCEPTED_AUDIO_INPUT}
        onChange={handleFileInputChange}
      />
      <input
        ref={referenceInputRef}
        className="file-input"
        type="file"
        accept={ACCEPTED_AUDIO_INPUT}
        onChange={handleReferenceInputChange}
      />
      <Sidebar activeNav={activeNav} onNavigate={handleNavigate} />
      <main className="dashboard">
        <header className="topbar" data-section="Dashboard">
          <div className="mobile-brand">NOVAUNE</div>
          <Transport
            isPlaying={isPlaying}
            isArmed={isArmed}
            setIsArmed={setIsArmed}
            importedAudio={importedAudio}
            currentTime={currentTime}
            duration={duration}
            loop={loop}
            volume={volume}
            muted={muted}
            onPlayPause={handlePlayPause}
            onStop={handleStop}
            onSkip={handleSkip}
            onSeek={handleSeek}
            onToggleLoop={() => setLoop((value) => !value)}
            onVolumeChange={handleVolumeChange}
            onToggleMute={handleToggleMute}
          />
          <div className="top-actions">
            <button type="button" onClick={() => setIsSettingsOpen(true)}>Settings</button>
            <button type="button" onClick={() => openSubscriptionInfo("Subscription information is below. Start a trial or choose the plan that fits your workflow.")}>Subscription</button>
            <button type="button" onClick={() => showNotice("Invite/collaboration is not connected yet.")}>Invite</button>
            <button type="button" className="export-button" onClick={handleExportMaster}>Export master</button>
          </div>
        </header>

        {appNotice && (
          <div className="app-notice" role="status">
            <span>{appNotice}</span>
            <button type="button" onClick={() => setAppNotice("")}>Dismiss</button>
          </div>
        )}

        <section className="hero-row">
          <div>
            <span className="eyebrow">All-in-one music perfection suite</span>
            <h2>Enhance tracks, compare changes, and master with AI guidance.</h2>
            {settings.musicalAnimations && <HeroEqualizer />}
          </div>
          <LiveMeters
            analysis={analysisResult}
            masteredResult={masteredResult}
            score={score}
            playbackProgress={playbackProgress}
            isPlaying={isPlaying}
          />
        </section>

        <ProcessingTimeline activeStep={autoCorrectStep} hasAudio={Boolean(importedAudio)} masteredResult={masteredResult} />

        <div className="dashboard-grid">
          <StudioBoard
            selectedTrack={selectedTrack}
            setSelectedTrack={setSelectedTrack}
            importedAudio={importedAudio}
            importError={importError}
            importStatus={importStatus}
            isDraggingAudio={isDraggingAudio}
            onImportClick={openImportPicker}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            audioRef={audioRef}
            audioError={audioError}
            currentTime={currentTime}
            duration={duration}
            playbackProgress={playbackProgress}
            loop={loop}
            muted={muted}
            onAudioLoadedMetadata={handleAudioLoadedMetadata}
            onAudioTimeUpdate={handleAudioTimeUpdate}
            onAudioPlay={() => setIsPlaying(true)}
            onAudioPause={() => setIsPlaying(false)}
            onAudioEnded={() => setIsPlaying(false)}
            onAudioError={handleAudioError}
            isPlaying={isPlaying}
          />
          <AiPanel
            score={score}
            enhanced={enhanced}
            onEnhance={handleEnhance}
            onPendingAction={showNotice}
            analysis={analysisResult}
            diagnosis={diagnosisResult}
            plan={correctionPlan}
            masteredResult={masteredResult}
            autoCorrectStatus={autoCorrectStatus}
            activeStep={autoCorrectStep}
            subscriptionStatus={subscriptionStatus}
          />
          <Mixer selectedTrack={selectedTrack} onPendingAction={showNotice} />
          <EngineerModePanel
            engineerSettings={engineerSettings}
            onEngineerSettingsChange={handleEngineerSettingsChange}
            onApplyPreset={handleApplyEngineerPreset}
            onRender={handleRenderEngineerChain}
            onAnalyze={handleEngineerAnalyze}
            onSaveSnapshot={handleSaveSnapshot}
            onRecallSnapshot={handleRecallSnapshot}
            onReferenceImport={openReferencePicker}
            referenceInfo={referenceInfo}
            referenceDelta={referenceDelta}
            analysis={analysisResult}
            masteredResult={masteredResult}
            snapshots={snapshots}
            isBusy={isCorrectionBusy}
            hasAudio={Boolean(importedAudio)}
          />
          <ComparePanel
            importedAudio={importedAudio}
            analysis={analysisResult}
            masteredResult={masteredResult}
            compareVersion={compareVersion}
            compareProof={compareProof}
            compareProofStatus={compareProofStatus}
            onCompareProofMode={handleCompareProofMode}
            onPendingAction={showNotice}
            onDownloadMastered={handleExportMaster}
            subscriptionStatus={subscriptionStatus}
            settings={settings}
          />
          <ProjectPanel importedAudio={importedAudio} onImportClick={openImportPicker} onPendingAction={showNotice} />
          <InsightPanel
            importedAudio={importedAudio}
            suggestions={smartSuggestions}
            isBusy={isCorrectionBusy}
            onApplyAll={() => handleApplySmartSuggestion({ title: "Apply all", actionIds: ["all"] })}
            onApplySuggestion={handleApplySmartSuggestion}
            onImportClick={openImportPicker}
            appliedSuggestionIds={appliedSuggestionIds}
          />
        </div>
        {isSubscriptionOpen && (
          <div className="settings-modal-backdrop" onMouseDown={() => setIsSubscriptionOpen(false)}>
            <div className="subscription-modal" onMouseDown={(event) => event.stopPropagation()}>
              <SubscriptionPanel
                subscriptionStatus={subscriptionStatus}
                onStartTrial={handleStartTrial}
                onSelectPlan={handleSelectPlan}
                onClose={() => setIsSubscriptionOpen(false)}
              />
            </div>
          </div>
        )}
        {isSettingsOpen && (
          <div className="settings-modal-backdrop" onMouseDown={() => setIsSettingsOpen(false)}>
            <div className="settings-modal" onMouseDown={(event) => event.stopPropagation()}>
              <SettingsPanel
                settings={settings}
                onSettingsChange={handleSettingsChange}
                subscriptionStatus={subscriptionStatus}
                onClose={() => setIsSettingsOpen(false)}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
