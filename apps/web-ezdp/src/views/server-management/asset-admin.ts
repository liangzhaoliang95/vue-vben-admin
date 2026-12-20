import { computed } from 'vue';

import { useBusinessStore } from '@vben/stores';

export function useAssetAdmin() {
  const business = useBusinessStore();
  return computed(() =>
    business.businessLines.some(({ roles }) =>
      roles?.some((role) => role.isSuper === true),
    ),
  );
}
