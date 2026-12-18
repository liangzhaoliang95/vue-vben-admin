import { defineOverridesPreferences } from '@vben/preferences';

/**
 * @description 项目配置文件
 * 只需要覆盖项目中的一部分配置，不需要的配置不用覆盖，会自动使用默认配置
 * !!! 更改配置后请清空缓存，否则可能不生效
 */
export const overridesPreferences = defineOverridesPreferences({
  widget: { notification: false },
  app: {
    name: import.meta.env.VITE_APP_TITLE,
    loginExpiredMode: 'page',
    enableRefreshToken: false,
    watermark: false,
    watermarkContent: 'EZDP',
    accessMode: 'backend',
    defaultHomePath: '/workspace',
  },
  logo: {
    enable: true,
    fit: 'contain',
    size: 48,
    // 使用 BASE_URL 确保在任何部署路径下都能正常访问
    source: `./logo.png`,
  },
  copyright: {
    enable: true,
    companyName: 'liangzhaoliang',
    companySiteLink: 'https://github.com/liangzhaoliang95',
    date: '2026',
    icp: '',
    icpLink: '',
    settingShow: true,
  },
  breadcrumb: {
    showHome: true,
    styleType: 'background',
  },
  footer: {
    enable: true,
    fixed: true,
  },
  header: {
    height: 72,
  },
  sidebar: {
    width: 220,
  },
  tabbar: {
    maxCount: 10,
    middleClickToClose: true,
  },
});
