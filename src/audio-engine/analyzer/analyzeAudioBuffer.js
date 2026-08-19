const DB_FLOOR = -120;
const BAND_DEFINITIONS = [
  { key: "subBass", label: "Sub bass", low: 20, high: 60 },
  { key: "bass", label: "Bass", low: 60, high: 120 },
  { key: "lowMid", label: "Low mid", low: 120, high: 350 },
  { key: "mid", label: "Mid", low: 350, high: 2000 },
  { key: "upperMid", label: "Upper mid", low: 2000, high: 5000 },
  { key: "presence", label: "Presence", low: 5000, high: 9000 },
  { key: "air", label: "Air", low: 9000, high: 18000 }
];

function amplitudeToDb(value) {
  if (!Number.isFinite(value) || value <= 0) return DB_FLOOR;
  return Math.max(DB_FLOOR, 20 * Math.log10(value));
}

function powerToDb(value) {
  if (!Number.isFinite(value) || value <= 0) return DB_FLOOR;
  return Math.max(DB_FLOOR, 10 * Math.log10(value));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function percentile(values, amount) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = clamp(Math.round((sorted.length - 1) * amount), 0, sorted.length - 1);
  return sorted[index];
}

function sampleDownmix(audioBuffer, maxSamples = 220500) {
  const stride = Math.max(1, Math.floor(audioBuffer.length / maxSamples));
  const samples = [];

  for (let index = 0; index < audioBuffer.length; index += stride) {
    let value = 0;
    for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
      value += audioBuffer.getChannelData(channel)[index] || 0;
    }
    samples.push(value / audioBuffer.numberOfChannels);
  }

  return { samples, stride };
}

function estimateTruePeak(audioBuffer) {
  let peak = 0;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);
    for (let index = 1; index < samples.length; index += 1) {
      const previous = samples[index - 1];
      const current = samples[index];
      peak = Math.max(peak, Math.abs(previous), Math.abs(current));

      for (let step = 1; step < 4; step += 1) {
        const interpolated = previous + ((current - previous) * step) / 4;
        peak = Math.max(peak, Math.abs(interpolated));
      }
    }
  }

  return peak;
}

function analyzeLevels(audioBuffer) {
  let peak = 0;
  let sumSquares = 0;
  let sampleCount = 0;
  let clippingSampleCount = 0;
  let dcSum = 0;
  const blockRmsDb = [];
  const shortTermLoudness = [];
  const blockSize = Math.max(1024, Math.floor(audioBuffer.sampleRate * 0.4));
  const shortTermSize = Math.max(1024, Math.floor(audioBuffer.sampleRate * 3));

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);

    for (let start = 0; start < samples.length; start += blockSize) {
      let blockSquares = 0;
      const end = Math.min(start + blockSize, samples.length);

      for (let index = start; index < end; index += 1) {
        const value = samples[index];
        const absolute = Math.abs(value);
        peak = Math.max(peak, absolute);
        sumSquares += value * value;
        blockSquares += value * value;
        dcSum += value;
        sampleCount += 1;
        if (absolute >= 0.999) clippingSampleCount += 1;
      }

      blockRmsDb.push(powerToDb(blockSquares / Math.max(1, end - start)));
    }

    for (let start = 0; start < samples.length; start += shortTermSize) {
      let windowSquares = 0;
      const end = Math.min(start + shortTermSize, samples.length);

      for (let index = start; index < end; index += 1) {
        windowSquares += samples[index] * samples[index];
      }

      shortTermLoudness.push(-0.691 + powerToDb(windowSquares / Math.max(1, end - start)));
    }
  }

  const meanSquare = sumSquares / Math.max(1, sampleCount);
  const rmsDb = powerToDb(meanSquare);
  const integratedLufs = -0.691 + rmsDb;
  const activeBlocks = blockRmsDb.filter((value) => value > rmsDb - 20 && value > -70);
  const dynamicRangeDb = percentile(activeBlocks, 0.95) - percentile(activeBlocks, 0.1);
  const loudnessRange = percentile(shortTermLoudness, 0.95) - percentile(shortTermLoudness, 0.1);
  const noiseFloorDb = percentile(blockRmsDb, 0.1);
  const silencePercent = (blockRmsDb.filter((value) => value < -60).length / Math.max(1, blockRmsDb.length)) * 100;

  return {
    peak,
    peakDb: amplitudeToDb(peak),
    truePeak: estimateTruePeak(audioBuffer),
    truePeakDb: amplitudeToDb(estimateTruePeak(audioBuffer)),
    rmsDb,
    integratedLufs,
    shortTermLoudness: {
      min: Math.min(...shortTermLoudness),
      max: Math.max(...shortTermLoudness),
      mean: mean(shortTermLoudness)
    },
    loudnessRange,
    dynamicRangeDb,
    crestFactorDb: amplitudeToDb(peak) - rmsDb,
    clippingSampleCount,
    clippingPercent: (clippingSampleCount / Math.max(1, sampleCount)) * 100,
    dcOffset: dcSum / Math.max(1, sampleCount),
    noiseFloorDb,
    silencePercent
  };
}

