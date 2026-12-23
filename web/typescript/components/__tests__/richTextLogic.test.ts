import {
    ALL_FEATURES, charCountOf, countChars, fillLabel, graphemeTailLength, plainTextOf, sanitizeUrl, schemaFeaturesKey, wordCountOf
} from '../richtext/richTextLogic';

describe('sanitizeUrl', () => {
    it('allows http/https/mailto/tel', () => {
        expect(sanitizeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
        expect(sanitizeUrl('http://example.com')).toBe('http://example.com');
        expect(sanitizeUrl('mailto:ops@plant.example')).toBe('mailto:ops@plant.example');
        expect(sanitizeUrl('tel:+3212345678')).toBe('tel:+3212345678');
    });

    it('allows relative, fragment and scheme-relative URLs', () => {
        expect(sanitizeUrl('/data/perspective/client/verify')).toBe('/data/perspective/client/verify');
        expect(sanitizeUrl('#section-2')).toBe('#section-2');
        expect(sanitizeUrl('./sibling')).toBe('./sibling');
        expect(sanitizeUrl('//cdn.example.com/doc')).toBe('//cdn.example.com/doc');
        expect(sanitizeUrl('example.com/page')).toBe('example.com/page');
    });

    it('rejects script-bearing and exotic schemes', () => {
        expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
        expect(sanitizeUrl('JaVaScRiPt:alert(1)')).toBeNull();
        expect(sanitizeUrl('  javascript:alert(1)')).toBeNull();
        expect(sanitizeUrl('data:text/html,<script>1</script>')).toBeNull();
        expect(sanitizeUrl('vbscript:x')).toBeNull();
        expect(sanitizeUrl('file:///etc/passwd')).toBeNull();
    });

    // These are the schemes TipTap's OWN default allowlist permits. Our policy
    // is narrower, but until the controller passed `isAllowedUri` (it passed
    // the deprecated `validate`) the default was what actually governed hrefs
    // arriving from bound content or a paste. Pinned here so the policy and
    // the wiring can't drift apart again unnoticed.
    it('rejects the extra schemes TipTap would allow by default', () => {
        expect(sanitizeUrl('ftp://files.example/report.pdf')).toBeNull();
        expect(sanitizeUrl('ftps://files.example/report.pdf')).toBeNull();
        expect(sanitizeUrl('callto:+3212345678')).toBeNull();
        expect(sanitizeUrl('sms:+3212345678')).toBeNull();
        expect(sanitizeUrl('cid:part1.example')).toBeNull();
        expect(sanitizeUrl('xmpp:ops@plant.example')).toBeNull();
    });

    it('handles empty input', () => {
        expect(sanitizeUrl('')).toBeNull();
        expect(sanitizeUrl('   ')).toBeNull();
        expect(sanitizeUrl(null)).toBeNull();
        expect(sanitizeUrl(undefined)).toBeNull();
    });
});

describe('plainTextOf', () => {
    it('strips tags and keeps block boundaries as newlines', () => {
        expect(plainTextOf('<h2>Title</h2><p>Body <strong>bold</strong> text.</p>'))
            .toBe('Title\nBody bold text.');
    });

    it('turns list items into lines', () => {
        expect(plainTextOf('<ul><li>One</li><li>Two</li></ul>')).toBe('One\nTwo');
    });

    it('decodes common entities and collapses whitespace', () => {
        expect(plainTextOf('<p>a&nbsp;&amp;&nbsp;b   c</p>')).toBe('a & b c');
        expect(plainTextOf('<p>&lt;tag&gt; &quot;q&quot; &#39;s&#39;</p>')).toBe('<tag> "q" \'s\'');
    });

    it('handles empty input', () => {
        expect(plainTextOf('')).toBe('');
        expect(plainTextOf('<p></p>')).toBe('');
    });

    it('reads a > inside a quoted attribute as part of the tag, not as text', () => {
        // getHTML escapes " and & in attribute values but not < or >.
        const chip = '<span data-type="mention" data-id="ops" data-label="A > B">@A &gt; B</span>';
        expect(plainTextOf(`<p>Ask ${chip} now</p>`)).toBe('Ask @A > B now');
        expect(wordCountOf(plainTextOf(`<p>Ask ${chip} now</p>`))).toBe(5);
        expect(plainTextOf('<p title=\'x > y\'>Hi</p><p class="a>b">there</p>')).toBe('Hi\nthere');
    });

    it('reads an apostrophe in a comment or a bare value as text, not as a quote', () => {
        expect(plainTextOf("<!-- don't edit --><p>Pump 3 is down</p><p>It's leaking</p>"))
            .toBe("Pump 3 is down\nIt's leaking");
        expect(plainTextOf("<p title=it's>Valve</p><p>open</p>")).toBe('Valve\nopen');
        expect(plainTextOf("<p data-x=don't class=\"a>b\">Hi</p>")).toBe('Hi');
    });

    it('reads a quote inside a bare value as part of it', () => {
        expect(plainTextOf("<p><a href=/s?q='x>link</a> rest</p><p>more</p>")).toBe('link rest\nmore');
        expect(plainTextOf('<p><a href=a=b"c title="t">x</a></p>')).toBe('x');
    });

    it('ends a comment at -->, --!>, or right away for <!--> and <!--->', () => {
        expect(plainTextOf('<!--><p>one</p><!---><p>two</p><!-- x --!><p>three</p>')).toBe('one\ntwo\nthree');
        expect(plainTextOf('<p>a</p><!-- a -- b --><p>b</p>')).toBe('a\nb');
    });

    it('keeps a < that cannot start a tag as text, and drops a tag left open at the end', () => {
        expect(plainTextOf('<p>1 < 2 and 3 <= 4</p>')).toBe('1 < 2 and 3 <= 4');
        expect(plainTextOf('<p>Hi</p><p title="never closed')).toBe('Hi');
    });

    it('stays fast on malformed input: no backtracking, no deep recursion', () => {
        const t0 = Date.now();
        expect(plainTextOf('<'.repeat(50000))).toBe('<'.repeat(50000));
        plainTextOf('<a "'.repeat(20000));
        plainTextOf(`<p a=${'""\'\''.repeat(5000)}`);
        plainTextOf(`<p>${'<p x=y '.repeat(10000)}`);
        expect(plainTextOf(`<p title=${'x'.repeat(10 * 1024 * 1024)}>ok</p>`)).toBe('ok');
        plainTextOf('<!-- '.repeat(20000) + '-'.repeat(20000));
        plainTextOf("<p a=b'".repeat(20000));
        expect(Date.now() - t0).toBeLessThan(2000);
    });
});

describe('wordCountOf', () => {
    it('counts words across lines', () => {
        expect(wordCountOf('Title\nBody bold text.')).toBe(4);
        expect(wordCountOf('')).toBe(0);
        expect(wordCountOf('   ')).toBe(0);
        expect(wordCountOf('one')).toBe(1);
    });
});

// output.charCount is charCountOf(plainTextOf(html)) (RichTextEditor.deriveOutputs),
// the same measure CharacterCount enforces config.charLimit with.
describe('countChars', () => {
    it('counts plain ASCII by length', () => {
        expect(countChars('Hello world')).toBe(11);
        expect(countChars('')).toBe(0);
    });

    it('counts an astral character as 1, not its UTF-16 length (#163)', () => {
        expect('😀'.length).toBe(2);
        expect(countChars('a😀b')).toBe(3);
        expect(countChars('𝒳')).toBe(1);
    });

    it('counts ZWJ sequences, flags and skin tones as 1 (#163)', () => {
        expect(countChars('👨‍👩‍👧')).toBe(1);
        expect(countChars('🇧🇪')).toBe(1);
        expect(countChars('👍🏽')).toBe(1);
        expect(countChars('e\u0301')).toBe(1); // e + combining acute
    });
});

describe('graphemeTailLength (over-limit paste trim span)', () => {
    it('returns the UTF-16 length of the last n graphemes', () => {
        expect(graphemeTailLength('abc', 2)).toBe(2);
        expect(graphemeTailLength('ab😀😀', 1)).toBe(2);
        expect(graphemeTailLength('a👨‍👩‍👧', 1)).toBe('👨‍👩‍👧'.length);
    });

    it('caps at the whole text and is 0 for n <= 0', () => {
        expect(graphemeTailLength('a😀', 5)).toBe(3);
        expect(graphemeTailLength('abc', 0)).toBe(0);
        expect(graphemeTailLength('', 3)).toBe(0);
    });
});

describe('charCountOf (output.charCount)', () => {
    it('counts the plain-text mirror for typical HTML', () => {
        expect(charCountOf(plainTextOf('<p>Hello <strong>world</strong></p>'))).toBe(11);
    });

    it('is 0 for empty documents', () => {
        expect(charCountOf(plainTextOf(''))).toBe(0);
        expect(charCountOf(plainTextOf('<p></p>'))).toBe(0);
    });

    it('does not count block separators, matching the charLimit measure (#162)', () => {
        const plain = plainTextOf('<h2>Title</h2><p>Body</p><ul><li>One</li></ul>');
        expect(plain).toBe('Title\nBody\nOne');
        expect(charCountOf(plain)).toBe(12);
    });
});

describe('fillLabel', () => {
    it('substitutes known vars and leaves unknown ones', () => {
        expect(fillLabel('Heading {n}', { n: 2 })).toBe('Heading 2');
        expect(fillLabel('{a} and {b}', { a: 'x' })).toBe('x and {b}');
    });
});

describe('sanitizeImageSrc', () => {
    const { sanitizeImageSrc, dataUriKb } = require('../richtext/richTextLogic');

    it('allows data:image URIs, http(s) and relative', () => {
        expect(sanitizeImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
        expect(sanitizeImageSrc('https://example.com/a.png')).toBe('https://example.com/a.png');
        expect(sanitizeImageSrc('/res/mustry-components/logo.png')).toBe('/res/mustry-components/logo.png');
    });

    it('rejects non-image data URIs and script schemes', () => {
        expect(sanitizeImageSrc('data:text/html,<script>1</script>')).toBeNull();
        expect(sanitizeImageSrc('javascript:alert(1)')).toBeNull();
        expect(sanitizeImageSrc('')).toBeNull();
    });

    it('measures data URI payload size in KB', () => {
        const kb = dataUriKb('data:image/png;base64,' + 'A'.repeat(4096));
        expect(kb).toBeCloseTo(3, 0);   // 4096 base64 chars ~ 3072 bytes
        expect(dataUriKb('no-comma')).toBeGreaterThan(0);
    });
});

describe('imageSrcWithinPolicy (every image path: parse, render, toolbar, pasted files)', () => {
    const { imageSrcWithinPolicy } = require('../richtext/richTextLogic');
    const kb3 = 'data:image/png;base64,' + 'A'.repeat(4096);

    it('keeps URLs whatever the cap, and data URIs at or under it', () => {
        expect(imageSrcWithinPolicy('https://example.com/a.png', 1)).toBe('https://example.com/a.png');
        expect(imageSrcWithinPolicy(kb3, 3)).toBe(kb3);
        expect(imageSrcWithinPolicy(' ' + kb3 + ' ', 3)).toBe(kb3);
    });

    it('rejects data URIs over the cap (#137)', () => {
        expect(imageSrcWithinPolicy(kb3, 2)).toBeNull();
        expect(imageSrcWithinPolicy('DATA:image/png;base64,' + 'A'.repeat(4096), 2)).toBeNull();
    });

    it('rejects what sanitizeImageSrc rejects', () => {
        expect(imageSrcWithinPolicy('javascript:alert(1)', 256)).toBeNull();
        expect(imageSrcWithinPolicy('data:text/html,<b>x</b>', 256)).toBeNull();
        expect(imageSrcWithinPolicy(null, 256)).toBeNull();
    });
});

describe('schemaFeaturesKey: which feature changes rebuild the editor', () => {
    it('toggling the symbols menu keeps the key, so the editor (undo, cursor) survives', () => {
        expect(schemaFeaturesKey({ ...ALL_FEATURES, symbols: false })).toBe(schemaFeaturesKey(ALL_FEATURES));
    });

    it('toggling a feature that shapes the schema changes it', () => {
        expect(schemaFeaturesKey({ ...ALL_FEATURES, bold: false })).not.toBe(schemaFeaturesKey(ALL_FEATURES));
        expect(schemaFeaturesKey({ ...ALL_FEATURES, checklist: false })).not.toBe(schemaFeaturesKey(ALL_FEATURES));
    });

    it('toggling mentions changes it: the mention node is part of the schema', () => {
        expect(schemaFeaturesKey({ ...ALL_FEATURES, mention: false })).not.toBe(schemaFeaturesKey(ALL_FEATURES));
    });
});
