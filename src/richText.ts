import { BlockToken, preserveTrackerSource } from './core/richText';

interface MarkdownState {
    src: string;
    tokens: BlockToken[];
    Token: new (type: string, tag: string, nesting: number) => BlockToken;
}

interface MarkdownIt {
    core: { ruler: { push: (name: string, rule: (state: MarkdownState) => void) => void } };
    utils: { escapeHtml: (text: string) => string };
}

export default () => ({
    plugin(markdown: MarkdownIt) {
        markdown.core.ruler.push('pgt-preserve-tracker-markdown', state => {
            preserveTrackerSource(state.src, state.tokens, content => {
                const token = new state.Token('html_block', '', 0);
                token.content = content;
                return token;
            }, markdown.utils.escapeHtml);
        });
    },
    assets: () => [
        { name: './ui/richTextLauncher.js' },
        { name: './ui/richTextLauncher.css' },
    ],
});
