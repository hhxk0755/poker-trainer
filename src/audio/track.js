/* 文件型 BGM 配置：由 HTMLAudioElement 播放，不参与 Web Audio 合成 */

const ENV_BASE =
  typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
    ? import.meta.env.BASE_URL
    : '/poker-trainer/';

function withBase(path) {
  const base = String(ENV_BASE).replace(/\/?$/, '/');
  return `${base}${String(path).replace(/^\//, '')}`;
}

export const BGM_TRACKS = {
  laoqian: {
    id: 'laoqian',
    label: '老钱风',
    file: '/audio/laoqianfeng.wav',
    src: withBase('/audio/laoqianfeng.wav'),
    volume: 0.4,
  },
};

export function isTrackStyle(id) {
  return Object.prototype.hasOwnProperty.call(BGM_TRACKS, id);
}
