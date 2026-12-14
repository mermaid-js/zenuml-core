import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function waitUntil(
  condition: () => boolean,
  callback: () => void,
  timeout?: { at: number; expire: () => void },
): void {
  if (condition()) callback();
  else if (timeout && Date.now() > timeout.at) timeout.expire();
  else setTimeout(() => waitUntil(condition, callback, timeout), 100);
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let timer: number | undefined;
  return (...args: Parameters<T>) => {
    clearTimeout(timer);
    timer = setTimeout(() => func(...args), wait) as unknown as number;
  };
}