function analyzeStereo(audioBuffer) {
  if (audioBuffer.numberOfChannels < 2) {
    return { balance: 0, correlation: 1, leftRmsDb: 0, rightRmsDb: 0 };
  }

  const left = audioBuffer.getChannelData(0);
  const right = audioBuffer.getChannelData(1);
  const stride = Math.max(1, Math.floor(audioBuffer.length / 220500));
  let leftSquares = 0;
  let rightSquares = 0;
  let cross = 0;
  let count = 0;

  for (let index = 0; index < audioBuffer.length; index += stride) {
    const leftValue = left[index] || 0;
    const rightValue = right[index] || 0;
    leftSquares += leftValue * leftValue;
    rightSquares += rightValue * rightValue;
    cross += leftValue * rightValue;
    count += 1;
  }

  const leftMean = leftSquares / Math.max(1, count);
  const rightMean = rightSquares / Math.max(1, count);
  const denominator = Math.sqrt(leftSquares * rightSquares) || 1;

  return {
    balance: (leftMean - rightMean) / Math.max(leftMean + rightMean, Number.EPSILON),
    correlation: clamp(cross / denominator, -1, 1),
    leftRmsDb: powerToDb(leftMean),
    rightRmsDb: powerToDb(rightMean)
  };
}

function calculateGoertzelPower(samples, sampleRate, frequency) {
  const omega = (2 * Math.PI * frequency) / sampleRate;
  const coefficient = 2 * Math.cos(omega);
  let previous = 0;
  let previous2 = 0;

  for (let index = 0; index < samples.length; index += 1) {
    const current = samples[index] + coefficient * previous - previous2;
    previous2 = previous;
    previous = current;
  }

  return previous2 * previous2 + previous * previous - coefficient * previous * previous2;
}

function analyzeSpectrum(audioBuffer) {
  const { samples, stride } = sampleDownmix(audioBuffer);
  const effectiveSampleRate = audioBuffer.sampleRate / stride;
  const maxFrequency = effectiveSampleRate / 2;
  const bandPowers = {};
  let totalPower = 0;
  let weightedFrequency = 0;

  for (const band of BAND_DEFINITIONS) {
    const low = Math.min(band.low, maxFrequency);
    const high = Math.min(band.high, maxFrequency);
    const centerFrequencies = [low, Math.sqrt(low * high), high].filter((frequency) => frequency > 0 && frequency < maxFrequency);
    const power = mean(centerFrequencies.map((frequency) => calculateGoertzelPower(samples, effectiveSampleRate, frequency)));
    bandPowers[band.key] = power;
    totalPower += power;
    weightedFrequency += Math.sqrt(low * high) * power;
  }

  const normalizedBands = BAND_DEFINITIONS.map((band) => ({
    ...band,
    energy: bandPowers[band.key] / Math.max(totalPower, Number.EPSILON),
    db: powerToDb(bandPowers[band.key] / Math.max(samples.length, 1))
  }));

  const byKey = Object.fromEntries(normalizedBands.map((band) => [band.key, band]));
  const lowEnergy = byKey.subBass.energy + byKey.bass.energy;
  const highEnergy = byKey.presence.energy + byKey.air.energy;

  return {
    bands: normalizedBands,
    spectralCentroidHz: weightedFrequency / Math.max(totalPower, Number.EPSILON),
    lowFrequencyEnergy: lowEnergy,
    lowFrequencyBuildup: clamp((lowEnergy - 0.22) / 0.3, 0, 1),
    lowMidBuildup: clamp((byKey.lowMid.energy - 0.18) / 0.22, 0, 1),
    highFrequencyEnergy: highEnergy,
    harshnessScore: clamp((byKey.upperMid.energy + byKey.presence.energy - 0.28) / 0.28, 0, 1),
    sibilanceScore: clamp((byKey.presence.energy - 0.12) / 0.18, 0, 1)
  };
}

function analyzeTransients(audioBuffer) {
  const { samples } = sampleDownmix(audioBuffer, 110250);
  const windowSize = 512;
  const envelope = [];

  for (let start = 0; start < samples.length; start += windowSize) {
    let peak = 0;
    const end = Math.min(start + windowSize, samples.length);
    for (let index = start; index < end; index += 1) {
      peak = Math.max(peak, Math.abs(samples[index]));
    }
    envelope.push(peak);
  }

  const changes = [];
  for (let index = 1; index < envelope.length; index += 1) {
    changes.push(Math.max(0, envelope[index] - envelope[index - 1]));
  }

  const threshold = percentile(changes, 0.88);
  const transientCount = changes.filter((value) => value > threshold && value > 0.02).length;

  return {
    transientDensity: transientCount / Math.max(1, audioBuffer.duration),
    transientStrength: mean(changes.filter((value) => value > threshold)) || 0
  };
}

export function analyzeAudioBuffer(audioBuffer, options = {}) {
  const levels = analyzeLevels(audioBuffer);
  const stereo = analyzeStereo(audioBuffer);
  const spectrum = analyzeSpectrum(audioBuffer);
  const transients = analyzeTransients(audioBuffer);

  return {
    id: `analysis-${Date.now()}`,
    engineVersion: "browser-dsp-analyzer-v1",
    note: "Metrics are measured from the decoded AudioBuffer in-browser. LUFS/true-peak are practical DSP estimates, not certified broadcast-meter readings.",
    profile: {
      genre: options.genre || "general",
      masteringGoal: options.masteringGoal || "streaming"
    },
    file: {
      duration: audioBuffer.duration,
      sampleRate: audioBuffer.sampleRate,
      channels: audioBuffer.numberOfChannels,
      length: audioBuffer.length
    },
    levels,
    stereo,
    spectrum,
    transients
  };
}
