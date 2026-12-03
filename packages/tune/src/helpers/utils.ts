export function getRandomHexColor(): string {
  return `#${Math.floor(Math.random() * 16777215)
    .toString(16)
    .padStart(6, '0')}`.toUpperCase();
}

export function omit<T extends Record<string, unknown>, K extends keyof T>(
  obj: T,
  keys: K[]
): Omit<T, K> {
  const entries = Object.entries(obj) as [K, unknown][];

  return Object.fromEntries(entries.filter(([k]) => !keys.includes(k))) as Omit<
    T,
    K
  >;
}

/** A plain `<a>` takes the address as `href`, the app's link component as `to` */
export function linkTo(component: unknown, to: unknown) {
  return component === 'a' ? { href: to } : { to };
}
