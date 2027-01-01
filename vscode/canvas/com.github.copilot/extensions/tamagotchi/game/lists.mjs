export function controlState(entry) {
    if (typeof entry.toggle === 'boolean') return {
        attrs: { role: 'switch', 'aria-checked': entry.toggle }, active: entry.toggle,
        ...(entry.toggleIcons
            ? { icon: entry.toggleIcons[entry.toggle ? 1 : 0] }
            : { text: entry.toggle ? 'On' : 'Off' }),
    };
    if (entry.choice) return { attrs: { 'aria-current': 'true' }, text: 'In use', active: true };
    if (entry.destination) return { attrs: { 'aria-current': 'location' } };
    if (entry.status) return { text: entry.status, active: true };
    return {};
}

export function iconsThatHelp(items) {
    // Keep meaningful status and kind markers. Repeated decorative markers tell nothing, even in a mixed list.
    const decorative = entry => entry && !entry.meter && !entry.statusIcon && !entry.kindIcon
        ? entry.thumb ?? entry.sprite ?? entry.icon : undefined;
    const counts = new Map();
    for (const entry of items) {
        const key = decorative(entry);
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return items.map(entry => counts.get(decorative(entry)) > 1
        ? { ...entry, thumb: undefined, sprite: undefined, icon: undefined } : entry);
}
