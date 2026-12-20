import { computed } from 'vue';

import { useBusinessStore } from '@vben/stores';

export function useAssetAdmin() {
  const business = useBusinessStore();
  return computed(() =>
    business.availableRoles.some((role) => role.isSuper === true),
  );
}
