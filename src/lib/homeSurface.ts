// These surfaces have a fixed place on Home; their saved layout records are
// retained, but no longer displace the conversation or duplicate tool links.
const FIXED_HOME_WIDGETS = new Set(['stories', 'feed', 'wallet', 'shop', 'vybe_dna']);

export const isHomeToolWidget = (id: string) => !FIXED_HOME_WIDGETS.has(id);
