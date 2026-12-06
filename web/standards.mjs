import catalog from './standards.json' with { type: 'json' };
export default catalog;

export function evidenceArea(guide) {
  if (guide.startsWith('tls')) return 'tls';
  if (guide.startsWith('cert') || guide === 'localKey') return 'identity';
  if (guide.startsWith('bitcoin')) return 'bitcoin';
  return 'storage';
}
