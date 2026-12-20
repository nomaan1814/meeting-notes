import { clock } from './format';

export function bookmarkChip(time: number, onClick?: () => void): HTMLButtonElement {
  const chip = document.createElement('button');
  chip.textContent = `Bookmark ${clock(time)}`;
  if (onClick) chip.addEventListener('click', onClick);
  return chip;
}
