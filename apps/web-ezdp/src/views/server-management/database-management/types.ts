export const engines = [
  { value: 'mysql', icon: 'logos:mysql-icon', label: 'MySQL', port: 3306 },
  {
    value: 'postgres',
    icon: 'logos:postgresql',
    label: 'PostgreSQL',
    port: 5432,
  },
  { value: 'redis', icon: 'logos:redis', label: 'Redis', port: 6379 },
  {
    value: 'mongodb',
    icon: 'logos:mongodb-icon',
    label: 'MongoDB',
    port: 27_017,
  },
];
export function engineName(type: string) {
  return engines.find((item) => item.value === type)?.label ?? type;
}
export function engineIcon(type: string) {
  return engines.find((item) => item.value === type)?.icon ?? 'lucide:database';
}
