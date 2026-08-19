const SAFETY_LIMITS = {
  maxGainBoostDb: 6,
  maxGainCutDb: -8,
  maxEqBoostDb: 2,
  maxEqCutDb: -4,
  maxCompressionRatio: 2.5,
  maxLimiterGainReductionDb: 4,
  maxStereoChange: 0.12
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 2) {
  return Number(value.toFixed(digits));
}

function findIssue(diagnosis, type) {
  return diagnosis.issues.find((issue) => issue.type === type);
}

function addEqMove(plan, move) {
  plan.eq.push({
    id: `eq-${plan.eq.length + 1}`,
    enabled: true,
    ...move,
    gainDb: round(clamp(move.gainDb, SAFETY_LIMITS.maxEqCutDb, SAFETY_LIMITS.maxEqBoostDb), 2),
    q: round(clamp(move.q, 0.4, 6), 2)
  });
}

export function createCorrectionPlan(analysis, diagnosis, options = {}) {
  const targetLufs = options.targetLufs ?? diagnosis.profile.targetLufs;
  const targetCeilingDb = options.targetCeilingDb ?? -1;
  const plan = {
    id: `plan-${Date.now()}`,
    engineVersion: "decision-engine-v1",
    mode: "automatic-safe",
    safetyLimits: SAFETY_LIMITS,
    target: {
      integratedLufs: targetLufs,
      truePeakCeilingDb: targetCeilingDb
    },
    gain: {
      inputTrimDb: 0,
      outputGainDb: 0,
      reason: "No gain change needed."
    },
    eq: [],
    dynamics: {
      compressor: { enabled: false, reason: "Compression not needed based on current measurements." },
      noiseGate: { enabled: false, reason: "Noise gate not needed based on current measurements." }
    },
    stereo: { enabled: false, widthChange: 0, balanceCorrection: 0, reason: "Stereo correction not needed." },
    limiter: { enabled: true, ceilingDb: targetCeilingDb, expectedGainReductionDb: 0, reason: "Final safety limiter protects against clipping." },
    explanations: [],
    reversibleActions: []
  };

  const clipping = findIssue(diagnosis, "clipping");
  const underLoud = findIssue(diagnosis, "under_loud");
  const overCompressed = findIssue(diagnosis, "over_compressed");
  const lowEnd = findIssue(diagnosis, "excessive_low_end");
  const muddiness = findIssue(diagnosis, "muddiness");
  const harshness = findIssue(diagnosis, "harshness");
  const sibilance = findIssue(diagnosis, "sibilance");
  const dcOffset = findIssue(diagnosis, "dc_offset");
  const stereoImbalance = findIssue(diagnosis, "stereo_imbalance");
  const phaseRisk = findIssue(diagnosis, "phase_risk");

  if (clipping) {
    const trim = clamp(targetCeilingDb - analysis.levels.truePeakDb - 0.2, SAFETY_LIMITS.maxGainCutDb, 0);
    plan.gain.inputTrimDb = round(trim, 2);
    plan.gain.reason = "Unsafe peaks/clipping were detected, so the engine trims input level before processing.";
    plan.explanations.push({
      problem: clipping.label,
      measurement: clipping.measurement,
      correction: `Apply ${plan.gain.inputTrimDb} dB input trim before processing.`,
      before: `${round(analysis.levels.truePeakDb)} dBTP`,
      after: `Target below ${targetCeilingDb} dBTP`
    });
    plan.reversibleActions.push("input_trim");
  }

  if (dcOffset) {
    addEqMove(plan, {
      type: "highpass",
      frequencyHz: 25,
      gainDb: 0,
      q: 0.71,
      reason: "DC offset/subsonic energy was detected.",
      measurement: dcOffset.measurement
    });
    plan.reversibleActions.push("dc_highpass");
  }

  if (lowEnd) {
    const gainDb = -1 - lowEnd.severity * 2.2;
    addEqMove(plan, {
      type: "low_shelf",
      frequencyHz: 95,
      gainDb,
      q: 0.7,
      reason: "Low-frequency energy is high relative to the track profile.",
      measurement: lowEnd.measurement
    });
    plan.explanations.push({
      problem: lowEnd.label,
      measurement: lowEnd.measurement,
      correction: "Apply a conservative low-shelf reduction around the bass region.",
      before: round(analysis.spectrum.lowFrequencyBuildup),
      after: "Expected lower bass buildup after processing"
    });
    plan.reversibleActions.push("low_shelf_correction");
  }

  if (muddiness) {
    addEqMove(plan, {
      type: "bell",
      frequencyHz: 220,
      gainDb: -0.8 - muddiness.severity * 2.4,
      q: 1.05 + muddiness.severity * 0.55,
      reason: "Low-mid buildup can mask vocal and instrument separation.",
      measurement: muddiness.measurement
    });
    plan.explanations.push({
      problem: muddiness.label,
      measurement: muddiness.measurement,
      correction: "Reduce low-mid buildup slightly to improve clarity.",
      before: round(analysis.spectrum.lowMidBuildup),
      after: "Expected improved low-mid separation"
    });
    plan.reversibleActions.push("low_mid_bell_correction");
  }

  if (harshness) {
    addEqMove(plan, {
      type: "bell",
      frequencyHz: clamp(Math.round(analysis.spectrum.spectralCentroidHz * 1.2), 2500, 5200),
      gainDb: -0.7 - harshness.severity * 2.1,
      q: 1.2 + harshness.severity,
      reason: "Upper-mid energy is elevated relative to the rest of the spectrum.",
      measurement: harshness.measurement
    });
    plan.reversibleActions.push("harshness_bell_correction");
  }

  if (sibilance) {
    addEqMove(plan, {
      type: "bell",
      frequencyHz: 7200,
      gainDb: -0.6 - sibilance.severity * 1.7,
      q: 2.4,
      reason: "Presence-band energy suggests possible sibilance.",
      measurement: sibilance.measurement
    });
    plan.reversibleActions.push("sibilance_dynamic_eq_placeholder");
  }

  if (!overCompressed && analysis.levels.dynamicRangeDb > diagnosis.profile.minDynamicRangeDb + 3 && analysis.levels.crestFactorDb > 10) {
    const neededLoudness = clamp(targetLufs - analysis.levels.integratedLufs, 0, 8);
    if (neededLoudness > 2 || analysis.levels.crestFactorDb > 13) {
      const ratio = clamp(1.25 + neededLoudness / 8 + (analysis.levels.crestFactorDb - 10) / 20, 1.25, SAFETY_LIMITS.maxCompressionRatio);
      plan.dynamics.compressor = {
        enabled: true,
        thresholdDb: round(analysis.levels.rmsDb + 4, 2),
        ratio: round(ratio, 2),
        attackMs: round(clamp(12 + analysis.transients.transientStrength * 80, 8, 35), 1),
        releaseMs: round(clamp(90 + analysis.levels.loudnessRange * 12, 80, 220), 1),
        makeupGainDb: round(clamp(neededLoudness * 0.25, 0, 2), 2),
        reason: "Dynamic range and crest factor indicate gentle compression may help controlled loudness."
      };
      plan.reversibleActions.push("gentle_bus_compression");
    }
  }

  plan.dynamics.noiseGate = {
    enabled: false,
    reason: "Automatic gating is disabled for full-song mastering to preserve musical tails and avoid pumping artifacts."
  };

  if (stereoImbalance) {
    plan.stereo = {
      enabled: true,
      widthChange: phaseRisk ? 0 : 0.02,
      balanceCorrection: round(clamp(-analysis.stereo.balance * 0.5, -SAFETY_LIMITS.maxStereoChange, SAFETY_LIMITS.maxStereoChange), 3),
      reason: "Left/right RMS energy is uneven, so the plan applies a small balance correction."
    };
    plan.reversibleActions.push("stereo_balance_correction");
  } else if (phaseRisk) {
    plan.stereo.reason = "Low stereo correlation detected. Stereo widening is disabled for safety.";
  }

  const availableHeadroom = targetCeilingDb - analysis.levels.truePeakDb - plan.gain.inputTrimDb;
  const loudnessGap = targetLufs - analysis.levels.integratedLufs;
  const safeOutputGain = clamp(Math.min(loudnessGap, availableHeadroom + 2), 0, SAFETY_LIMITS.maxGainBoostDb);

  if (underLoud && safeOutputGain > 0.5) {
    plan.gain.outputGainDb = round(safeOutputGain, 2);
    plan.gain.reason = `${plan.gain.reason} Output gain is calculated from loudness gap and remaining peak headroom.`;
    plan.reversibleActions.push("output_gain");
  }

  plan.limiter.expectedGainReductionDb = round(
    clamp(Math.max(0, analysis.levels.truePeakDb + plan.gain.inputTrimDb + plan.gain.outputGainDb - targetCeilingDb), 0, SAFETY_LIMITS.maxLimiterGainReductionDb),
    2
  );

  if (plan.limiter.expectedGainReductionDb >= SAFETY_LIMITS.maxLimiterGainReductionDb) {
    plan.warnings = ["Projected limiter reduction is at the safety limit. Automatic mastering should avoid further loudness increases."];
  } else {
    plan.warnings = [];
  }

  return plan;
}
