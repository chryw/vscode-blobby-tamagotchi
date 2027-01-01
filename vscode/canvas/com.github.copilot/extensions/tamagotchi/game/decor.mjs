// Save slots still match Passport. Its beanbag and clock variants remain readable in the Office.
export const DECOR = {
    1: ['Rug', ['Original', 'Slate', 'Fern', 'Terracotta'], ['#6c7581', '#9fcf88', '#e0907f'], 'map'],
    2: ['Fabric', ['Original', 'Sea Glass'], ['#6da998'], 'armchair'],
    3: ['Walls', ['Original', 'New Finish'], ['#8eaa9b'], 'home'],
    4: ['Floor', ['Original', 'Smoked'], ['#98786f'], 'brush'],
    6: ['Plants', ['Original', 'Lime in Clay'], ['#91ba79'], 'sprout'],
    7: ['Toy', ['Rubber Duck', 'Pixel Ball'], [], 'puzzle'],
};

export function decorLayers(place, decor, mode, night) {
    return decor.flatMap((index, slot) => {
        if (!index || slot === 7) return [];
        if (place === 'office') return [`decor-${slot}-${index}${mode}`];
        return DECOR[slot] ? [`decor-${place}-${slot}-${index}${mode}${night ? '-night' : ''}`] : [];
    });
}
