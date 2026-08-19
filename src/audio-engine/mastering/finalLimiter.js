function dbToGain(db) {
  return 10 ** (db / 20);
}

function gainToDb(gain) {
  if (!Number.isFinite(gain) || gain <= 0) return -120;
  return 20 * Math.log10(gain);
}

export function applyFinalLimiter(audioBuffer, ceilingDb = -1) {
  const ceiling = dbToGain(ceilingDb);
  let peakBefore = 0;

  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
    const samples = audioBuffer.getChannelData(channel);

    for (let index = 0; index < samples.length; index += 1) {
      peakBefore = Math.max(peakBefore, Math.abs(samples[index]));
    }
  }

  const scale = peakBefore > ceiling ? ceiling / peakBefore : 1;

  if (scale < 1) {
    for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
      const samples = audioBuffer.getChannelData(channel);

      for (let index = 0; index < samples.length; index += 1) {
        samples[index] *= scale;
      }
    }
  }

  const peakAfter = peakBefore * scale;

  return {
    peakBeforeDb: gainToDb(peakBefore),
    peakAfterDb: gainToDb(peakAfter),
    maxReductionDb: scale < 1 ? Math.abs(gainToDb(scale)) : 0,
    limitedSampleCount: 0,
    mode: "transparent_peak_scale"
  };
}
