/** A page is a whole decimal number, never an exponent or the prefix of a fraction. */
export function parseBinderPage(value: string, totalPages: number) {
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const page = Number(text);
  return Number.isSafeInteger(page) && page >= 1 && page <= totalPages ? page : null;
}

export function binderShortcut(event: KeyboardEvent, blocked: boolean) {
  if (blocked || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
    return null;
  const target = event.target;
  if (
    target &&
    target instanceof Element &&
    target.closest(
      'input, textarea, select, button, a[href], [contenteditable], dialog, [role="dialog"], [role="alertdialog"], [role="slider"], [role="textbox"], [role="spinbutton"], [role="combobox"], [role="listbox"], [role="menu"], [role="tablist"]',
    )
  )
    return null;
  if (event.key.toLowerCase() === 'n') return event.shiftKey ? 'previous-needed' : 'next-needed';
  if (event.shiftKey) return null;
  if (event.key === 'ArrowLeft') return 'previous-page';
  if (event.key === 'ArrowRight') return 'next-page';
  return null;
}
