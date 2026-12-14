/** 浏览器里没有网卡信息，离线版不需要局域网地址。 */

export function hostname(): string {
  return 'phone-offline';
}

export function networkInterfaces(): Record<string, never> {
  return {};
}

export default { hostname, networkInterfaces };
