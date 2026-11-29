// ESLint rule: UI text in components comes from the i18n files, never written in JSX.
// Reports words (any letter) in JSX text, in text attributes (aria-label, title, alt, …) and in
// string literals or template literals placed directly (or inside `?:`, `&&`, `||`, `??`) as JSX
// children or text attribute values. Separators such as " · " and code such as class names are
// allowed; anything that reads as words is not.

const LETTER = /\p{L}/u;

/** Attributes whose value is read by people or screen readers. */
const TEXT_ATTRIBUTES = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'label',
  'placeholder',
  'title',
]);

const hasWords = (text) => LETTER.test(text);

const templateText = (node) => node.quasis.map((q) => q.value.cooked ?? q.value.raw).join('');

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'UI text comes from the i18n files, not from JSX' },
    messages: {
      literal:
        'UI text "{{text}}" is written in the component: add it to src/i18n/en.ts and pl.ts and use t().',
    },
    schema: [],
  },
  create(context) {
    const report = (node, text) =>
      context.report({ node, messageId: 'literal', data: { text: text.trim().slice(0, 40) } });

    const checkValue = (node) => {
      if (!node) return;
      if (node.type === 'Literal' && typeof node.value === 'string' && hasWords(node.value)) {
        report(node, node.value);
      } else if (node.type === 'TemplateLiteral' && hasWords(templateText(node))) {
        report(node, templateText(node));
      } else if (node.type === 'JSXExpressionContainer') {
        checkValue(node.expression);
      } else if (node.type === 'ConditionalExpression') {
        checkValue(node.consequent);
        checkValue(node.alternate);
      } else if (node.type === 'LogicalExpression') {
        if (node.operator === '&&') {
          checkValue(node.right);
        } else {
          checkValue(node.left);
          checkValue(node.right);
        }
      }
    };

    return {
      JSXText(node) {
        if (hasWords(node.value)) report(node, node.value);
      },
      JSXAttribute(node) {
        const name = node.name.type === 'JSXIdentifier' ? node.name.name : null;
        if (name && TEXT_ATTRIBUTES.has(name)) checkValue(node.value);
      },
      JSXExpressionContainer(node) {
        const parent = node.parent?.type;
        if (parent === 'JSXElement' || parent === 'JSXFragment') checkValue(node.expression);
      },
    };
  },
};
