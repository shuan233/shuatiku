import os from 'node:os';

export interface LanEndpoint {
  iface: string;
  address: string;
  url: string;
}

function familyOf(info: os.NetworkInterfaceInfo): string | number {
  return info.family;
}

function isIPv4(info: os.NetworkInterfaceInfo): boolean {
  return familyOf(info) === 'IPv4' || familyOf(info) === 4;
}

/** 拿到本机可被手机访问的局域网地址（排除回环与链路本地地址）。 */
export function lanEndpoints(port: number): LanEndpoint[] {
  const out: LanEndpoint[] = [];
  for (const [iface, list] of Object.entries(os.networkInterfaces())) {
    for (const info of list ?? []) {
      if (!isIPv4(info) || info.internal) continue;
      if (info.address.startsWith('127.') || info.address.startsWith('169.254.')) continue;
      out.push({ iface, address: info.address, url: `http://${info.address}:${port}` });
    }
  }
  // 家用/宿舍路由器常见的 192.168 优先，其次 10.x，再 172.16-31
  const score = (ip: string): number => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    return 3;
  };
  return out.sort((a, b) => score(a.address) - score(b.address));
}

export function primaryLanEndpoint(port: number): LanEndpoint | null {
  return lanEndpoints(port)[0] ?? null;
}
