import type { RequestResponse } from '@vben/request';

import { expect, it } from 'vitest';

import { checkDownloadResponse } from './download-response';

function response(type: string, text: string): RequestResponse {
  return {
    config: {
      headers: {} as RequestResponse['config']['headers'],
      url: '/serverAgent/downloadFile',
      responseType: 'blob',
    },
    headers: { 'content-type': type },
    data: new Blob([text], { type }),
    status: 200,
    statusText: 'OK',
  };
}

it('将 HTTP 200 的 MFA 错误交回认证拦截器并保留重试参数', async () => {
  const res = response(
    'application/json; charset=utf-8',
    '{"code":19,"message":"需要MFA验证"}',
  );
  await expect(checkDownloadResponse(res)).rejects.toMatchObject({
    config: res.config,
    response: { data: { code: 19, message: '需要MFA验证' } },
  });
});

it.each(['', '{"code":19}'])(
  '空文件和 JSON 附件按原始字节返回 %s',
  async (text) => {
    const res = response('application/octet-stream', text);
    expect(await checkDownloadResponse(res)).toBe(res);
  },
);

it('拒绝代理返回的 HTML 页面', async () => {
  await expect(
    checkDownloadResponse(response('text/html', '<html>')),
  ).rejects.toThrow('下载失败');
});
