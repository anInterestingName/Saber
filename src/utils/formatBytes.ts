export const formatBytes = (value?: string | null) => {
  if (value == null || !/^\d+$/.test(value)) return '—';
  const bytes = BigInt(value);
  if (bytes < 1024n) return `${bytes} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB'];
  let scale = 1024n;
  let unit = 0;
  for (; unit < units.length - 1 && bytes >= scale * 1024n; unit++) scale *= 1024n;
  return `${(Number((bytes * 100n) / scale) / 100).toLocaleString()} ${units[unit]}`;
};
