export const macNetCpu = typeof navigator !== 'undefined' && navigator.userAgent.includes('Macintosh');
export const defaultNetDevice = macNetCpu ? 'cpu' : 'gpu';
