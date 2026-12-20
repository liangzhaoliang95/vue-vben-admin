export const engines = [
  { value: 'mysql', label: 'MySQL', port: 3306 },
  { value: 'postgres', label: 'PostgreSQL', port: 5432 },
  { value: 'redis', label: 'Redis', port: 6379 },
  { value: 'mongodb', label: 'MongoDB', port: 27_017 },
];
export function engineName(type: string) {
  return engines.find((item) => item.value === type)?.label ?? type;
}
