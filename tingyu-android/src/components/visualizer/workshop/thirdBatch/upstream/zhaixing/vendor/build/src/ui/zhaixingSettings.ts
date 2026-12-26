/** 银河舞台独立存储，旧版摘星的参数留在原处。 */
export const spectra = {
  orion: { name: '星河', gas: '#598fff', rim: '#a286ff', heart: '#ffc894' },
  ice: { name: '极光', gas: '#52cfec', rim: '#517dff', heart: '#b2faff' },
  rose: { name: '蔷薇', gas: '#ae7af7', rim: '#ff7baf', heart: '#ffe2c7' },
  amber: { name: '鎏金', gas: '#cf936a', rim: '#ed7e73', heart: '#ffdf9e' },
};

export interface GalaxySettings {
  spectrum: keyof typeof spectra;
  inclination: number;
  orbit: number;
  luminance: number;
  gather: number;
  scale: number;
  followCover: boolean;
  emphasis: boolean;
  reveal: number;
  next: boolean;
  /** Folium 专用：不画不透明的天空，只保留银河、星尘歌词与星流，露出宿主背景。 */
  transparentBackground?: boolean;
}

export const defaults: GalaxySettings = {
  spectrum: 'orion',
  inclination: 17,
  orbit: 100,
  luminance: 100,
  gather: 1250,
  scale: 100,
  followCover: true,
  emphasis: true,
  reveal: 760,
  next: false,
};

export const controls = [
  ['inclination', '银盘倾角', -40, 40, 1, '°'],
  ['orbit', '旋转速度', 0, 220, 5, '%'],
  ['luminance', '星云亮度', 30, 160, 5, '%'],
  ['gather', '飞行时长', 550, 2000, 50, ' ms'],
  ['reveal', '成字时长', 300, 1100, 20, ' ms'],
  ['scale', '歌词大小', 65, 150, 5, '%'],
] as const;

const key = 'zilux2.zhaixing.galaxy';
export const settingsEvent = 'zilux2:galaxy-settings';

export function readGalaxySettings(): GalaxySettings {
  const result = { ...defaults };
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}');
    if (Object.hasOwn(spectra, raw.spectrum)) result.spectrum = raw.spectrum;
    for (const [name, , min, max] of controls) {
      if (Number.isFinite(raw[name])) result[name] = Math.min(max, Math.max(min, raw[name]));
    }
    for (const name of ['followCover', 'emphasis', 'next'] as const) {
      if (typeof raw[name] === 'boolean') result[name] = raw[name];
    }
  } catch {
    /* 损坏的存档或不可用的存储 */
  }
  return result;
}

export function saveGalaxySettings(settings: GalaxySettings): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(settingsEvent));
  return true;
}
