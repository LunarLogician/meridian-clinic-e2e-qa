// Tiny pop-up message system: any page calls showToast(...), and <Toaster/> (in App.tsx) shows it.
export type ToastKind = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
}

type Listener = (toast: ToastMessage) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function showToast(text: string, kind: ToastKind = 'info'): void {
  const toast = {id: nextId++, text, kind};
  listeners.forEach((listen) => listen(toast));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
