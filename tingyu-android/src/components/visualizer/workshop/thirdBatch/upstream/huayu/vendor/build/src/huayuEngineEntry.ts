/**
 * 「话语」独立引擎入口（Folium 移植，构建副本）。
 *
 * 画面全部来自 Zilux2 v1.3.18 的真实 createHuayuStage（huayu.ts / huayuMessageMotifs.ts）：
 * 气泡壳、逐字跟唱、头像、引用、撤回、拆句、会话栏、输入条、镜头与所有动效都没有重写。
 * 这个入口只做三件事：
 *   1. 把舞台与 huayuSettings 的类型 / 目录（形状、样式、默认值、normalize）一起导出；
 *   2. 导出 Folia 适配层（播放器状态 / 点击待播栏 / 封面取色），供 client.mjs 注入；
 *   3. 让舞台用手动渲染模式（manual / text 选项在构建副本的 huayu.ts 里做最小修改）。
 */
import { createHuayuStage } from './ui/huayu';
import {
  DEFAULT_HUAYU_SETTINGS,
  HUAYU_AVATAR_SHAPES,
  HUAYU_BACKDROPS,
  HUAYU_ENTERS,
  HUAYU_EXITS,
  HUAYU_SHAPES,
  HUAYU_STYLES,
  buildShapeSequence,
  normalizeHuayuSettings,
} from './ui/huayuSettings';
import {
  notifyHuayuFoliaPlayer,
  setHuayuFoliaPlayAt,
  setHuayuFoliaPlayerSource,
} from './ui/huayuFoliaAdapter';

export { createHuayuStage };
export {
  DEFAULT_HUAYU_SETTINGS,
  HUAYU_AVATAR_SHAPES,
  HUAYU_BACKDROPS,
  HUAYU_ENTERS,
  HUAYU_EXITS,
  HUAYU_SHAPES,
  HUAYU_STYLES,
  buildShapeSequence,
  normalizeHuayuSettings,
  notifyHuayuFoliaPlayer,
  setHuayuFoliaPlayAt,
  setHuayuFoliaPlayerSource,
};

export const catalog = {
  defaults: DEFAULT_HUAYU_SETTINGS,
  shapes: HUAYU_SHAPES,
  styles: HUAYU_STYLES,
  enters: HUAYU_ENTERS,
  exits: HUAYU_EXITS,
  avatarShapes: HUAYU_AVATAR_SHAPES,
  backdrops: HUAYU_BACKDROPS,
};
