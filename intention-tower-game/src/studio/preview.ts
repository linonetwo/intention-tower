const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
export const previewLevel = query.get('studio-level');
export const studioUrl = `/studio.html?${new URLSearchParams({
  level: previewLevel ?? '', tab: query.get('tab') ?? 'stage',
})}`;
