const token = '<DEPLOY_TOKEN>';
const branchName = 'main';
const buildVersionId = 'ver_42';
const version = '1.4.2';
const project = { projectConfigId: 'project_web', projectName: 'web' };
const detail = {
  version,
  description: '修复导航',
  buildTime: 1_780_000_000_000,
  projects: [
    {
      ...project,
      version,
      projectType: 'frontend',
      deployType: 'oss',
      artifactName: 'web.zip',
      ossPath: 'web/1.4.2/web.zip',
      ossBucket: 'artifacts',
      ossPrefix: 'web/',
    },
  ],
};
const buildToken = '<BUILD_TOKEN>';

function post(
  agent: 'buildAgent' | 'deployAgent',
  method: string,
  title: string,
  description: string,
  request: string,
  response: string,
  body: object,
  data: object,
) {
  const path = `/nc/${agent}/${method}`;
  return {
    id: `${agent}-${method}`,
    title,
    description,
    method: 'POST',
    path,
    blocks: [
      { label: '请求体', schema: request, value: body },
      {
        label: '成功响应',
        schema: response,
        value: { code: 0, msg: '', data },
      },
    ],
  };
}

export const buildHttp = [
  post(
    'buildAgent',
    'preBuildCheck',
    '预构建检查',
    '异步检查分支。branchId 和 branchName 至少传一项，同时传入时优先使用 ID。名称在 Token 所属业务线内解析。返回成功仅表示已受理，检查结果通过日志推送。',
    'PreBuildCheckByTokenParams',
    'PreBuildCheckResult',
    { token: buildToken, branchName },
    { branchName, message: '已启动预检查' },
  ),
  post(
    'buildAgent',
    'build',
    '触发构建',
    '此请求会创建构建。分支选择规则与预检查一致。省略 projectIds 或传空数组会构建全部项目。返回 building 时请保存 buildVersionId，等待构建完成后再使用产物。',
    'TriggerBuildByTokenParams',
    'TriggerBuildResult',
    {
      token: buildToken,
      branchName,
      projectIds: ['project_web'],
      forceRebuild: false,
      installDependency: false,
    },
    {
      buildVersionId,
      version,
      branchName,
      status: 'building',
      message: '构建已启动',
    },
  ),
];
export const deployHttp = [
  post(
    'deployAgent',
    'getAgentInfo',
    '查询代理与授权环境',
    '首次请求用来验证部署 Token。保存 businessLineId 和目标 environments[].id，后者用于提交结果。currentBuildVersionId 是环境当前版本，可能与待发布版本不同。',
    'GetAgentInfoParams',
    'AgentInfo',
    { token },
    {
      id: 'deploy_1',
      name: 'publisher',
      businessLineId: 7,
      businessLineName: '商城',
      environments: [
        {
          id: 'env_test',
          name: '测试环境',
          currentVersion: '1.4.1',
          currentBuildVersionId: 'ver_41',
        },
      ],
    },
  ),
  post(
    'deployAgent',
    'getBranches',
    '查询分支',
    '使用代理信息返回的数字业务线 ID。响应 data 是数组，选择 enabled 为 true 的分支，将其 id 传给版本列表接口。',
    'GetBranchesParams',
    '[]BranchInfo',
    { token, businessLineId: 7 },
    [
      {
        id: 'branch_main',
        name: branchName,
        description: '主分支',
        enabled: true,
      },
    ],
  ),
  post(
    'deployAgent',
    'getVersionsByBranch',
    '分页查询构建版本',
    '从第 1 页开始，每页最多 100 条。累计获取 total 条或收到空列表时停止。使用成功构建的 list[].id 查询详情，version 仅为显示版本号。',
    'GetVersionsByBranchParams',
    'GetVersionsByBranchResult',
    { token, branchId: 'branch_main', pageIndex: 1, pageSize: 20 },
    {
      total: 1,
      list: [
        {
          id: buildVersionId,
          version,
          status: 'success',
          description: '修复导航',
          buildTime: 1_780_000_000_000,
        },
      ],
    },
  ),
  post(
    'deployAgent',
    'getVersionDetail',
    '查询版本详情',
    '按 buildVersionId 获取部署清单。showAll 默认为 false，设为 true 会沿继承链聚合父分支项目。按 deployType 读取镜像或对象存储字段，保留 projectConfigId 用于回传。',
    'GetVersionDetailParams',
    'VersionDetail',
    { token, buildVersionId, showAll: false },
    detail,
  ),
  post(
    'deployAgent',
    'getProjectListDetailByBranchAndVersion',
    '按分支名和版本查询',
    '按 Token 所属业务线和 branchName 查询清单。省略 version 或传空字符串时，取创建时间最新的构建，不筛选成功状态。showAll 默认为 false，传 true 时沿继承链补充父分支项目。响应不包含构建版本 ID，需要回传时请通过版本列表确认 ID。',
    'GetProjectListDetailByBranchAndVersionParams',
    'VersionDetail',
    { token, branchName, version, showAll: true },
    detail,
  ),
  post(
    'deployAgent',
    'getProjectListDetail',
    '查询项目配置',
    '按业务线查询项目，可用 type 筛选 backend、frontend 或 submodule。buildConfig 与 deployConfig 会随项目配置变化。',
    'GetProjectListDetailParams',
    '[]ProjectListDetail',
    { token, type: 'frontend' },
    [
      {
        id: 'project_web',
        name: 'web',
        projectUrl: 'https://git.example.org/shop/web.git',
        type: 'frontend',
        businessLineId: 7,
        buildConfig: { ossName: 'artifacts' },
        deployConfig: { deployType: 'oss' },
      },
    ],
  ),
  post(
    'deployAgent',
    'submitDeployResult',
    '提交部署结果',
    '部署由客户端完成，随后提交实际结果。全量或增量部署传 isFullDeploy=true，单项目传 false。失败项目传 failed 并填写 errorMessage。code 为 0 且 data.success 为 true 表示平台已记录结果，即使部分项目失败也会返回成功。请保存 deployTaskId，按各项目的 status 判断部署结果。超时后先核对记录，避免重复提交。',
    'SubmitDeployResultParams',
    'SubmitDeployResultResult',
    {
      token,
      deployEnvironmentId: 'env_test',
      buildVersionId,
      isFullDeploy: false,
      startedAt: 1_780_000_010_000,
      finishedAt: 1_780_000_012_000,
      projectResults: [{ ...project, status: 'success' }],
    },
    {
      deployTaskId: 'deploy_42',
      success: true,
      message: '部署结果已记录，成功 1 个，失败 0 个',
    },
  ),
  post(
    'deployAgent',
    'updateEnvironmentVersion',
    '更新环境版本（已废弃）',
    '仅供已有对接维护。新客户端请使用 submitDeployResult 提交逐项目结果，无需再调用本接口。',
    'UpdateEnvironmentVersionParams',
    'UpdateEnvironmentVersionResult',
    { token, deployEnvironmentId: 'env_test', buildVersionId, version },
    { success: true, message: '环境版本更新成功' },
  ),
];
