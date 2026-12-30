export const FACEBOOK_SAFETY_PROFILES = {
  safe: {
    id: 'safe',
    label: 'Maksimum Güvenlik',
    shortLabel: 'Güvenli',
    desc: 'Gruplar arası 60–130 sn bekleme + her 5 grupta 3–5 dk mola',
    minDelaySec: 60,
    maxDelaySec: 130,
    batchBreakEvery: 5,
    batchBreakMinSec: 180,
    batchBreakMaxSec: 300,
    maxPerHour: 6,
    maxPerDay: 20,
    marketplaceMaxPerDay: 4,
    marketplaceDuplicateCooldownHours: 72,
    feedMaxPerDay: 3,
    crossChannelCooldownMinSec: 60,
    crossChannelCooldownMaxSec: 120
  },
  balanced: {
    id: 'balanced',
    label: 'Dengeli',
    shortLabel: 'Dengeli',
    desc: 'Gruplar arası 35–75 sn bekleme + her 6 grupta 90–150 sn mola',
    minDelaySec: 35,
    maxDelaySec: 75,
    batchBreakEvery: 6,
    batchBreakMinSec: 90,
    batchBreakMaxSec: 150,
    maxPerHour: 10,
    maxPerDay: 30,
    marketplaceMaxPerDay: 8,
    marketplaceDuplicateCooldownHours: 72,
    feedMaxPerDay: 5,
    crossChannelCooldownMinSec: 35,
    crossChannelCooldownMaxSec: 75
  },
  fast: {
    id: 'fast',
    label: 'Hızlı / Test',
    shortLabel: 'Hızlı/Test',
    desc: 'Gruplar arası 15–25 sn bekleme (yalnızca test veya 1-3 grup için)',
    minDelaySec: 15,
    maxDelaySec: 25,
    batchBreakEvery: 0,
    batchBreakMinSec: 0,
    batchBreakMaxSec: 0,
    maxPerHour: 20,
    maxPerDay: 50,
    marketplaceMaxPerDay: 12,
    marketplaceDuplicateCooldownHours: 12,
    feedMaxPerDay: 10,
    crossChannelCooldownMinSec: 10,
    crossChannelCooldownMaxSec: 20
  }
};

export function getSafetyProfile(profileId) {
  return FACEBOOK_SAFETY_PROFILES[profileId] || FACEBOOK_SAFETY_PROFILES.safe;
}
