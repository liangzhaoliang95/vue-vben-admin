import type { RequestResponse } from '@vben/request';

// 下载成功固定返回 octet-stream（包括 JSON 文件）。业务错误也可能是 HTTP 200，
// 需在通用 Blob 解包之前恢复错误对象，让登录和 MFA 拦截器照常处理。
export async function checkDownloadResponse(response: RequestResponse) {
  const { config, data } = response;
  if (
    config.url !== '/serverAgent/downloadFile' ||
    config.responseType !== 'blob'
  ) {
    return response;
  }
  const contentType = response.headers['content-type'] || data?.type || '';
  if (
    data instanceof Blob &&
    /^application\/octet-stream\b/i.test(contentType)
  ) {
    return response;
  }

  let error = { message: '下载失败，服务器未返回文件' };
  if (data instanceof Blob && /json/i.test(contentType)) {
    try {
      const body = JSON.parse(await data.text());
      if (body?.code || body?.message) error = body;
    } catch {
      // 代理返回的非标准响应不能作为文件保存。
    }
  }
  throw Object.assign(new Error(error.message), {
    config,
    response: { ...response, data: error },
  });
}
