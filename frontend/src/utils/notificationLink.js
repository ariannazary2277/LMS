// Helpers for clickable notifications. A notification carries a `link`
// from the backend (e.g. /courses/3, /courses/3/exams/5, /exams); only
// same-app paths are ever navigated to — never an absolute URL, so a
// crafted link cannot send the user to another site.
export function isSafeInternalLink(link) {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//');
}
