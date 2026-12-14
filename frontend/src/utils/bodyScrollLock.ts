const activeLocks = new Set<symbol>();
let originalBodyOverflow = '';
let originalRootOverflow = '';
let originalScrollX = 0;
let originalScrollY = 0;

export function lockDocumentScroll() {
  const token = Symbol('document-scroll-lock');

  if (activeLocks.size === 0) {
    originalBodyOverflow = document.body.style.overflow;
    originalRootOverflow = document.documentElement.style.overflow;
    originalScrollX = window.scrollX;
    originalScrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  }

  activeLocks.add(token);
  let released = false;

  return () => {
    if (released) return;
    released = true;
    activeLocks.delete(token);

    if (activeLocks.size > 0) return;

    document.body.style.overflow = originalBodyOverflow;
    document.documentElement.style.overflow = originalRootOverflow;
    window.scrollTo(originalScrollX, originalScrollY);
  };
}
