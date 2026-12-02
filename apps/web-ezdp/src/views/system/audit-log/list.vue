<script lang="ts" setup>
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { SystemAuditLogApi } from '#/api/system/audit-log';

import { onActivated, ref, watch } from 'vue';

import { Page } from '@vben/common-ui';
import { useBusinessStore } from '@vben/stores';

import { Button, Descriptions, DescriptionsItem, Drawer } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getAuditLogList } from '#/api/system/audit-log';
import { $t } from '#/locales';

import { formatAuditKey, useColumns, useGridFormSchema } from './data';

defineOptions({ name: 'AuditLogList' });

const businessStore = useBusinessStore();

const drawerVisible = ref(false);
const currentLog = ref<SystemAuditLogApi.AuditLog | null>(null);

function formatRequestBody(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function handleDetail(row: SystemAuditLogApi.AuditLog) {
  currentLog.value = row;
  drawerVisible.value = true;
}

const [Grid, gridApi] = useVbenVxeGrid({
  formOptions: {
    schema: useGridFormSchema(),
    submitOnChange: false,
  },
  gridOptions: {
    columns: useColumns(),
    height: 'auto',
    keepSource: true,
    proxyConfig: {
      ajax: {
        query: async ({ page }, formValues) => {
          const isSuperAdmin = businessStore.currentRole?.isSuper === true;
          const { timeRange, ...rest } = formValues as any;

          const params: SystemAuditLogApi.ListParams = {
            pageIndex: page.currentPage,
            pageSize: page.pageSize,
            ...rest,
          };

          if (!isSuperAdmin) {
            delete (params as any).businessLineId;
          }

          if (timeRange?.[0]) {
            params.startMs = timeRange[0].valueOf();
          }
          if (timeRange?.[1]) {
            params.endMs = timeRange[1].valueOf();
          }

          const res = await getAuditLogList(params);
          return { total: res.total, items: res.list || [] };
        },
      },
    },
    rowConfig: { keyField: 'id' },
    toolbarConfig: {
      custom: true,
      export: false,
      refresh: true,
      search: true,
      zoom: true,
    },
  } as VxeTableGridOptions<SystemAuditLogApi.AuditLog>,
});

onActivated(() => {
  gridApi.query();
});

watch(
  () => businessStore.currentBusinessLineId,
  () => {
    gridApi.query();
  },
);
</script>

<template>
  <Page auto-content-height>
    <Grid :table-title="$t('system.auditLog.title')">
      <template #operation="{ row }">
        <Button size="small" type="link" @click="handleDetail(row)">
          {{ $t('system.auditLog.detail') }}
        </Button>
      </template>
    </Grid>

    <Drawer
      v-model:open="drawerVisible"
      :title="$t('system.auditLog.detailTitle')"
      :width="600"
      destroy-on-close
    >
      <Descriptions
        v-if="currentLog"
        :column="1"
        bordered
        size="small"
      >
        <DescriptionsItem :label="$t('system.auditLog.loginName')">
          {{ currentLog.loginName }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.userName')">
          {{ currentLog.userName }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.auditKey')">
          {{ formatAuditKey(currentLog.auditKey) }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.actionDesc')">
          {{ currentLog.actionDesc || '-' }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.path')">
          {{ currentLog.path || '-' }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.responseCode')">
          {{ currentLog.responseCode }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.duration')">
          {{ currentLog.duration }} ms
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.clientIp')">
          {{ currentLog.clientIp || '-' }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.traceId')">
          {{ currentLog.traceId || '-' }}
        </DescriptionsItem>
        <DescriptionsItem :label="$t('system.auditLog.createdAt')">
          {{
            currentLog.createdAt
              ? new Date(currentLog.createdAt).toLocaleString('zh-CN', {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : '-'
          }}
        </DescriptionsItem>
        <DescriptionsItem
          v-if="currentLog.requestBody"
          :label="$t('system.auditLog.requestBody')"
        >
          <pre class="request-body-pre">{{ formatRequestBody(currentLog.requestBody) }}</pre>
        </DescriptionsItem>
      </Descriptions>
    </Drawer>
  </Page>
</template>

<style scoped>
:deep(.vxe-table--body) .vxe-body--row:hover {
  background-color: rgb(24 144 255 / 8%) !important;
  transition: background-color 0.2s ease;
}

:deep(.dark .vxe-table--body) .vxe-body--row:hover {
  background-color: rgb(24 144 255 / 15%) !important;
}

.request-body-pre {
  margin: 0;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 300px;
  overflow-y: auto;
}
</style>
