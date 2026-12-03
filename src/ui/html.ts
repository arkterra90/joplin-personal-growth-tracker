import { TrackerError } from '../core/markdown';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const html = (value: string | number) => String(value).replace(/[&<>"']/g, char => entities[char]);
export const option = (value: string | number, name: string, selected = false) =>
    `<option value="${html(value)}"${selected ? ' selected' : ''}>${html(name)}</option>`;
export const checkbox = (name: string, checked: boolean) => `<input type="checkbox" name="${html(name)}" value="yes"${checked ? ' checked' : ''}>`;
export const checked = (value: unknown) => value === true || value === 'yes' || value === 'on';
export function table(headers: string[], rows: string[][], caption: string): string {
    return `<div class="pgt-table-wrap" tabindex="0" aria-label="${html(caption)}"><table aria-label="${html(caption)}"><thead><tr>${headers.map(value => `<th scope="col">${html(value)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(row => `<tr>${row.map((value, index) => index ? `<td>${value}</td>` : `<th scope="row">${value}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export const form = (title: string, content: string, intro = '') =>
    `<main class="pgt-form"><h1>${html(title)}</h1>${intro ? `<p class="pgt-note">${html(intro)}</p>` : ''}<form name="tracker">${content}</form></main>`;
export const numberInput = (name: string, value: number, min: number, max: number, step: string | number = 1) =>
    `<input type="number" name="${html(name)}" value="${value}" min="${min}" max="${max}" step="${step}" required>`;
export const textInput = (name: string, value: string, max = 120, required = false) =>
    `<input type="text" name="${html(name)}" value="${html(value)}" maxlength="${max}"${required ? ' required' : ''}>`;
export const field = (name: string, input: string) => `<label class="pgt-field"><span>${html(name)}</span>${input}</label>`;

export function numericField(data: Record<string, unknown>, name: string, min: number, max: number, integer = false): number {
    const input = data[name];
    const raw = typeof input === 'string' ? input.trim() : typeof input === 'number' ? String(input) : '';
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
        throw new TrackerError(`Enter a valid value for ${name} (${min} to ${max}).`);
    }
    return value;
}
