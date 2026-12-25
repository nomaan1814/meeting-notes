// Switches between screens.
import { $ } from './lib/dom';

const views = ['auth', 'home', 'record', 'notes', 'trash', 'ask'] as const;
export type View = (typeof views)[number];

const listeners: Partial<Record<View, () => void>> = {};
const navButtons = () => document.querySelectorAll<HTMLButtonElement>('.nav');

/** Runs the callback every time that screen is shown */
export function onShow(view: View, callback: () => void): void {
  listeners[view] = callback;
}

export function show(view: View): void {
  views.forEach((v) => ($(v).hidden = v !== view));
  navButtons().forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  listeners[view]?.();
}

export function initNavigation(): void {
  navButtons().forEach((b) => b.addEventListener('click', () => show(b.dataset.view as View)));
}
