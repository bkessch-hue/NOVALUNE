const DEFAULT_PROFILE = {
  targetLufs: -14,
  minDynamicRangeDb: 7,
  maxDynamicRangeDb: 18,
  maxTruePeakDb: -1,
  maxClippingPercent: 0.005,
  maxDcOffset: 0.01,
  maxStereoImbalance: 0.12,
  minStereoCorrelation: 0.1,
  maxLowFrequencyBuildup: 0.58,
  maxLowMidBuildup: 0.55,
  maxHarshnessScore: 0.62,
  maxSibilanceScore: 0.64,
  maxSilencePercent: 20
};

const GENRE_OVERRIDES = {
  hiphop: { targetLufs: -10, maxLowFrequencyBuildup: 0.72 },
  edm: { targetLufs: -9, minDynamicRangeDb: 5, maxLowFrequencyBuildup: 0.7 },
  gospel: { targetLufs: -13, minDynamicRangeDb: 8 },
  acoustic: { targetLufs: -16, minDynamicRangeDb: 10, maxHarshnessScore: 0.56 },
  podcast: { targetLufs: -16, maxLowFrequencyBuildup: 0.5 }
};

function mergeProfile(options = {}) {
  const genreKey = String(options.genre || "general").toLowerCase().replace(/[^a-z0-9]/g, "");
  return {
    ...DEFAULT_PROFILE,
    ...(GENRE_OVERRIDES[genreKey] || {}),
    ...(options.referenceProfile || {})
  };
}

function severity(value, warning, critical) {
  if (critical === warning) return 0;
  return Math.min(1, Math.max(0, (value - warning) / (critical - warning)));
}

function addIssue(issues, issue) {
  issues.push({
    severity: Math.round(Math.min(1, Math.max(0, issue.severity)) * 100) / 100,
    timestamp: issue.timestamp ?? null,
    ...issue
  });
}

export function createDiagnosis(analysis, options = {}) {
  const profile = mergeProfile({ ...analysis.profile, ...options });
  const issues = [];
  const { levels, spectrum, stereo } = analysis;

  if (levels.clippingPercent > profile.maxClippingPercent || levels.truePeakDb > -0.1) {
    addIssue(issues, {
      type: "clipping",
      label: "Clipping or unsafe peak level",
      severity: Math.max(severity(levels.clippingPercent, profile.maxClippingPercent, 0.08), severity(levels.truePeakDb, -0.3, 1)),
      measurement: { clippingPercent: levels.clippingPercent, truePeakDb: levels.truePeakDb },
      recommendation: "Reduce gain before downstream processing and use a safety limiter."
    });
  }

  if (Math.abs(levels.dcOffset) > profile.maxDcOffset) {
    addIssue(issues, {
      type: "dc_offset",
      label: "DC offset detected",
      severity: severity(Math.abs(levels.dcOffset), profile.maxDcOffset, 0.08),
      measurement: { dcOffset: levels.dcOffset },
      recommendation: "Remove subsonic/DC energy with high-pass filtering."
    });
  }

  if (spectrum.lowFrequencyBuildup > profile.maxLowFrequencyBuildup) {
    addIssue(issues, {
      type: "excessive_low_end",
      label: "Excessive low-frequency energy",
      severity: severity(spectrum.lowFrequencyBuildup, profile.maxLowFrequencyBuildup, 1),
      measurement: { lowFrequencyBuildup: spectrum.lowFrequencyBuildup, lowFrequencyEnergy: spectrum.lowFrequencyEnergy },
      recommendation: "Apply conservative low-shelf reduction or high-pass filtering when safe."
    });
  }

  if (spectrum.lowMidBuildup > profile.maxLowMidBuildup) {
    addIssue(issues, {
      type: "muddiness",
      label: "Low-mid muddiness",
      severity: severity(spectrum.lowMidBuildup, profile.maxLowMidBuildup, 1),
      measurement: { lowMidBuildup: spectrum.lowMidBuildup },
      recommendation: "Reduce the low-mid area slightly to improve separation."
    });
  }

  if (spectrum.harshnessScore > profile.maxHarshnessScore) {
    addIssue(issues, {
      type: "harshness",
      label: "Upper-mid harshness",
      severity: severity(spectrum.harshnessScore, profile.maxHarshnessScore, 1),
      measurement: { harshnessScore: spectrum.harshnessScore, spectralCentroidHz: spectrum.spectralCentroidHz },
      recommendation: "Use a small upper-mid bell cut or dynamic EQ in later processing."
    });
  }

  if (spectrum.sibilanceScore > profile.maxSibilanceScore) {
    addIssue(issues, {
      type: "sibilance",
      label: "Potential sibilance",
      severity: severity(spectrum.sibilanceScore, profile.maxSibilanceScore, 1),
      measurement: { sibilanceScore: spectrum.sibilanceScore },
      recommendation: "Use gentle de-essing around the presence band in later processing."
    });
  }

  if (levels.integratedLufs < profile.targetLufs - 5 && levels.truePeakDb < profile.maxTruePeakDb - 2) {
    addIssue(issues, {
      type: "under_loud",
      label: "Loudness is below target with usable headroom",
      severity: Math.min(1, (profile.targetLufs - levels.integratedLufs) / 12),
      measurement: { integratedLufs: levels.integratedLufs, targetLufs: profile.targetLufs, truePeakDb: levels.truePeakDb },
      recommendation: "Raise level carefully while preserving peak headroom."
    });
  }

  if (levels.dynamicRangeDb < profile.minDynamicRangeDb) {
    addIssue(issues, {
      type: "over_compressed",
      label: "Dynamic range is already restricted",
      severity: Math.min(1, (profile.minDynamicRangeDb - levels.dynamicRangeDb) / profile.minDynamicRangeDb),
      measurement: { dynamicRangeDb: levels.dynamicRangeDb, minDynamicRangeDb: profile.minDynamicRangeDb },
      recommendation: "Avoid additional compression and limiting."
    });
  }

  if (Math.abs(stereo.balance) > profile.maxStereoImbalance) {
    addIssue(issues, {
      type: "stereo_imbalance",
      label: "Stereo balance is uneven",
      severity: severity(Math.abs(stereo.balance), profile.maxStereoImbalance, 0.45),
      measurement: { stereoBalance: stereo.balance, leftRmsDb: stereo.leftRmsDb, rightRmsDb: stereo.rightRmsDb },
      recommendation: "Apply conservative channel balance correction."
    });
  }

  if (stereo.correlation < profile.minStereoCorrelation) {
    addIssue(issues, {
      type: "phase_risk",
      label: "Low stereo correlation",
      severity: Math.min(1, (profile.minStereoCorrelation - stereo.correlation + 0.1) / 0.5),
      measurement: { stereoCorrelation: stereo.correlation },
      recommendation: "Avoid stereo widening and check mono compatibility."
    });
  }

  if (levels.silencePercent > profile.maxSilencePercent) {
    addIssue(issues, {
      type: "excessive_silence",
      label: "Long silence or very quiet sections",
      severity: severity(levels.silencePercent, profile.maxSilencePercent, 60),
      measurement: { silencePercent: levels.silencePercent, noiseFloorDb: levels.noiseFloorDb },
      recommendation: "Flag quiet sections for review before mastering."
    });
  }

  return {
    id: `diagnosis-${Date.now()}`,
    profile,
    issues: issues.sort((a, b) => b.severity - a.severity),
    summary: {
      issueCount: issues.length,
      criticalCount: issues.filter((issue) => issue.severity >= 0.75).length,
      highestSeverity: issues.reduce((max, issue) => Math.max(max, issue.severity), 0)
    }
  };
}
