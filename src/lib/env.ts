/** 构建期环境标记：离线版构建时由 .env.offline 注入。 */
export const IS_OFFLINE = import.meta.env.VITE_OFFLINE === '1';
