import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, it } from 'vitest';
import rule from './no-literal-ui-text.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('no-literal-ui-text', rule, {
  valid: [
    { code: 'const a = <p>{t("about.title")}</p>;' },
    { code: 'const a = <span className="muted"> · </span>;' },
    { code: 'const a = <button aria-label={t("about.copy")} />;' },
    { code: 'const a = <code>{CONNECT_COMMAND}</code>;' },
    { code: 'const a = <a href="https://example.com" rel="noreferrer" />;' },
    { code: 'const a = <p>{`${t("x")} · ${t("y")}`}</p>;' },
    { code: 'const a = <p>{count}</p>;' },
    { code: 'const a = <p>{status === "loading" ? t("app.loading") : t("app.ready")}</p>;' },
    { code: 'const a = <p>{error && t("app.error")}</p>;' },
    { code: 'const a = <p>{name || t("app.unknown")}</p>;' },
    { code: 'const a = <p>{name ?? t("app.unknown")}</p>;' },
    { code: 'const a = <p>{model && ` · ${t("about.agentModel")}`}</p>;' },
    { code: 'const a = <button aria-label={open ? t("nav.close") : t("nav.open")} />;' },
  ],
  invalid: [
    { code: 'const a = <p>Hello</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <p>Zażółć</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <button aria-label="Copy" />;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <img alt={"A logo"} />;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <input placeholder={`Search`} />;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <p>{"Loading"}</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <>{`Hi ${name}`}</>;', errors: [{ messageId: 'literal' }] },
    {
      code: 'const a = <p>{loading ? "Loading" : t("x")}</p>;',
      errors: [{ messageId: 'literal' }],
    },
    { code: 'const a = <p>{loading ? t("x") : "Ready"}</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <p>{error && "Failed"}</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <p>{error && `Failed: ${error}`}</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <p>{name || "Unknown"}</p>;', errors: [{ messageId: 'literal' }] },
    { code: 'const a = <p>{name ?? "None"}</p>;', errors: [{ messageId: 'literal' }] },
    {
      code: 'const a = <button aria-label={open ? "Close" : t("nav.open")} />;',
      errors: [{ messageId: 'literal' }],
    },
    {
      code: 'const a = <input placeholder={hasFilter && "Filter items"} />;',
      errors: [{ messageId: 'literal' }],
    },
    {
      code: 'const a = <p>{a ? "First" : b ? "Second" : t("x")}</p>;',
      errors: [{ messageId: 'literal' }, { messageId: 'literal' }],
    },
  ],
});
