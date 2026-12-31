import { Instagram, Facebook, Users, Home } from 'lucide-react';

export const USER_PLATFORMS = [
  {
    id: 'instagram',
    label: 'Instagram',
    desc: 'Kare gönderi ve kapak kartı',
    tone: 'instagram',
    captionKey: 'instagram',
    backendChannels: ['instagram'],
    icon: Instagram
  },
  {
    id: 'facebook_feed',
    label: 'Facebook Ana Sayfa',
    desc: 'Kurumsal sayfa akışı',
    tone: 'facebook-page',
    captionKey: 'feed',
    backendChannels: ['facebook_feed'],
    icon: Facebook
  },
  {
    id: 'facebook_groups',
    label: 'Facebook Grupları',
    desc: 'Seçili emlak gruplarına dağıtım',
    tone: 'facebook-groups',
    captionKey: 'facebook',
    backendChannels: ['facebook_groups'],
    icon: Users
  },
  {
    id: '101evler',
    label: '101evler',
    desc: 'Portal ilan senkronizasyonu',
    tone: 'evler101',
    captionKey: 'evler101',
    backendChannels: ['101evler_xml', '101evler_browser'],
    icon: Home
  }
];

export function expandPlatformsToBackendChannels(selectedPlatformIds = []) {
  const out = [];
  for (const id of selectedPlatformIds) {
    const found = USER_PLATFORMS.find((p) => p.id === id);
    if (found) {
      out.push(...found.backendChannels);
    }
  }
  return Array.from(new Set(out));
}

// Collapse 101evler_browser + 101evler_xml into a single clean "101evler" status for end users
export function collapseJobChannelsForUser(job) {
  if (!job) return [];
  const rawChannels = job.channels || [];
  const results = job.results || {};
  const collapsed = [];
  let added101 = false;

  for (const chId of rawChannels) {
    if (chId === '101evler_browser' || chId === '101evler_xml') {
      if (added101) continue;
      added101 = true;
      const browserRes = results['101evler_browser'];
      const xmlRes = results['101evler_xml'];
      const primary = browserRes || xmlRes || { status: 'pending', summary: '', steps: [] };
      const mergedSteps = [
        ...(browserRes?.steps || []),
        ...(!browserRes && xmlRes?.steps ? xmlRes.steps : [])
      ];
      collapsed.push({
        id: '101evler',
        label: '101evler',
        status: primary.status,
        summary: primary.summary,
        externalUrl: browserRes?.externalUrl || null,
        steps: mergedSteps
      });
      continue;
    }

    const meta = USER_PLATFORMS.find((p) => p.id === chId);
    const res = results[chId] || { status: 'pending', summary: '', steps: [] };
    collapsed.push({
      id: chId,
      label: meta?.label || chId,
      status: res.status,
      summary: res.summary,
      externalUrl: res.externalUrl || null,
      steps: res.steps || []
    });
  }

  return collapsed;
}

export function collapseListingStatusesForUser(channelStatus = {}) {
  const items = [];
  for (const plat of USER_PLATFORMS) {
    if (plat.id === '101evler') {
      const info = channelStatus['101evler_browser'] || channelStatus['101evler_xml'];
      if (info?.status) {
        items.push({ id: plat.id, label: plat.label, status: info.status, summary: info.summary });
      }
    } else {
      const info = channelStatus[plat.id];
      if (info?.status) {
        items.push({ id: plat.id, label: plat.label, status: info.status, summary: info.summary });
      }
    }
  }
  return items;
}
