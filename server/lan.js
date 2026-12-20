import os from 'node:os';

/** Best guess at the laptop's LAN IPv4 address (prefers 192.168.x / 10.x on Wi-Fi or Ethernet). */
export function lanAddress() {
  const cands = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      let score = 0;
      if (a.address.startsWith('192.168.')) score += 3;
      else if (a.address.startsWith('10.')) score += 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 1;
      if (/^(en|eth|wl|wi)/i.test(name)) score += 1;
      if (/vmnet|vbox|docker|utun|tailscale|zt/i.test(name)) score -= 5;
      cands.push({ address: a.address, score });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  return cands[0]?.address || 'localhost';
}
