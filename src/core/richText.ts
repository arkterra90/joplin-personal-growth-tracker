import { managedRange, parseTracker, parseTrackerMetadata, Range } from './markdown';

interface TrackerSourceRange extends Range {
    trackerId?: string;
}

export function trackerSourceRanges(body: string): TrackerSourceRange[] {
    if (!body.includes('<!-- pgt-tracker')) return [];
    let metadata;
    try { metadata = parseTrackerMetadata(body); } catch { return []; }
    if (!metadata) return [];

    const ranges: TrackerSourceRange[] = [metadata.range];
    try {
        const table = parseTracker(body)?.table;
        if (table) ranges.push({ from: table.from, to: table.to, trackerId: metadata.value.id });
    } catch { /* Leave a manually edited table visible for repair. */ }
    for (const kind of ['score', 'standards'] as const) {
        try {
            const range = managedRange(body, kind);
            if (range) ranges.push(range);
        } catch { /* Preserve manually edited sections as ordinary rich text. */ }
    }
    return ranges.sort((a, b) => a.from - b.from);
}

export interface BlockToken {
    type: string;
    map: [number, number] | null;
    level: number;
    nesting: number;
    content: string;
}

export function preserveTrackerSource<Token extends BlockToken>(body: string, tokens: Token[], makeBlock: (html: string) => Token, escapeHtml: (text: string) => string) {
    const lineAt = (offset: number) => body.slice(0, offset).split('\n').length - 1;
    const isBlockStart = (token: Token) => token.level === 0 && token.nesting >= 0 && token.map !== null;
    for (const range of trackerSourceRanges(body).reverse()) {
        const firstLine = lineAt(range.from);
        const lastLine = lineAt(range.to) + 1;
        const start = tokens.findIndex(token => isBlockStart(token) && token.map![0] === firstLine);
        if (start < 0) continue;
        const next = tokens.findIndex((token, index) => index > start && isBlockStart(token) && token.map![0] >= lastLine);
        const end = next < 0 ? tokens.length : next;
        if (tokens.slice(start, end).some(token => token.map && token.map[1] > lastLine)) continue;

        const source = escapeHtml(body.slice(range.from, range.to));
        const tracker = range.trackerId ? ` data-pgt-tracker="${escapeHtml(range.trackerId)}"` : '';
        const opening = `<div class="joplin-editable pgt-rich-source"${tracker}>\n`
            + '<pre class="joplin-source" hidden data-joplin-language="pgt" data-joplin-source-open="&#10;&#10;" '
            + `data-joplin-source-close="&#10;&#10;">${source}</pre>\n`;
        tokens.splice(end, 0, makeBlock('</div>\n'));
        tokens.splice(start, 0, makeBlock(opening));
    }
}
