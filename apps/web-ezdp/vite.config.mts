import { defineConfig } from '@vben/vite-config';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
export default defineConfig(async () => {
  const proxyTarget = 'http://127.0.0.1:8080/server';
  // const proxyTarget = 'https://simple.plaso.cn/server';

  return {
    application: {},
    vite: {
      // 使用相对路径，确保打包后可以部署在任何路径下
      base: './',
      build: {
        target: 'esnext', // 支持顶层 await
      },
      server: {
        proxy: {
          '/server/ezdp/browser/': {
            changeOrigin: false,
            target: 'http://127.0.0.1:8080',
            ws: true,
          },
          '/server/ezdp/dbx/': {
            changeOrigin: false,
            target: 'http://127.0.0.1:8080',
            ws: true,
          },
          '/server/ezdp/kite/': {
            changeOrigin: false,
            target: 'http://127.0.0.1:8080',
            ws: true,
          },
          '/server': {
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/server/, ''),
            target: proxyTarget,
            ws: true,
          },
        },
      },
    },
  };
});
