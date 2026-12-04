import asset from './asset';
import authority from './authority';
import base from './base';
import commerce from './commerce';
import common from './common';
import desk from './desk';
import errors from './errors';
import layout from './layout';
import login from './login';
import monitor from './monitor';
import report from './report';
import resource from './resource';
import route from './route';
import system from './system';
import tool from './tool';
import user from './user';
import util from './util';
import vpn from './vpn';
import wel from './wel';

const zhCn = {
  ...common,
  ...layout,
  ...route,
  ...errors,
  ...login,
  ...wel,
  ...system,
  ...authority,
  ...desk,
  ...monitor,
  ...resource,
  ...base,
  ...user,
  ...commerce,
  ...vpn,
  ...asset,
  ...report,
  ...tool,
  ...util,
};

export type DeepLocaleSchema<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepLocaleSchema<T[K]>;
};

export type MessageSchema = DeepLocaleSchema<typeof zhCn>;

export default zhCn;
